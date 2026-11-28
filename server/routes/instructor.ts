import { RequestHandler, Router } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { validateNetMentorYaml } from '../../shared/phase5';
import { requireAuth, requireRole } from '../middleware/auth';
import { getAiRateLimiter } from '../middleware/rateLimit';
import { requireNonEmptyString, validateJsonBody } from '../middleware/validate';
import { getAdminDb } from '../services/firebaseAdmin';
import {
  generateInstructorLabOrQuestions,
  type InstructorAiAuthorResult,
} from '../services/geminiService';
import {
  checkDynamicAiRateLimit,
  getPlatformSettings,
  recordAiUsage,
} from '../services/platformPolicyService';

export interface InstructorRouterOptions {
  db?: Pick<Firestore, 'collection'> | null;
  authMiddleware?: RequestHandler;
  aiAuthorHandler?: (params: {
    mode: 'yaml_lab' | 'quiz_questions';
    topic: string;
    track: 'networking' | 'maintenance' | 'dual';
    targetCert?: string;
    difficulty?: 'Beginner' | 'Intermediate' | 'Hard';
    count?: number;
    language?: 'en' | 'fr';
  }) => Promise<InstructorAiAuthorResult>;
}

export function createInstructorRouter(options?: InstructorRouterOptions): Router {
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
    '/ai-author',
    authGuard,
    requireRole('instructor', 'admin', 'system_admin'),
    aiLimiter,
    validateJsonBody,
    async (req, res) => {
      const startedAt = Date.now();
      const db = safeDb();
      const ctx = req.authContext!;

      try {
        const mode = req.body.mode === 'quiz_questions' ? 'quiz_questions' : 'yaml_lab';
        const topic = requireNonEmptyString(req.body.topic, 300);
        if (!topic) {
          return res.status(400).json({ error: 'Topic prompt is required (max 300 chars).' });
        }

        const track =
          req.body.track === 'maintenance' || req.body.track === 'networking'
            ? req.body.track
            : 'dual';
        const difficulty =
          req.body.difficulty === 'Beginner' || req.body.difficulty === 'Hard'
            ? req.body.difficulty
            : 'Intermediate';

        const settings = await getPlatformSettings(db);
        if (!settings.aiTutorEnabled) {
          await recordAiUsage(
            {
              surface: 'instructor_ai_author',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'instructor',
              status: 'disabled_by_policy',
              latencyMs: Date.now() - startedAt,
              promptChars: topic.length,
              responseChars: 0,
            },
            db
          );
          return res.status(503).json({
            error: 'AI services are currently paused by System Administrator policy.',
            code: 'AI_DISABLED_BY_ADMIN',
          });
        }

        const rate = checkDynamicAiRateLimit(`inst:${ctx.uid}`, settings);
        if (!rate.allowed) {
          await recordAiUsage(
            {
              surface: 'instructor_ai_author',
              actorUid: ctx.uid,
              actorRole: ctx.role || 'instructor',
              status: 'rate_limited',
              latencyMs: Date.now() - startedAt,
              promptChars: topic.length,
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

        const handler = options?.aiAuthorHandler || generateInstructorLabOrQuestions;
        const result = await handler({
          mode,
          topic,
          track,
          targetCert: requireNonEmptyString(req.body.targetCert, 120) || undefined,
          difficulty,
          count: typeof req.body.count === 'number' ? req.body.count : undefined,
          language: req.body.language === 'fr' ? 'fr' : 'en',
        });

        const yamlValidation =
          result.mode === 'yaml_lab' && result.yamlContent
            ? validateNetMentorYaml(result.yamlContent)
            : null;

        await recordAiUsage(
          {
            surface: 'instructor_ai_author',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'instructor',
            status: 'ok',
            latencyMs: Date.now() - startedAt,
            promptChars: topic.length,
            responseChars: (result.yamlContent || result.summaryEn).length,
          },
          db
        );

        return res.json({
          ...result,
          yamlValidation,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'AI authoring failed';
        await recordAiUsage(
          {
            surface: 'instructor_ai_author',
            actorUid: ctx.uid,
            actorRole: ctx.role || 'instructor',
            status: 'error',
            latencyMs: Date.now() - startedAt,
            promptChars: 0,
            responseChars: 0,
          },
          db
        );
        return res.status(502).json({ error: msg, code: 'AI_AUTHOR_ERROR' });
      }
    }
  );

  return router;
}
