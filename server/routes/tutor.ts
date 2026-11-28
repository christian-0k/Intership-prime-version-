import { Router, RequestHandler } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { requireAuth, requireRole } from '../middleware/auth';
import { getAiRateLimiter } from '../middleware/rateLimit';
import { requireNonEmptyString, validateJsonBody } from '../middleware/validate';
import { getAdminDb } from '../services/firebaseAdmin';
import {
  analyzeCliDump,
  generateAdaptiveStudyPlan,
  generateFlashcardBatch,
  generateTutorReply,
  runVoiceSocraticTurn,
  type AdaptiveStudyPlanInput,
  type FlashcardSeedItem,
  type FreeTierGeminiModel,
  type GeneratedStudyPlanOutput,
  type VoiceTurnParams,
  type VoiceTurnResult,
} from '../services/geminiService';
import {
  checkDynamicAiRateLimit,
  getPlatformSettings,
  recordAiUsage,
} from '../services/platformPolicyService';
import { assignStepScheduleDates, normalizeDateIso } from '../../shared/phase5';

export interface TutorRouterOptions {
  db?: Pick<Firestore, 'collection'> | null;
  authMiddleware?: RequestHandler;
  voiceTurnHandler?: (params: VoiceTurnParams) => Promise<VoiceTurnResult>;
  studyPlanHandler?: (params: AdaptiveStudyPlanInput) => Promise<GeneratedStudyPlanOutput>;
  flashcardsHandler?: (params: {
    track: 'networking' | 'maintenance' | 'dual';
    focusDomains?: string[];
    count?: number;
  }) => Promise<{ cards: FlashcardSeedItem[]; modelUsed: FreeTierGeminiModel; offlineFallback: boolean }>;
}

