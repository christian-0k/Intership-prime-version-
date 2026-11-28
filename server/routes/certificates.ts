import { RequestHandler, Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { getApiRateLimiter } from '../middleware/rateLimit';
import { writeAuditLog } from '../services/auditLogService';
import { getAdminDb } from '../services/firebaseAdmin';
import { evaluateAndIssueTrackCertificates } from '../services/certificateService';

export interface CertificatesRouterDeps {
  db?: ReturnType<typeof getAdminDb>;
  authMiddleware?: RequestHandler;
  auditWriter?: typeof writeAuditLog;
}

export function createCertificatesRouter(deps: CertificatesRouterDeps = {}): Router {
  const router = Router();
  const limiter = getApiRateLimiter();
  const authGuard = deps.authMiddleware || requireAuth;

  router.post('/evaluate', limiter, authGuard, async (req, res) => {
    const authCtx = req.authContext!;
    const db = deps.db || (() => {
      try {
        return getAdminDb();
      } catch {
        return null;
      }
    })();

    if (!db) {
      return res.status(503).json({
        error: 'Certificate evaluator unavailable without backend Firestore access.',
      });
    }

    const requestedStudentId =
      typeof req.body?.studentId === 'string' && req.body.studentId.trim()
        ? req.body.studentId.trim()
        : authCtx.uid;

    const isStaff = ['instructor', 'admin', 'system_admin'].includes(authCtx.role || '');
    if (requestedStudentId !== authCtx.uid && !isStaff) {
      return res.status(403).json({ error: 'Forbidden: cannot evaluate another student.' });
    }

    try {
      const result = await evaluateAndIssueTrackCertificates({
        db,
        studentId: requestedStudentId,
        studentName:
          typeof req.body?.studentName === 'string' ? req.body.studentName : authCtx.email,
        actorUid: authCtx.uid,
        auditWriter: deps.auditWriter,
      });

      return res.json({
        ok: true,
        ...result,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to evaluate track certificates.',
      });
    }
  });

  return router;
}
