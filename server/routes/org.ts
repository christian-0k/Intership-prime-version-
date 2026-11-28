import { RequestHandler, Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { getApiRateLimiter } from '../middleware/rateLimit';
import { validateJsonBody } from '../middleware/validate';
import { writeAuditLog } from '../services/auditLogService';
import { getAdminDb } from '../services/firebaseAdmin';

export interface OrgRouterDeps {
  db?: ReturnType<typeof getAdminDb> | null;
  authMiddleware?: RequestHandler;
  auditWriter?: typeof writeAuditLog;
}

export function createOrgRouter(deps: OrgRouterDeps = {}): Router {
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

  router.post('/claim-invite', limiter, authGuard, validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const db = safeDb();
    const inviteId = typeof req.body.inviteId === 'string' ? req.body.inviteId.trim() : '';

    if (!inviteId || !/^[a-zA-Z0-9_-]{3,128}$/.test(inviteId)) {
      return res.status(400).json({ error: 'Valid inviteId is required.', code: 'INVALID_INVITE_ID' });
    }

    if (!db) {
      return res.status(503).json({
        error: 'Organization seat claim requires backend Firestore access.',
        code: 'ORG_CLAIM_UNAVAILABLE',
      });
    }

    try {
      const inviteRef = db.collection('org_invites').doc(inviteId);
      const inviteSnap = await inviteRef.get();
      if (!inviteSnap.exists) {
        return res.status(404).json({ error: 'Seat invitation not found.', code: 'INVITE_NOT_FOUND' });
      }

      const invite = inviteSnap.data() || {};
      const status = String(invite.status || 'pending');
      if (status !== 'pending') {
        return res.status(409).json({
          error: `Seat invitation is ${status} and cannot be claimed.`,
          code: 'INVITE_NOT_PENDING',
        });
      }

      const inviteEmail = String(invite.email || '').trim().toLowerCase();
      const actorEmail = (ctx.email || '').trim().toLowerCase();
      const isAdmin = ctx.role === 'admin' || ctx.role === 'system_admin';
      if (!isAdmin && (!actorEmail || actorEmail !== inviteEmail)) {
        return res.status(403).json({
          error: 'Forbidden: this seat invitation is issued for a different email address.',
          code: 'INVITE_EMAIL_MISMATCH',
        });
      }

      const nowIso = new Date().toISOString();
      if (invite.expiresAt && Date.parse(String(invite.expiresAt)) < Date.now()) {
        await inviteRef.set({ status: 'expired', updatedAt: nowIso }, { merge: true });
        return res.status(410).json({
          error: 'Seat invitation has expired. Ask your Organization Manager for a new invite.',
          code: 'INVITE_EXPIRED',
        });
      }

      const tenantId = String(invite.tenantId || '').trim();
      let tenantData: Record<string, unknown> | null = null;
      if (tenantId) {
        const tenantSnap = await db.collection('org_tenants').doc(tenantId).get();
        if (tenantSnap.exists) {
          tenantData = (tenantSnap.data() as Record<string, unknown>) || null;
          const allocated = Number(tenantData?.seatsAllocated ?? 0);
          const used = Number(tenantData?.seatsUsed ?? 0);
          if (allocated > 0 && used >= allocated) {
            return res.status(409).json({
              error: `Organization seat quota reached (${used}/${allocated}). Request additional seats first.`,
              code: 'SEAT_QUOTA_EXCEEDED',
            });
          }
        }
      }

      const orgName = String(invite.orgName || tenantData?.name || 'Enterprise Workforce');
      const enrolledTrack = ['networking', 'maintenance', 'dual'].includes(String(invite.enrolledTrack))
        ? String(invite.enrolledTrack)
        : undefined;
      const cohortId = typeof invite.cohortId === 'string' && invite.cohortId.trim() ? invite.cohortId.trim() : undefined;

      await inviteRef.set(
        {
          status: 'accepted',
          acceptedByUid: ctx.uid,
          acceptedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      if (tenantId && tenantData) {
        const prevUsed = Number(tenantData.seatsUsed ?? 0);
        await db
          .collection('org_tenants')
          .doc(tenantId)
          .set({ seatsUsed: prevUsed + 1 }, { merge: true });
      }

      const userPatch: Record<string, unknown> = {
        orgName,
        lastLoginAt: nowIso,
      };
      if (enrolledTrack) userPatch.enrolledTrack = enrolledTrack;
      if (cohortId) userPatch.cohortId = cohortId;
      await db.collection('users').doc(ctx.uid).set(userPatch, { merge: true });

      if (cohortId) {
        const cohortRef = db.collection('cohorts').doc(cohortId);
        const cohortSnap = await cohortRef.get();
        if (cohortSnap.exists) {
          const cohortData = cohortSnap.data() || {};
          const existingIds = Array.isArray(cohortData.studentIds)
            ? cohortData.studentIds.map((x: unknown) => String(x))
            : [];
          if (!existingIds.includes(ctx.uid) && existingIds.length < 100) {
            await cohortRef.set(
              {
                studentIds: [...existingIds, ctx.uid],
                updatedAt: nowIso,
              },
              { merge: true }
            );
          }
        }
      }

      const actionId = `act_claim_${inviteId}`.slice(0, 128);
      await db
        .collection('org_seat_actions')
        .doc(actionId)
        .set({
          id: actionId,
          orgName,
          memberId: ctx.uid,
          memberName: String(invite.memberName || ctx.email || ctx.uid),
          email: inviteEmail,
          action: 'invite',
          roleLabel: String(invite.roleLabel || 'Enrolled Apprentice'),
          enrolledTrack: enrolledTrack || 'dual',
          actorUid: String(invite.invitedByUid || ctx.uid),
          syncedAt: nowIso,
        });

      if (invite.invitedByUid) {
        const notifId = `notif_org_${inviteId}`.slice(0, 128);
        await db
          .collection('notifications')
          .doc(notifId)
          .set({
            id: notifId,
            recipientUid: String(invite.invitedByUid),
            recipientRole: 'org_manager',
            category: 'system',
            titleEn: `Seat Activated: ${ctx.email || ctx.uid}`,
            titleFr: `Licence Activée : ${ctx.email || ctx.uid}`,
            bodyEn: `${ctx.email || ctx.uid} joined ${orgName} under seat invitation ${inviteId}.`,
            bodyFr: `${ctx.email || ctx.uid} a rejoint ${orgName} via l’invitation ${inviteId}.`,
            targetPath: '/org/seats',
            read: false,
            createdBy: ctx.uid,
            createdAt: nowIso,
          });
      }

      await auditWriter(db, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role || 'student',
        action: 'ORG_SEAT_CLAIMED',
        target: `${orgName} (${inviteId})`,
        reason: `Claimed organization seat invite for ${inviteEmail}`,
        status: 'SUCCESS',
      });

      return res.json({
        ok: true,
        inviteId,
        orgName,
        enrolledTrack: enrolledTrack || null,
        cohortId: cohortId || null,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to claim organization seat invitation.',
      });
    }
  });

  return router;
}