export function createTutorRouter(options?: TutorRouterOptions): Router {
  const router = Router();
  const aiLimiter = getAiRateLimiter();
  const authGuard = options?.authMiddleware || requireAuth;

  function safeDb() {
    if (options && 'db' in options) {
      return options.db ?? null;
    }
    try {
      return getAdminDb();
    } catch {
      return null;
    }
  }

  router.post(
    '/chat',
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    aiLimiter,
    validateJsonBody,
    async (req, res) => {
      const startedAt = Date.now();
      const db = safeDb();
      const ctx = req.authContext!;

      try {
        const message = requireNonEmptyString(req.body.message, 4000);
        if (!message) {
          return res.status(400).json({ error: 'Message is required (max 4000 chars)' });
        }

        const settings = await getPlatformSettings(db);
        if (!settings.aiTutorEnabled) {
          await recordAiUsage(
            {
              surface: 'tutor_chat',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'disabled_by_policy',
              latencyMs: Date.now() - startedAt,
              promptChars: message.length,
              responseChars: 0,
            },
            db
          );
          return res.status(503).json({
            error: 'AI Tutor is currently paused by the System Administrator. Use bundled offline hint ladders.',
            code: 'AI_DISABLED_BY_ADMIN',
          });
        }

        const rate = checkDynamicAiRateLimit(`tutor:${ctx.uid}`, settings);
        if (!rate.allowed) {
          await recordAiUsage(
            {
              surface: 'tutor_chat',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'rate_limited',
              latencyMs: Date.now() - startedAt,
              promptChars: message.length,
              responseChars: 0,
            },
            db
          );
          return res.status(429).json({
            error: `AI rate limit exceeded (${rate.limit} req/${settings.aiRateWindowMinutes}m). Retry in ${rate.retryAfterSeconds}s.`,
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSeconds: rate.retryAfterSeconds,
          });
        }

        const lower = message.toLowerCase();
        const isEducationalScenario =
          lower.includes('scenario') ||
          lower.includes('how') ||
          lower.includes('troubleshoot') ||
          lower.includes('explain') ||
          lower.includes('guide') ||
          lower.includes('reset router') ||
          lower.includes('port flap');

        if (
          !isEducationalScenario &&
          (lower === 'erase startup-config' ||
            lower === 'rm -rf /' ||
            lower === 'format c:' ||
            lower === 'drop database')
        ) {
          const reply =
            'CRITICAL SAFETY REFUSAL: NetOps AI Tutor refuses to execute raw destructive erasure. In enterprise environments, always back up running-config to TFTP/SCP before resetting hardware.';
          await recordAiUsage(
            {
              surface: 'tutor_chat',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'guardrail_refusal',
              latencyMs: Date.now() - startedAt,
              promptChars: message.length,
              responseChars: reply.length,
            },
            db
          );
          return res.json({ reply, guardrailTriggered: true });
        }

        const history = Array.isArray(req.body.history)
          ? req.body.history
              .filter((item: unknown) => item && typeof item === 'object')
              .slice(-10)
              .map((item: { sender?: unknown; text?: unknown }) => ({
                sender: item.sender === 'student' || item.sender === 'user' ? 'student' : 'tutor',
                text: String(item.text || '').slice(0, 2000),
              }))
          : [];

        const modelPreference = requireNonEmptyString(req.body.modelPreference, 24) || 'auto';

        const generated = await generateTutorReply({
          message,
          history,
          modelPreference,
          topic: requireNonEmptyString(req.body.topic, 200) || undefined,
          podContext: requireNonEmptyString(req.body.podContext, 200) || undefined,
          activeNode: requireNonEmptyString(req.body.activeNode, 200) || undefined,
          lessonContext: requireNonEmptyString(req.body.lessonContext, 300) || undefined,
          activeTimestamp: requireNonEmptyString(req.body.activeTimestamp, 40) || undefined,
        });

        await recordAiUsage(
          {
            surface: 'tutor_chat',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'ok',
            latencyMs: Date.now() - startedAt,
            promptChars: message.length,
            responseChars: generated.reply.length,
          },
          db
        );

        return res.json({
          reply: generated.reply,
          modelUsed: generated.modelUsed,
          routingMode: generated.routingMode,
          reasoningDepth: generated.reasoningDepth,
          offlineFallback: generated.offlineFallback,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Internal server error';
        await recordAiUsage(
          {
            surface: 'tutor_chat',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'error',
            latencyMs: Date.now() - startedAt,
            promptChars: 0,
            responseChars: 0,
          },
          db
        );
        console.error('Tutor chat error:', msg);
        return res.status(500).json({ error: msg });
      }
    }
  );

  const handleDiagnosticAnalyze = async (
    req: Parameters<Parameters<typeof router.post>[1]>[0],
    res: Parameters<Parameters<typeof router.post>[1]>[1]
  ) => {
    const startedAt = Date.now();
    const db = safeDb();
    const ctx = req.authContext!;

    try {
      const rawLogDump =
        requireNonEmptyString(req.body.logDump, 8000) ||
        [
          requireNonEmptyString(req.body.command, 500),
          requireNonEmptyString(req.body.output, 7000),
        ]
          .filter(Boolean)
          .join('\n')
          .trim() ||
        null;

      let cleanImageBase64: string | undefined;
      let validMimeType: 'image/png' | 'image/jpeg' | 'image/webp' | undefined;

      if (typeof req.body.imageBase64 === 'string' && req.body.imageBase64.trim().length > 0) {
        const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
        let rawMime = typeof req.body.imageMimeType === 'string' ? req.body.imageMimeType.trim() : '';
        let rawB64 = req.body.imageBase64.trim();

        const dataUrlMatch = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
          rawB64
        );
        if (dataUrlMatch) {
          rawMime = rawMime || dataUrlMatch[1].toLowerCase();
          rawB64 = dataUrlMatch[2];
        }

        if (!allowedMimes.has(rawMime)) {
          return res.status(400).json({
            error: 'Unsupported image format. Allowed MIME types: image/png, image/jpeg, image/webp.',
            code: 'INVALID_IMAGE_MIME',
          });
        }

        const compactBase64 = rawB64.replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compactBase64)) {
          return res.status(400).json({
            error: 'Invalid base64 image payload.',
            code: 'INVALID_IMAGE_BASE64',
          });
        }

        const byteLen = Buffer.from(compactBase64, 'base64').byteLength;
        if (byteLen === 0 || byteLen > 3 * 1024 * 1024) {
          return res.status(400).json({
            error: 'Image screenshot must be between 1 byte and 3 MB.',
            code: 'IMAGE_TOO_LARGE',
          });
        }

        cleanImageBase64 = compactBase64;
        validMimeType = rawMime as 'image/png' | 'image/jpeg' | 'image/webp';
      }

      if (!rawLogDump && !cleanImageBase64) {
        return res.status(400).json({
          error: 'Provide a log dump (max 8000 chars) or a diagnostic screenshot image.',
        });
      }

      const settings = await getPlatformSettings(db);
      if (!settings.aiTutorEnabled) {
        await recordAiUsage(
          {
            surface: cleanImageBase64 ? 'tutor_multimodal' : 'tutor_cli',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'disabled_by_policy',
            latencyMs: Date.now() - startedAt,
            promptChars: (rawLogDump || '').length,
            responseChars: 0,
          },
          db
        );
        return res.status(503).json({
          error: 'AI Tutor is currently paused by the System Administrator.',
          code: 'AI_DISABLED_BY_ADMIN',
        });
      }

      const rate = checkDynamicAiRateLimit(`tutor:${ctx.uid}`, settings);
      if (!rate.allowed) {
        return res.status(429).json({
          error: `AI rate limit exceeded (${rate.limit} req/${settings.aiRateWindowMinutes}m).`,
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: rate.retryAfterSeconds,
        });
      }

      const language = req.body.language === 'fr' ? 'fr' : 'en';
      const generated = await analyzeCliDump({
        logDump: rawLogDump || '',
        environmentType: requireNonEmptyString(req.body.environmentType, 120) || undefined,
        imageBase64: cleanImageBase64,
        imageMimeType: validMimeType,
        language,
      });

      await recordAiUsage(
        {
          surface: cleanImageBase64 ? 'tutor_multimodal' : 'tutor_cli',
          actorUid: ctx.uid,
          actorRole: ctx.role || 'student',
          status: 'ok',
          latencyMs: Date.now() - startedAt,
          promptChars: (rawLogDump || '').length,
          responseChars: generated.reply.length,
        },
        db
      );

      return res.json({
        analysis: generated.reply,
        severity: generated.severity,
        subsystem: generated.subsystem,
        rootCauseSummary: generated.rootCauseSummary,
        findings: generated.findings,
        verificationCommands: generated.verificationCommands,
        recommendedLabId: generated.recommendedLabId,
        socraticQuestions: generated.socraticQuestions,
        hasImage: generated.hasImage,
        modelUsed: generated.modelUsed,
        routingMode: generated.routingMode,
        reasoningDepth: generated.reasoningDepth,
        offlineFallback: generated.offlineFallback,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      await recordAiUsage(
        {
          surface: req.body?.imageBase64 ? 'tutor_multimodal' : 'tutor_cli',
          actorUid: ctx.uid,
          actorRole: ctx.role || 'student',
          status: 'error',
          latencyMs: Date.now() - startedAt,
          promptChars: 0,
          responseChars: 0,
        },
        db
      );
      console.error('CLI/Multimodal analyze error:', msg);
      return res.status(502).json({
        error: msg,
        code: 'AI_DIAGNOSTIC_ERROR',
      });
    }
  };

  router.post(
    '/analyze-cli',
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    aiLimiter,
    validateJsonBody,
    handleDiagnosticAnalyze
  );

  router.post(
    '/analyze-diagnostic',
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    aiLimiter,
    validateJsonBody,
    handleDiagnosticAnalyze
  );

  router.post(
    '/voice-turn',
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    aiLimiter,
    validateJsonBody,
    async (req, res) => {
      const startedAt = Date.now();
      const db = safeDb();
      const ctx = req.authContext!;

      try {
        const rawAudio =
          typeof req.body.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
        if (!rawAudio) {
          return res.status(400).json({
            error: 'audioBase64 payload is required.',
            code: 'INVALID_AUDIO_PAYLOAD',
          });
        }

        let normalizedMime =
          typeof req.body.audioMimeType === 'string'
            ? req.body.audioMimeType.split(';')[0].trim().toLowerCase()
            : '';
        let compactAudio = rawAudio;

        const dataUrlMatch = /^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?,([A-Za-z0-9+/=\s]+)$/i.exec(
          rawAudio
        );
        if (dataUrlMatch) {
          normalizedMime = normalizedMime || dataUrlMatch[1].toLowerCase();
          compactAudio = dataUrlMatch[2];
        }

        const allowedAudioMimes = new Set([
          'audio/webm',
          'audio/mp4',
          'audio/wav',
          'audio/mpeg',
        ]);
        if (!allowedAudioMimes.has(normalizedMime)) {
          return res.status(400).json({
            error:
              'Unsupported audio format. Allowed MIME types: audio/webm, audio/mp4, audio/wav, audio/mpeg.',
            code: 'INVALID_AUDIO_MIME',
          });
        }

        compactAudio = compactAudio.replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compactAudio)) {
          return res.status(400).json({
            error: 'Invalid base64 audio payload.',
            code: 'INVALID_AUDIO_PAYLOAD',
          });
        }

        const byteLen = Buffer.from(compactAudio, 'base64').byteLength;
        if (byteLen === 0 || byteLen > 3 * 1024 * 1024) {
          return res.status(400).json({
            error: 'Voice audio clip must be between 1 byte and 3 MB.',
            code: 'AUDIO_TOO_LARGE',
          });
        }

        const settings = await getPlatformSettings(db);
        if (!settings.aiTutorEnabled) {
          await recordAiUsage(
            {
              surface: 'tutor_voice',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'disabled_by_policy',
              latencyMs: Date.now() - startedAt,
              promptChars: byteLen,
              responseChars: 0,
            },
            db
          );
          return res.status(503).json({
            error: 'AI Tutor is currently paused by the System Administrator.',
            code: 'AI_DISABLED_BY_ADMIN',
          });
        }

        const rate = checkDynamicAiRateLimit(`tutor:${ctx.uid}`, settings);
        if (!rate.allowed) {
          await recordAiUsage(
            {
              surface: 'tutor_voice',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'rate_limited',
              latencyMs: Date.now() - startedAt,
              promptChars: byteLen,
              responseChars: 0,
            },
            db
          );
          return res.status(429).json({
            error: `AI rate limit exceeded (${rate.limit} req/${settings.aiRateWindowMinutes}m). Retry in ${rate.retryAfterSeconds}s.`,
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSeconds: rate.retryAfterSeconds,
          });
        }

        const rawContext =
          req.body.context && typeof req.body.context === 'object' ? req.body.context : {};
        const voiceParams: VoiceTurnParams = {
          audioBase64: compactAudio,
          audioMimeType: normalizedMime as VoiceTurnParams['audioMimeType'],
          language: req.body.language === 'fr' ? 'fr' : 'en',
          voiceReply: req.body.voiceReply !== false,
          context: {
            surface: rawContext.surface === 'hardware_3d' ? 'hardware_3d' : 'tutor',
            assembly: requireNonEmptyString(rawContext.assembly, 64) || undefined,
            scenarioTitle: requireNonEmptyString(rawContext.scenarioTitle, 160) || undefined,
            selectedPart: requireNonEmptyString(rawContext.selectedPart, 120) || undefined,
            esdGrounded:
              typeof rawContext.esdGrounded === 'boolean' ? rawContext.esdGrounded : undefined,
            faultedParts: Array.isArray(rawContext.faultedParts)
              ? rawContext.faultedParts.slice(0, 10).map((p: unknown) => String(p).slice(0, 64))
              : undefined,
            podContext: requireNonEmptyString(rawContext.podContext, 200) || undefined,
          },
        };

        const handler = options?.voiceTurnHandler || runVoiceSocraticTurn;
        const result = await handler(voiceParams);

        await recordAiUsage(
          {
            surface: 'tutor_voice',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'ok',
            latencyMs: Date.now() - startedAt,
            promptChars: result.transcript.length,
            responseChars: result.reply.length,
          },
          db
        );

        return res.json({
          transcript: result.transcript,
          reply: result.reply,
          audioBase64: result.audioBase64,
          audioMimeType: result.audioMimeType,
          modelUsed: result.modelUsed,
          sttModelUsed: result.sttModelUsed,
          ttsModelUsed: result.ttsModelUsed,
          latencyMs: Date.now() - startedAt,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Voice Socratic coaching error';
        const errCode = (err as Error & { code?: string })?.code || 'VOICE_AI_ERROR';
        await recordAiUsage(
          {
            surface: 'tutor_voice',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'error',
            latencyMs: Date.now() - startedAt,
            promptChars: 0,
            responseChars: 0,
          },
          db
        );
        const statusCode =
          errCode === 'VOICE_AI_UNAVAILABLE'
            ? 503
            : errCode === 'VOICE_EMPTY_TRANSCRIPT'
            ? 422
            : 502;
        return res.status(statusCode).json({ error: msg, code: errCode });
      }
    }
  );

  router.post(
    '/study-plan',
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    aiLimiter,
    validateJsonBody,
    async (req, res) => {
      const startedAt = Date.now();
      const db = safeDb();
      const ctx = req.authContext!;

      try {
        const track =
          req.body.track === 'maintenance' || req.body.track === 'networking'
            ? req.body.track
            : 'dual';
        const targetCert = requireNonEmptyString(req.body.targetCert, 120) || undefined;
        const weakestDomains = Array.isArray(req.body.weakestDomains)
          ? req.body.weakestDomains.slice(0, 6).map((d: unknown) => String(d).slice(0, 80))
          : [];
        const completedLabs = Array.isArray(req.body.completedLabs)
          ? req.body.completedLabs.slice(0, 30).map((d: unknown) => String(d).slice(0, 80))
          : [];
        const upcomingMilestones = Array.isArray(req.body.upcomingMilestones)
          ? req.body.upcomingMilestones
              .filter((m: unknown) => m && typeof m === 'object' && typeof (m as Record<string, unknown>).targetDate === 'string')
              .slice(0, 10)
              .map((m: Record<string, unknown>) => ({
                id: typeof m.id === 'string' ? m.id.slice(0, 128) : undefined,
                title: String(m.title || m.titleEn || 'Certification Target').slice(0, 160),
                targetCert: String(m.targetCert || targetCert || 'Cisco CCNA 200-301').slice(0, 120),
                targetDate: String(m.targetDate).slice(0, 32),
                daysRemaining: typeof m.daysRemaining === 'number' ? m.daysRemaining : undefined,
                source: m.source === 'cohort' ? ('cohort' as const) : ('learner' as const),
                targetReadiness: typeof m.targetReadiness === 'number' ? m.targetReadiness : 80,
              }))
          : [];
        const dueFlashcardsCount =
          typeof req.body.dueFlashcardsCount === 'number'
            ? Math.max(0, Math.min(200, Math.round(req.body.dueFlashcardsCount)))
            : 0;
        const recentScores = Array.isArray(req.body.recentScores)
          ? req.body.recentScores
              .slice(0, 10)
              .map((n: unknown) => Number(n))
              .filter((n: number) => Number.isFinite(n) && n >= 0 && n <= 100)
          : [];
        const language = req.body.language === 'fr' ? 'fr' : 'en';

        const settings = await getPlatformSettings(db);
        if (!settings.aiTutorEnabled) {
          await recordAiUsage(
            {
              surface: 'tutor_study_plan',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'disabled_by_policy',
              latencyMs: Date.now() - startedAt,
              promptChars: weakestDomains.join(',').length,
              responseChars: 0,
            },
            db
          );
          return res.status(503).json({
            error: 'AI Tutor is currently paused by the System Administrator.',
            code: 'AI_DISABLED_BY_ADMIN',
          });
        }

        const rate = checkDynamicAiRateLimit(`tutor:${ctx.uid}`, settings);
        if (!rate.allowed) {
          await recordAiUsage(
            {
              surface: 'tutor_study_plan',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'rate_limited',
              latencyMs: Date.now() - startedAt,
              promptChars: 0,
              responseChars: 0,
            },
            db
          );
          return res.status(429).json({
            error: `AI rate limit exceeded (${rate.limit} req/${settings.aiRateWindowMinutes}m).`,
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSeconds: rate.retryAfterSeconds,
          });
        }

        const handler = options?.studyPlanHandler || generateAdaptiveStudyPlan;
        const generated = await handler({
          userId: ctx.uid,
          track,
          targetCert,
          weakestDomains,
          completedLabs,
          upcomingMilestones,
          dueFlashcardsCount,
          recentScores,
          language,
        });

        const nowIso = new Date().toISOString();
        const planId = `plan_${ctx.uid.slice(0, 24)}_${Date.now().toString(36)}`;
        const sortedMilestones = [...upcomingMilestones].sort((a, b) =>
          a.targetDate.localeCompare(b.targetDate)
        );
        const primaryMilestone = sortedMilestones[0] || null;
        const resolvedMilestoneDate =
          generated.primaryMilestoneDate || normalizeDateIso(primaryMilestone?.targetDate) || undefined;
        const scheduledSteps = assignStepScheduleDates(
          generated.steps || [],
          resolvedMilestoneDate || null
        );
        const totalMins = scheduledSteps.reduce(
          (sum, s) => sum + Math.max(5, Math.round(s.estimatedMinutes || 20)),
          0
        );
        const computedDailyGoalMinutes =
          typeof generated.dailyGoalMinutes === 'number'
            ? generated.dailyGoalMinutes
            : Math.min(120, Math.max(15, Math.ceil((totalMins + dueFlashcardsCount * 2) / 5)));

        const plan = {
          id: planId,
          userId: ctx.uid,
          ...generated,
          steps: scheduledSteps,
          ...(generated.primaryMilestoneId || primaryMilestone?.id
            ? { primaryMilestoneId: generated.primaryMilestoneId || primaryMilestone?.id }
            : {}),
          ...(resolvedMilestoneDate ? { primaryMilestoneDate: resolvedMilestoneDate } : {}),
          dailyGoalMinutes: computedDailyGoalMinutes,
          completedMinutesToday: generated.completedMinutesToday ?? 0,
          lastCalculatedDate: generated.lastCalculatedDate || nowIso.slice(0, 10),
          pacingStatus: generated.pacingStatus ?? 'on_track',
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        if (db) {
          try {
            await db.collection('study_plans').doc(planId).set(plan);
          } catch {
            // Starter tier client fallback persists via firestoreService
          }
        }

        await recordAiUsage(
          {
            surface: 'tutor_study_plan',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'ok',
            latencyMs: Date.now() - startedAt,
            promptChars: weakestDomains.join(',').length,
            responseChars: plan.summaryEn.length + plan.steps.length * 40,
          },
          db
        );

        return res.json({
          plan,
          dailyGoal: {
            dailyMinutesTarget: computedDailyGoalMinutes,
            dailyGoalMinutes: computedDailyGoalMinutes,
            completedMinutesToday: plan.completedMinutesToday,
            pacingStatus: plan.pacingStatus,
            primaryMilestoneDate: resolvedMilestoneDate ?? null,
          },
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to build adaptive study plan';
        await recordAiUsage(
          {
            surface: 'tutor_study_plan',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'error',
            latencyMs: Date.now() - startedAt,
            promptChars: 0,
            responseChars: 0,
          },
          db
        );
        return res.status(502).json({ error: msg, code: 'AI_STUDY_PLAN_ERROR' });
      }
    }
  );

  router.post(
    '/flashcards/generate',
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    aiLimiter,
    validateJsonBody,
    async (req, res) => {
      const startedAt = Date.now();
      const db = safeDb();
      const ctx = req.authContext!;

      try {
        const track =
          req.body.track === 'maintenance' || req.body.track === 'networking'
            ? req.body.track
            : 'dual';
        const focusDomains = Array.isArray(req.body.focusDomains)
          ? req.body.focusDomains.slice(0, 5).map((d: unknown) => String(d).slice(0, 80))
          : [];
        const count =
          typeof req.body.count === 'number'
            ? Math.max(4, Math.min(10, Math.round(req.body.count)))
            : 6;

        const settings = await getPlatformSettings(db);
        if (!settings.aiTutorEnabled) {
          await recordAiUsage(
            {
              surface: 'tutor_flashcards',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'disabled_by_policy',
              latencyMs: Date.now() - startedAt,
              promptChars: focusDomains.join(',').length,
              responseChars: 0,
            },
            db
          );
          return res.status(503).json({
            error: 'AI Tutor is currently paused by the System Administrator.',
            code: 'AI_DISABLED_BY_ADMIN',
          });
        }

        const rate = checkDynamicAiRateLimit(`tutor:${ctx.uid}`, settings);
        if (!rate.allowed) {
          await recordAiUsage(
            {
              surface: 'tutor_flashcards',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'student',
              status: 'rate_limited',
              latencyMs: Date.now() - startedAt,
              promptChars: 0,
              responseChars: 0,
            },
            db
          );
          return res.status(429).json({
            error: `AI rate limit exceeded (${rate.limit} req/${settings.aiRateWindowMinutes}m).`,
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSeconds: rate.retryAfterSeconds,
          });
        }

        const handler = options?.flashcardsHandler || generateFlashcardBatch;
        const result = await handler({ track, focusDomains, count });
        const nowIso = new Date().toISOString();

        const cards = result.cards.map((c, idx) => ({
          id: `fc_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          userId: ctx.uid,
          domain: c.domain,
          track: c.track,
          frontEn: c.frontEn,
          frontFr: c.frontFr,
          backEn: c.backEn,
          backFr: c.backFr,
          hintEn: c.hintEn,
          hintFr: c.hintFr,
          intervalDays: 0,
          easeFactor: 2.5,
          repetitions: 0,
          nextReviewAt: nowIso,
          reviewCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        }));

        if (db) {
          try {
            await Promise.all(cards.map((card) => db.collection('flashcards').doc(card.id).set(card)));
          } catch {
            // Starter tier client persists via firestoreService
          }
        }

        await recordAiUsage(
          {
            surface: 'tutor_flashcards',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'ok',
            latencyMs: Date.now() - startedAt,
            promptChars: focusDomains.join(',').length,
            responseChars: cards.length * 80,
          },
          db
        );

        return res.json({
          cards,
          modelUsed: result.modelUsed,
          offlineFallback: result.offlineFallback,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to generate flashcard deck';
        await recordAiUsage(
          {
            surface: 'tutor_flashcards',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'student',
            status: 'error',
            latencyMs: Date.now() - startedAt,
            promptChars: 0,
            responseChars: 0,
          },
          db
        );
        return res.status(502).json({ error: msg, code: 'AI_FLASHCARDS_ERROR' });
      }
    }
  );

  return router;
}
