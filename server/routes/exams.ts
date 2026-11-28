import crypto from 'crypto';
import { RequestHandler, Router } from 'express';
import {
  CERTIFICATION_EXAM_BLUEPRINTS,
  CERTIFICATION_EXAM_LIST,
  type CertExamTrack,
  type ExamDomainResult,
  type ExamReviewItem,
  type PublicExamQuestion,
} from '../../shared/certificationExams';
import {
  findServerExamQuestion,
  selectExamQuestionsForTrack,
} from '../data/examQuestionBank';
import { requireAuth, requireRole } from '../middleware/auth';
import { getApiRateLimiter } from '../middleware/rateLimit';
import { validateJsonBody } from '../middleware/validate';
import { writeAuditLog } from '../services/auditLogService';
import { evaluateAndIssueTrackCertificates } from '../services/certificateService';
import { getAdminDb } from '../services/firebaseAdmin';

interface ServerExamSessionRecord {
  id: string;
  userId: string;
  userEmail: string;
  userRole: string;
  track: CertExamTrack;
  title: string;
  questionIds: string[];
  status: 'in_progress' | 'submitted' | 'expired';
  durationSeconds: number;
  passPercent: number;
  startedAt: string;
  expiresAt: string;
  submittedAt?: string;
  score?: number;
  maxScore?: number;
  percentage?: number;
  passed?: boolean;
}

export interface ExamsRouterDeps {
  db?: ReturnType<typeof getAdminDb> | null;
  authMiddleware?: RequestHandler;
  auditWriter?: typeof writeAuditLog;
  nowMs?: () => number;
}

const memoryExamSessions = new Map<string, ServerExamSessionRecord>();
const GRACE_PERIOD_MS = 30_000;

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function scoreToLetterGrade(pct: number): string {
  if (pct >= 93) return 'A';
  if (pct >= 87) return 'A-';
  if (pct >= 80) return 'B+';
  if (pct >= 75) return 'B';
  if (pct >= 70) return 'C+';
  if (pct >= 60) return 'C';
  return 'F';
}

