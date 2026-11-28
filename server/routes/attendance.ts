import { RequestHandler, Router } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { AttendanceSessionRecord, generateSessionCode } from '../../shared/phase5';
import { requireAuth, requireRole } from '../middleware/auth';
import { getApiRateLimiter } from '../middleware/rateLimit';
import { requireNonEmptyString, validateJsonBody } from '../middleware/validate';
import { writeAuditLog } from '../services/auditLogService';
import { getAdminDb } from '../services/firebaseAdmin';

export interface AttendanceRouterDeps {
  db?: Pick<Firestore, 'collection'> | null;
  authMiddleware?: RequestHandler;
  auditWriter?: typeof writeAuditLog;
}

export function createAttendanceRouter(deps: AttendanceRouterDeps = {}): Router {
  const router = Router();
  const limiter = getApiRateLimiter();
  const authGuard = deps.authMiddleware || requireAuth;
  const auditWriter = deps.auditWriter || writeAuditLog;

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

  router.post(
    '/sessions',
    limiter,
    authGuard,
    requireRole('instructor', 'lab_tech', 'admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const db = safeDb();
      const cohortId = requireNonEmptyString(req.body.cohortId, 128) || 'CCNA-2026-ALPHA';
      const cohortCode = requireNonEmptyString(req.body.cohortCode, 64) || undefined;
      const cohortName = requireNonEmptyString(req.body.cohortName, 160) || undefined;
      const bay = requireNonEmptyString(req.body.bay, 64) || undefined;
      const reservationId = requireNonEmptyString(req.body.reservationId, 128) || undefined;
      const durationMinutes = Math.max(
        5,
        Math.min(480, Math.round(Number(req.body.durationMinutes || 30)))
      );

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + durationMinutes * 60_000).toISOString();
      const sessionId = `atts_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const code = generateSessionCode();

      const session: AttendanceSessionRecord = {
        id: sessionId,
        cohortId,
        ...(cohortCode ? { cohortCode } : {}),
        ...(cohortName ? { cohortName } : {}),
        hostUid: ctx.uid,
        hostName: requireNonEmptyString(req.body.hostName, 120) || ctx.email || ctx.uid,
        hostRole: ctx.role || 'instructor',
        ...(bay ? { bay } : {}),
        ...(reservationId ? { reservationId } : {}),
        code,
        active: true,
        durationMinutes,
        checkInCount: 0,
        expiresAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      let firestoreSynced = false;
      if (db) {
        try {
          await db.collection('attendance_sessions').doc(sessionId).set(session);
          await auditWriter(db as never, {
            actorUid: ctx.uid,
            actor: ctx.email || ctx.uid,
            actorRole: ctx.role || 'instructor',
            action: 'QR_ATTENDANCE_SESSION_STARTED',
            target: `${cohortId} (${code})`,
            reason: `Live check-in session open for ${durationMinutes}m`,
            status: 'SUCCESS',
          });
          firestoreSynced = true;
        } catch {
          firestoreSynced = false;
        }
      }

      return res.status(201).json({
        ok: true,
        session,
        firestoreSynced,
      });
    }
  );

  router.post(
    '/sessions/:sessionId/close',
    limiter,
    authGuard,
    requireRole('instructor', 'lab_tech', 'admin', 'system_admin'),
    async (req, res) => {
      const ctx = req.authContext!;
      const db = safeDb();
      const sessionId = String(req.params.sessionId || '').trim();
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(sessionId)) {
        return res.status(400).json({ error: 'Invalid sessionId' });
      }

      let firestoreSynced = false;
      if (db) {
        try {
          await db.collection('attendance_sessions').doc(sessionId).set(
            {
              active: false,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          await auditWriter(db as never, {
            actorUid: ctx.uid,
            actor: ctx.email || ctx.uid,
            actorRole: ctx.role || 'instructor',
            action: 'QR_ATTENDANCE_SESSION_CLOSED',
            target: sessionId,
            reason: 'Instructor/Tech closed check-in window',
            status: 'SUCCESS',
          });
          firestoreSynced = true;
        } catch {
          firestoreSynced = false;
        }
      }

      return res.json({
        ok: true,
        sessionId,
        active: false,
        firestoreSynced,
      });
    }
  );

  router.post(
    '/check-in',
    limiter,
    authGuard,
    requireRole('student', 'instructor', 'lab_tech', 'admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const db = safeDb();
      const rawCode = requireNonEmptyString(req.body.code, 24)?.toUpperCase() || '';
      const rawSessionId = requireNonEmptyString(req.body.sessionId, 128) || '';

      if (!rawCode && !rawSessionId) {
        return res.status(400).json({
          error: 'Check-in session code or sessionId is required.',
          code: 'MISSING_SESSION_CODE',
        });
      }

      if (!db) {
        return res.status(503).json({
          error: 'Backend check-in DB unavailable in Starter Tier; complete check-in directly via client Firestore.',
          code: 'CLIENT_FIRESTORE_FALLBACK',
        });
      }

      try {
        let sessionDoc: AttendanceSessionRecord | null = null;
        if (rawSessionId) {
          const snap = await db.collection('attendance_sessions').doc(rawSessionId).get();
          if (snap.exists) {
            sessionDoc = snap.data() as AttendanceSessionRecord;
          }
        }
        if (!sessionDoc && rawCode) {
          const snap = await db
            .collection('attendance_sessions')
            .where('code', '==', rawCode)
            .where('active', '==', true)
            .limit(1)
            .get();
          if (!snap.empty) {
            sessionDoc = snap.docs[0].data() as AttendanceSessionRecord;
          }
        }

        if (!sessionDoc || !sessionDoc.active) {
          return res.status(404).json({
            error: 'No active check-in session matches that code.',
            code: 'SESSION_NOT_FOUND',
          });
        }

        const nowMs = Date.now();
        if (new Date(sessionDoc.expiresAt).getTime() <= nowMs) {
          return res.status(410).json({
            error: 'This QR check-in window has expired.',
            code: 'SESSION_EXPIRED',
          });
        }

        const dateStr = new Date(nowMs).toISOString().slice(0, 10);
        const attId = `${sessionDoc.cohortId}_${ctx.uid}_${dateStr}`
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 128);
        const lateCutoffMs = new Date(sessionDoc.createdAt).getTime() + 15 * 60_000;
        const status: 'present' | 'late' = nowMs > lateCutoffMs ? 'late' : 'present';

        const record = {
          id: attId,
          studentId: ctx.uid,
          studentName: requireNonEmptyString(req.body.studentName, 120) || ctx.email || ctx.uid,
          cohortId: sessionDoc.cohortId,
          date: dateStr,
          status,
          checkInMethod: 'qr_scanner' as const,
          sessionId: sessionDoc.id,
        };

        await db.collection('cohort_attendance').doc(attId).set(record, { merge: true });
        await db.collection('attendance_sessions').doc(sessionDoc.id).set(
          {
            checkInCount: (sessionDoc.checkInCount || 0) + 1,
            updatedAt: new Date(nowMs).toISOString(),
          },
          { merge: true }
        );

        await auditWriter(db as never, {
          actorUid: ctx.uid,
          actor: ctx.email || ctx.uid,
          actorRole: ctx.role || 'student',
          action: 'QR_CHECKIN_RECORDED',
          target: `${sessionDoc.cohortId} (${sessionDoc.code})`,
          reason: `Checked in as ${status}`,
          status: 'SUCCESS',
        });

        return res.json({
          ok: true,
          record,
          session: {
            ...sessionDoc,
            checkInCount: (sessionDoc.checkInCount || 0) + 1,
          },
        });
      } catch (err) {
        return res.status(503).json({
          error: err instanceof Error ? err.message : 'Unable to process check-in on server.',
          code: 'CLIENT_FIRESTORE_FALLBACK',
        });
      }
    }
  );

  return router;
}
