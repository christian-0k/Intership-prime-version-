import { RequestHandler, Router } from 'express';
import {
  evaluateEarlyWarningCandidates,
  type AlertDispatchRecord,
  type EarlyWarningStudentInput,
} from '../../shared/phase5';
import { requireAuth, requireRole } from '../middleware/auth';
import { getApiRateLimiter } from '../middleware/rateLimit';
import { validateJsonBody } from '../middleware/validate';
import { writeAuditLog } from '../services/auditLogService';
import { getAdminAuth, getAdminDb } from '../services/firebaseAdmin';
import { getPlatformSettings } from '../services/platformPolicyService';

export interface GuardianRouterDeps {
  db?: ReturnType<typeof getAdminDb> | null;
  authMiddleware?: RequestHandler;
  auditWriter?: typeof writeAuditLog;
  claimsUpdater?: (uid: string, claims: Record<string, unknown>) => Promise<void>;
}

export function createGuardianRouter(deps: GuardianRouterDeps = {}): Router {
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
    '/consent',
    limiter,
    authGuard,
    requireRole('student', 'admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const db = safeDb();
      const linkId = typeof req.body.linkId === 'string' ? req.body.linkId.trim() : '';
      const consentStatus = req.body.consentStatus;

      if (!linkId || !/^[a-zA-Z0-9_-]{3,128}$/.test(linkId)) {
        return res.status(400).json({ error: 'Valid linkId is required.', code: 'INVALID_LINK_ID' });
      }
      if (consentStatus !== 'granted' && consentStatus !== 'revoked') {
        return res.status(400).json({
          error: 'consentStatus must be either "granted" or "revoked".',
          code: 'INVALID_CONSENT_STATUS',
        });
      }

      if (!db) {
        return res.status(503).json({
          error: 'Guardian consent service requires backend Firestore access.',
          code: 'CONSENT_SERVICE_UNAVAILABLE',
        });
      }

      try {
        const linkRef = db.collection('guardian_links').doc(linkId);
        const linkSnap = await linkRef.get();
        if (!linkSnap.exists) {
          return res.status(404).json({ error: 'Guardian link not found.', code: 'LINK_NOT_FOUND' });
        }

        const link = linkSnap.data() || {};
        const studentId = String(link.studentId || '');
        const guardianId = String(link.guardianId || '');
        const isAdmin = ctx.role === 'admin' || ctx.role === 'system_admin';

        if (studentId !== ctx.uid && !isAdmin) {
          return res.status(403).json({
            error: 'Forbidden: only the student owner or an administrator may update guardian consent.',
            code: 'CONSENT_FORBIDDEN',
          });
        }

        const nowIso = new Date().toISOString();
        await linkRef.set(
          {
            consentStatus,
            updatedAt: nowIso,
          },
          { merge: true }
        );

        // Recompute granted linkedStudentIds for this guardian
        const allGuardianLinksSnap = await db
          .collection('guardian_links')
          .where('guardianId', '==', guardianId)
          .get();

        const activeStudentIds = new Set<string>();
        allGuardianLinksSnap.forEach((doc) => {
          const d = doc.data() || {};
          const docStatus = doc.id === linkId ? consentStatus : d.consentStatus;
          if (docStatus === 'granted' && d.studentId) {
            activeStudentIds.add(String(d.studentId));
          }
        });

        const boundedLinkedIds = Array.from(activeStudentIds).slice(0, 10);
        const guardianUserRef = db.collection('users').doc(guardianId);
        const guardianSnap = await guardianUserRef.get();
        const guardianData = guardianSnap.exists ? guardianSnap.data() || {} : {};
        await guardianUserRef.set({ linkedStudentIds: boundedLinkedIds }, { merge: true });

        try {
          if (deps.claimsUpdater) {
            await deps.claimsUpdater(guardianId, {
              role: guardianData.role || 'guardian',
              status: guardianData.status || 'active',
              linkedStudentIds: boundedLinkedIds,
            });
          } else {
            const adminAuth = getAdminAuth();
            const authUser = await adminAuth.getUser(guardianId);
            await adminAuth.setCustomUserClaims(guardianId, {
              ...(authUser.customClaims || {}),
              linkedStudentIds: boundedLinkedIds,
            });
          }
        } catch {
          // Non-fatal if Firebase Auth IAM unavailable in preview
        }

        const notifId = `notif_consent_${linkId}_${Date.now().toString(36)}`.slice(0, 128);
        await db
          .collection('notifications')
          .doc(notifId)
          .set({
            id: notifId,
            recipientUid: guardianId,
            recipientRole: 'guardian',
            category: 'guardian',
            titleEn:
              consentStatus === 'granted'
                ? 'Student Consent Granted'
                : 'Student Consent Revoked',
            titleFr:
              consentStatus === 'granted'
                ? 'Consentement Étudiant Accordé'
                : 'Consentement Étudiant Révoqué',
            bodyEn:
              consentStatus === 'granted'
                ? `Access to academic progress records was approved for link ${linkId}.`
                : `Academic dossier visibility was revoked for link ${linkId} per privacy policy.`,
            bodyFr:
              consentStatus === 'granted'
                ? `L’accès au dossier académique a été approuvé pour le lien ${linkId}.`
                : `La visibilité du dossier académique a été révoquée pour le lien ${linkId}.`,
            targetPath: '/guardian',
            read: false,
            createdBy: ctx.uid,
            createdAt: nowIso,
          });

        await auditWriter(db, {
          actorUid: ctx.uid,
          actor: ctx.email || ctx.uid,
          actorRole: ctx.role || 'student',
          action: 'GUARDIAN_CONSENT_UPDATED',
          target: `${linkId} (guardian:${guardianId})`,
          reason: `Consent set to ${consentStatus}`,
          status: 'SUCCESS',
        });

        return res.json({
          ok: true,
          linkId,
          guardianId,
          studentId,
          consentStatus,
          linkedStudentIds: boundedLinkedIds,
        });
      } catch (err) {
        return res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to update guardian consent.',
        });
      }
    }
  );

  router.post(
    '/evaluate-alerts',
    limiter,
    authGuard,
    requireRole('guardian', 'instructor', 'admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const db = safeDb();
      if (!db) {
        return res.status(503).json({
          error: 'Backend alert evaluator unavailable in Starter Tier; evaluate via client Firestore.',
          code: 'CLIENT_FIRESTORE_FALLBACK',
        });
      }

      try {
        const settings = await getPlatformSettings(db);
        const requestedGuardianId =
          typeof req.body.guardianId === 'string' && req.body.guardianId.trim()
            ? req.body.guardianId.trim()
            : ctx.uid;
        const targetGuardianId =
          ctx.role === 'guardian' ? ctx.uid : requestedGuardianId;

        const prefSnap = await db.collection('guardian_preferences').doc(targetGuardianId).get();
        const pref = prefSnap.exists ? prefSnap.data() || {} : {};
        const attFloor = Math.max(50, Math.min(95, Number(req.body.attFloor ?? pref.attFloor ?? 85)));
        const failThreshold = Math.max(
          1,
          Math.min(5, Number(req.body.failThreshold ?? pref.failThreshold ?? 2))
        );
        const preferredChannel: 'portal' | 'email' | 'sms' | 'webhook' = pref.smsAlerts
          ? 'sms'
          : pref.emailAlerts
          ? 'email'
          : pref.webhookAlerts
          ? 'webhook'
          : 'portal';

        const linksSnap = await db
          .collection('guardian_links')
          .where('guardianId', '==', targetGuardianId)
          .get();

        const inputs: EarlyWarningStudentInput[] = [];
        for (const linkDoc of linksSnap.docs) {
          const link = linkDoc.data() || {};
          const studentId = String(link.studentId || '');
          if (!studentId) continue;

          const [userSnap, attSnap, gradesSnap] = await Promise.all([
            db.collection('users').doc(studentId).get(),
            db.collection('cohort_attendance').where('studentId', '==', studentId).get(),
            db.collection('grades').where('studentId', '==', studentId).get(),
          ]);

          const userData = userSnap.exists ? userSnap.data() || {} : {};
          const attRows = attSnap.docs.map((d) => d.data() || {});
          const presentCount = attRows.filter(
            (r) => r.status === 'present' || r.status === 'excused'
          ).length;
          const attendanceRate =
            attRows.length > 0 ? Math.round((presentCount / attRows.length) * 100) : null;

          const gradeRows = gradesSnap.docs
            .map((d) => d.data() || {})
            .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
          const recentScores = gradeRows.map((g) => Number(g.score ?? 100));

          inputs.push({
            studentId,
            studentName: String(userData.displayName || userData.email || studentId),
            consentStatus:
              link.consentStatus === 'revoked' || link.consentStatus === 'pending'
                ? link.consentStatus
                : 'granted',
            attendanceRate,
            recentScores,
          });
        }

        const candidates = evaluateEarlyWarningCandidates(inputs, {
          guardianId: targetGuardianId,
          attFloor,
          failThreshold,
          preferredChannel,
          enforceAdultStudentConsent: settings.enforceAdultStudentConsent,
          allowedSections: settings.guardianAllowedSections,
        });

        const nowIso = new Date().toISOString();
        const alerts: AlertDispatchRecord[] = [];

        for (const c of candidates) {
          const dispatchId = `disp_${c.ruleCode.toLowerCase()}_${c.studentId.slice(0, 12)}_${Date.now().toString(36)}`
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 120);
          const record: AlertDispatchRecord = {
            id: dispatchId,
            ...c,
            triggeredByUid: ctx.uid,
            createdAt: nowIso,
          };
          await db.collection('alert_dispatches').doc(dispatchId).set(record);
          await db.collection('notifications').doc(`notif_${dispatchId}`.slice(0, 128)).set({
            id: `notif_${dispatchId}`.slice(0, 128),
            recipientUid: targetGuardianId,
            recipientRole: 'guardian',
            category: 'guardian',
            titleEn: `${c.ruleCode}: Early-Warning Alert`,
            titleFr: `${c.ruleCode} : Alerte Précoce`,
            bodyEn: c.summaryEn,
            bodyFr: c.summaryFr,
            targetPath: '/guardian/alerts',
            read: false,
            createdBy: ctx.uid,
            createdAt: nowIso,
          });
          alerts.push(record);
        }

        await auditWriter(db, {
          actorUid: ctx.uid,
          actor: ctx.email || ctx.uid,
          actorRole: ctx.role || 'guardian',
          action: 'EARLY_WARNING_DISPATCHED',
          target: targetGuardianId,
          reason: `Evaluated ${inputs.length} student(s); dispatched ${alerts.length} alert(s)`,
          status: 'SUCCESS',
        });

        return res.json({
          ok: true,
          evaluatedCount: inputs.length,
          dispatchedCount: alerts.length,
          alerts,
        });
      } catch (err) {
        return res.status(503).json({
          error: err instanceof Error ? err.message : 'Unable to evaluate early-warning alerts on server.',
          code: 'CLIENT_FIRESTORE_FALLBACK',
        });
      }
    }
  );

  return router;
}