export function createExamsRouter(deps: ExamsRouterDeps = {}): Router {
  const router = Router();
  const limiter = getApiRateLimiter();
  const authGuard = deps.authMiddleware || requireAuth;
  const auditWriter = deps.auditWriter || writeAuditLog;
  const getNowMs = deps.nowMs || (() => Date.now());

  function safeDb() {
    if ('db' in deps) {
      return deps.db ?? null;
    }
    try {
      return getAdminDb();
    } catch {
      return null;
    }
  }

  router.get('/catalog', limiter, (_req, res) => {
    res.json({ exams: CERTIFICATION_EXAM_LIST });
  });

  router.post(
    '/start',
    limiter,
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const db = safeDb();
      const track = req.body.track as CertExamTrack;

      if (!track || !(track in CERTIFICATION_EXAM_BLUEPRINTS)) {
        return res.status(400).json({
          error: 'Invalid certification track. Expected ccna_200_301, comptia_a_plus, or dual_infra.',
          code: 'INVALID_EXAM_TRACK',
        });
      }

      const blueprint = CERTIFICATION_EXAM_BLUEPRINTS[track];
      const language = req.body.language === 'fr' ? 'fr' : 'en';
      const selected = shuffleArray(selectExamQuestionsForTrack(track));
      const nowMs = getNowMs();
      const startedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + blueprint.durationSeconds * 1000).toISOString();
      const sessionId = `exam_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const title = language === 'fr' ? blueprint.titleFr : blueprint.titleEn;

      const sessionDoc: ServerExamSessionRecord = {
        id: sessionId,
        userId: ctx.uid,
        userEmail: ctx.email || ctx.uid,
        userRole: ctx.role || 'student',
        track,
        title,
        questionIds: selected.map((q) => q.id),
        status: 'in_progress',
        durationSeconds: blueprint.durationSeconds,
        passPercent: blueprint.passPercent,
        startedAt,
        expiresAt,
      };

      memoryExamSessions.set(sessionId, sessionDoc);
      if (db) {
        try {
          await db.collection('exam_sessions').doc(sessionId).set(sessionDoc);
        } catch {
          // Graceful memory fallback if Admin DB IAM is unavailable
        }
      }

      const publicQuestions: PublicExamQuestion[] = selected.map((q) => ({
        id: q.id,
        domain: q.domain,
        difficulty: q.difficulty,
        prompt: q.prompt,
        options: q.options,
      }));

      return res.status(201).json({
        sessionId,
        track,
        title,
        durationSeconds: blueprint.durationSeconds,
        passPercent: blueprint.passPercent,
        startedAt,
        expiresAt,
        questions: publicQuestions,
      });
    }
  );

  router.post(
    '/submit',
    limiter,
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const db = safeDb();
      const sessionId = typeof req.body.sessionId === 'string' ? req.body.sessionId.trim() : '';

      if (!sessionId || !/^[a-zA-Z0-9_-]{4,128}$/.test(sessionId)) {
        return res.status(400).json({
          error: 'Valid sessionId is required.',
          code: 'INVALID_SESSION_ID',
        });
      }

      let session: ServerExamSessionRecord | undefined = memoryExamSessions.get(sessionId);
      if (!session && db) {
        try {
          const snap = await db.collection('exam_sessions').doc(sessionId).get();
          if (snap.exists) {
            session = snap.data() as ServerExamSessionRecord;
          }
        } catch {
          // Non-fatal
        }
      }

      if (!session) {
        return res.status(404).json({
          error: 'Exam session not found.',
          code: 'EXAM_SESSION_NOT_FOUND',
        });
      }

      if (session.userId !== ctx.uid) {
        return res.status(403).json({
          error: 'Forbidden: exam session belongs to another account.',
          code: 'EXAM_OWNERSHIP_MISMATCH',
        });
      }

      if (session.status === 'submitted') {
        return res.status(409).json({
          error: 'This timed exam session has already been submitted.',
          code: 'EXAM_ALREADY_SUBMITTED',
        });
      }

      const nowMs = getNowMs();
      const expiresMs = Date.parse(session.expiresAt);
      const startedMs = Date.parse(session.startedAt);
      const timedOutGraceApplied = Number.isFinite(expiresMs) && nowMs > expiresMs;

      if (Number.isFinite(expiresMs) && nowMs > expiresMs + GRACE_PERIOD_MS) {
        session.status = 'expired';
        memoryExamSessions.set(sessionId, session);
        if (db) {
          try {
            await db.collection('exam_sessions').doc(sessionId).set(
              { status: 'expired' },
              { merge: true }
            );
          } catch {
            // Non-fatal
          }
        }
        return res.status(409).json({
          error: 'Exam time window expired beyond the 30-second submission grace period.',
          code: 'EXAM_EXPIRED',
        });
      }

      const rawAnswers =
        req.body.answers && typeof req.body.answers === 'object'
          ? (req.body.answers as Record<string, unknown>)
          : {};

      let score = 0;
      const domainStats = new Map<string, { correct: number; total: number }>();
      const review: ExamReviewItem[] = [];

      for (const qid of session.questionIds) {
        const question = findServerExamQuestion(qid);
        if (!question) continue;

        const rawChoice = rawAnswers[qid];
        const selectedIndex =
          typeof rawChoice === 'number' && Number.isInteger(rawChoice) && rawChoice >= 0 && rawChoice < question.options.length
            ? rawChoice
            : null;

        const isCorrect = selectedIndex === question.correctIndex;
        if (isCorrect) score += 1;

        const prev = domainStats.get(question.domain) || { correct: 0, total: 0 };
        domainStats.set(question.domain, {
          correct: prev.correct + (isCorrect ? 1 : 0),
          total: prev.total + 1,
        });

        review.push({
          questionId: question.id,
          domain: question.domain,
          prompt: question.prompt,
          options: question.options,
          selectedIndex,
          correctIndex: question.correctIndex,
          isCorrect,
          explanation: question.explanation,
        });
      }

      const maxScore = Math.max(1, review.length);
      const percentage = Math.round((score / maxScore) * 100);
      const passed = percentage >= session.passPercent;
      const completedAt = new Date(nowMs).toISOString();
      const durationSeconds = Math.max(
        1,
        Math.min(
          session.durationSeconds + 30,
          Math.round((nowMs - (Number.isFinite(startedMs) ? startedMs : nowMs)) / 1000)
        )
      );

      const domainBreakdown: ExamDomainResult[] = Array.from(domainStats.entries()).map(
        ([domain, stats]) => ({
          domain,
          correct: stats.correct,
          total: stats.total,
          percentage: Math.round((stats.correct / Math.max(1, stats.total)) * 100),
        })
      );

      const blueprint = CERTIFICATION_EXAM_BLUEPRINTS[session.track];
      const attemptId = `att_${sessionId}`.slice(0, 128);
      const gradeId = `grd_${sessionId}`.slice(0, 128);

      session.status = 'submitted';
      session.submittedAt = completedAt;
      session.score = score;
      session.maxScore = maxScore;
      session.percentage = percentage;
      session.passed = passed;
      memoryExamSessions.set(sessionId, session);

      let issuedCertificates: Array<{
        id: string;
        certHash: string;
        title: string;
        track: 'networking' | 'maintenance' | 'dual';
      }> = [];

      if (db) {
        try {
          await db.collection('exam_sessions').doc(sessionId).set(session, { merge: true });

          await db
            .collection('quiz_attempts')
            .doc(attemptId)
            .set({
              id: attemptId,
              userId: ctx.uid,
              userRole: ctx.role || 'student',
              track: blueprint.linkedCertTrack,
              mode: 'timed',
              quizTitle: session.title.slice(0, 160),
              score,
              maxScore,
              percentage,
              passed,
              verifiedByServer: true,
              examSessionId: sessionId,
              domainBreakdown: domainBreakdown.map((d) => ({
                domain: d.domain,
                correct: d.correct,
                total: d.total,
              })),
              durationSeconds,
              completedAt,
            });

          await db
            .collection('grades')
            .doc(gradeId)
            .set({
              id: gradeId,
              studentId: ctx.uid,
              studentName: ctx.email || ctx.uid,
              courseId: blueprint.code,
              score: percentage,
              letterGrade: scoreToLetterGrade(percentage),
              attemptId,
              syncedFromOffline: false,
              publishedAt: completedAt,
              publishedBy: 'exam_engine_server',
            });

          if (passed) {
            const certResult = await evaluateAndIssueTrackCertificates({
              db,
              studentId: ctx.uid,
              studentName: ctx.email || ctx.uid,
              actorUid: ctx.uid,
              auditWriter,
            });
            issuedCertificates = certResult.issued.map((c) => ({
              id: c.id,
              certHash: c.hash,
              title: c.trackTitle,
              track: blueprint.linkedCertTrack,
            }));
          }

          await auditWriter(db, {
            actorUid: ctx.uid,
            actor: ctx.email || ctx.uid,
            actorRole: ctx.role || 'student',
            action: 'TIMED_EXAM_SUBMITTED',
            target: `${blueprint.code} (${sessionId})`,
            reason: `Score ${score}/${maxScore} (${percentage}%) · ${passed ? 'PASSED' : 'REVIEW'}`,
            status: 'SUCCESS',
          });
        } catch {
          // Graceful non-fatal fallback if Admin DB IAM is unavailable
        }
      }

      return res.json({
        sessionId,
        attemptId,
        gradeId,
        track: session.track,
        score,
        maxScore,
        percentage,
        passed,
        passPercent: session.passPercent,
        durationSeconds,
        timedOutGraceApplied,
        domainBreakdown,
        review,
        issuedCertificates,
        completedAt,
      });
    }
  );

  return router;
}
