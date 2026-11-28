import crypto from 'crypto';
import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import { isValidSafeId, requireNonEmptyString, validateJsonBody } from '../middleware/validate';
import { getAdminAuth, getAdminDb } from '../services/firebaseAdmin';
import { writeAuditLog } from '../services/auditLogService';
import {
  BulkCsvStudentRow,
  executeBulkImportStudents,
  executeCreateUser,
  executeDeleteGuardianLink,
  executeLinkGuardian,
  executePermanentDeleteUser,
  executeRoleChange,
  executeUpdateGuardianLink,
  RbacAuthAdapter,
  RbacError,
  RbacStoreAdapter,
  RbacUserRecord,
} from '../services/rbacService';
import {
  buildPortableSubjectExport,
  computePayloadChecksum,
  emitSystemAlert,
  generateSignedCertificateRecord,
  RESTORABLE_COLLECTIONS,
  restoreCollectionsToFirestore,
  verifyBackupBundle,
} from '../services/governanceService';
import {
  getLandingCmsConfig,
  getPlatformSettings,
  listAiUsageLogs,
  purgeAiUsageLogs,
  resetPlatformSettings,
  saveLandingCmsConfig,
  savePlatformSettings,
} from '../services/platformPolicyService';
import { cacheRuntimeCertificate, CertRegistryEntry, deleteRuntimeCertificate } from './verify';
import { executeSeedStarterData } from '../services/starterSeedService';
import { AccountStatus, ALL_ROLES, ServerUserRole } from '../types';

function safeAdminDb() {
  try {
    return getAdminDb();
  } catch {
    return null;
  }
}

function isAdminIamUnavailableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('permission_denied') ||
    msg.includes('permission denied') ||
    msg.includes('insufficient') ||
    msg.includes('credential') ||
    msg.includes('service account') ||
    msg.includes('identitytoolkit') ||
    msg.includes('default credentials') ||
    msg.includes('7 permission_denied')
  );
}

function createFirestoreRbacStore(): RbacStoreAdapter {
  const db = getAdminDb();
  return {
    async getUser(uid: string): Promise<RbacUserRecord | null> {
      const snap = await db.collection('users').doc(uid).get();
      if (!snap.exists) return null;
      return snap.data() as RbacUserRecord;
    },
    async createUser(user: RbacUserRecord): Promise<void> {
      await db.collection('users').doc(user.id).set(user);
    },
    async updateUser(uid: string, data: Record<string, unknown>): Promise<void> {
      await db.collection('users').doc(uid).update(data);
    },
    async deleteUserDoc(uid: string): Promise<void> {
      await db.collection('users').doc(uid).delete();
    },
    async countActiveSystemAdmins(): Promise<number> {
      const snap = await db
        .collection('users')
        .where('role', '==', 'system_admin')
        .where('status', '==', 'active')
        .get();
      return snap.size;
    },
    async createGuardianLink(link): Promise<void> {
      await db.collection('guardian_links').doc(link.id).set(link);
    },
    async getGuardianLink(linkId: string) {
      const snap = await db.collection('guardian_links').doc(linkId).get();
      if (!snap.exists) return null;
      return snap.data() as {
        id: string;
        guardianId: string;
        studentId: string;
        relationship?: string;
        consentStatus: 'granted' | 'pending' | 'revoked';
      };
    },
    async updateGuardianLink(linkId: string, patch: Record<string, unknown>): Promise<void> {
      await db.collection('guardian_links').doc(linkId).update(patch);
    },
    async deleteGuardianLink(linkId: string): Promise<void> {
      await db.collection('guardian_links').doc(linkId).delete();
    },
    async appendAudit(entry) {
      return writeAuditLog(db, entry);
    },
    async emitAlert(alert) {
      return emitSystemAlert(db, alert);
    },
  };
}

function createFirebaseAuthAdapter(): RbacAuthAdapter {
  const auth = getAdminAuth();
  return {
    async setCustomUserClaims(uid: string, claims: Record<string, unknown>) {
      try {
        await auth.setCustomUserClaims(uid, claims);
      } catch (err) {
        if (!isAdminIamUnavailableError(err)) throw err;
      }
    },
    async revokeRefreshTokens(uid: string) {
      try {
        await auth.revokeRefreshTokens(uid);
      } catch (err) {
        if (!isAdminIamUnavailableError(err)) throw err;
      }
    },
    async deleteUser(uid: string) {
      try {
        await auth.deleteUser(uid);
      } catch (err) {
        if (!isAdminIamUnavailableError(err)) throw err;
      }
    },
  };
}

async function safeAppendAudit(
  actor: { uid: string; email: string | null; role: ServerUserRole | null },
  entry: Parameters<typeof writeAuditLog>[1]
) {
  const db = safeAdminDb();
  if (!db) return;
  try {
    await writeAuditLog(db, {
      ...entry,
      actorUid: entry.actorUid || actor.uid,
      actor: entry.actor || actor.email || actor.uid,
      actorRole: entry.actorRole || actor.role || 'system_admin',
    });
  } catch {
    // Fallback audit entry handled on verified root-admin client if Admin IAM is unavailable
  }
}

export function createAdminRouter(): Router {
  const router = Router();

  // =========================================================================
  // 1. MONITORING, HEALTH PROBE & AI TELEMETRY
  // =========================================================================
  router.get(
    '/monitoring/summary',
    requireAuth,
    requireRole('system_admin', 'admin', 'manager'),
    async (_req, res) => {
      const db = safeAdminDb();
      const settings = await getPlatformSettings(db);
      const aiLogs = await listAiUsageLogs(db);

      const counts: Record<string, number | null> = {
        users: null,
        openAlerts: null,
        orgTenants: null,
        certificates: null,
        pendingDataRequests: null,
        auditLogs: null,
      };
      let adminDbSynced = false;

      if (db) {
        try {
          const [u, a, t, c, d, aud] = await Promise.all([
            db.collection('users').get(),
            db.collection('system_alerts').where('status', '==', 'open').get(),
            db.collection('org_tenants').get(),
            db.collection('certificates').get(),
            db.collection('data_requests').where('status', 'in', ['pending', 'in_review']).get(),
            db.collection('system_audit_logs').limit(200).get(),
          ]);
          counts.users = u.size;
          counts.openAlerts = a.size;
          counts.orgTenants = t.size;
          counts.certificates = c.size;
          counts.pendingDataRequests = d.size;
          counts.auditLogs = aud.size;
          adminDbSynced = true;
        } catch {
          adminDbSynced = false;
        }
      }

      return res.json({
        status: 'ok',
        checkedAt: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        adminDbSynced,
        settings,
        aiTelemetry: {
          totalTracked: aiLogs.logs.length,
          guardrailRefusals: aiLogs.logs.filter((l) => l.status === 'guardrail_refusal').length,
          rateLimited: aiLogs.logs.filter((l) => l.status === 'rate_limited').length,
          disabledBlocks: aiLogs.logs.filter((l) => l.status === 'disabled_by_policy').length,
        },
        counts,
      });
    }
  );

  router.get('/ai-usage', requireAuth, requireRole('system_admin', 'admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    const result = await listAiUsageLogs(db);
    return res.json(result);
  });

  router.post('/ai-usage/purge', requireAuth, requireRole('system_admin'), async (req, res) => {
    const ctx = req.authContext!;
    const db = safeAdminDb();
    const olderThanDays =
      typeof req.body?.olderThanDays === 'number' ? req.body.olderThanDays : 0;
    const result = await purgeAiUsageLogs(olderThanDays, db);
    await safeAppendAudit(ctx, {
      actorUid: ctx.uid,
      actor: ctx.email || ctx.uid,
      actorRole: ctx.role!,
      action: 'AI_LOGS_PURGED',
      target: `olderThanDays:${olderThanDays}`,
      reason: `Purged ${result.purgedCount} AI telemetry records per retention policy`,
      status: 'WARN',
    });
    return res.json({ success: true, ...result });
  });

  // =========================================================================
  // 2. SECURITY ALERTS CRUD (FR-13.10)
  // =========================================================================
  router.get('/alerts', requireAuth, requireRole('system_admin', 'admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ alerts: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const snap = await db.collection('system_alerts').orderBy('createdAt', 'desc').limit(100).get();
      return res.json({ alerts: snap.docs.map((d) => d.data()), adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ alerts: [], adminDbSynced: false, fallbackAllowed: true });
      }
      const message = err instanceof Error ? err.message : 'Failed to load alerts';
      return res.status(500).json({ error: message });
    }
  });

  router.post('/alerts', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const title = requireNonEmptyString(req.body.title, 160);
    const detail = requireNonEmptyString(req.body.detail, 500) || '';
    const category = requireNonEmptyString(req.body.category, 64) || 'security_manual';
    const severity =
      req.body.severity === 'critical' ||
      req.body.severity === 'high' ||
      req.body.severity === 'medium' ||
      req.body.severity === 'low'
        ? req.body.severity
        : 'medium';

    if (!title) {
      return res.status(400).json({ error: 'Alert title is required' });
    }

    const db = safeAdminDb();
    const alert = await emitSystemAlert(db, {
      severity,
      category,
      title,
      detail,
      actor: ctx.email || ctx.uid,
      target: requireNonEmptyString(req.body.target, 128) || 'platform',
    });
    return res.status(201).json({ success: true, alert, fallbackAllowed: true });
  });

  router.patch('/alerts/:id', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const alertId = req.params.id;
    if (!isValidSafeId(alertId)) {
      return res.status(400).json({ error: 'Invalid alert ID' });
    }
    const status =
      req.body.status === 'open' || req.body.status === 'acknowledged' || req.body.status === 'resolved'
        ? req.body.status
        : 'acknowledged';

    const db = safeAdminDb();
    if (!db) {
      return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('system_alerts').doc(alertId).update({
        status,
        acknowledgedBy: ctx.email || ctx.uid,
      });
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'ALERT_STATUS_UPDATED',
        target: alertId,
        reason: `Alert marked ${status}`,
        status: 'SUCCESS',
      });
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      const message = err instanceof Error ? err.message : 'Failed to update alert';
      return res.status(500).json({ error: message });
    }
  });

  router.delete('/alerts/:id', requireAuth, requireRole('system_admin'), async (req, res) => {
    const alertId = req.params.id;
    if (!isValidSafeId(alertId)) {
      return res.status(400).json({ error: 'Invalid alert ID' });
    }
    const db = safeAdminDb();
    if (!db) {
      return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('system_alerts').doc(alertId).delete();
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete alert' });
    }
  });

  // =========================================================================
  // 3. BACKUPS, VERIFY DRY-RUN & SELECTIVE RESTORE (PRD §7.3)
  // =========================================================================
  router.get('/backups', requireAuth, requireRole('system_admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ snapshots: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const snap = await db.collection('backup_snapshots').orderBy('createdAt', 'desc').limit(50).get();
      return res.json({ snapshots: snap.docs.map((d) => d.data()), adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ snapshots: [], adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to load backup snapshots' });
    }
  });

  router.get('/backups/export', requireAuth, requireRole('system_admin'), async (req, res) => {
    const ctx = req.authContext!;
    const db = safeAdminDb();
    const collections: Record<string, Array<Record<string, unknown> & { id?: string }>> = {};
    let totalRecords = 0;

    if (!db) {
      return res.json({ adminDbSynced: false, fallbackAllowed: true });
    }

    try {
      for (const colName of RESTORABLE_COLLECTIONS) {
        const snap = await db.collection(colName).limit(500).get();
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
        collections[colName] = rows;
        totalRecords += rows.length;
      }
      const auditSnap = await db.collection('system_audit_logs').limit(500).get();
      const auditRows = auditSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
      collections.system_audit_logs = auditRows;
      totalRecords += auditRows.length;

      const checksum = computePayloadChecksum(collections);
      const snapshotId = `bak-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
      const createdAt = new Date().toISOString();

      const snapshotMeta = {
        id: snapshotId,
        createdAt,
        createdBy: ctx.email || ctx.uid,
        checksum,
        collectionsIncluded: Object.keys(collections),
        totalRecords,
        status: 'created' as const,
      };
      await db.collection('backup_snapshots').doc(snapshotId).set(snapshotMeta);
      await savePlatformSettings({ lastBackupAt: createdAt }, ctx.email || ctx.uid, db);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'BACKUP_EXPORTED',
        target: snapshotId,
        reason: `Exported encrypted-checksum JSON backup (${totalRecords} records)`,
        status: 'SUCCESS',
      });

      return res.json({
        adminDbSynced: true,
        snapshot: snapshotMeta,
        bundle: {
          schemaVersion: '1.0',
          exportedAt: createdAt,
          exportedBy: ctx.email || ctx.uid,
          checksum,
          collections,
        },
      });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Backup export failed' });
    }
  });

  router.post('/backups/verify', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const db = safeAdminDb();
    const report = verifyBackupBundle(req.body);
    if (report.valid) {
      await savePlatformSettings({ lastRestoreVerifiedAt: report.verifiedAt }, ctx.email || ctx.uid, db);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'BACKUP_RESTORE_VERIFIED',
        target: report.computedChecksum.slice(0, 24),
        reason: `Dry-run integrity verified (${report.totalRecords} records)`,
        status: 'SUCCESS',
      });
    }
    return res.json({ report, fallbackAllowed: true });
  });

  router.post('/backups/restore', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const verification = verifyBackupBundle(req.body);
    if (!verification.valid) {
      return res.status(400).json({ error: 'Backup verification failed', report: verification });
    }

    const selectedCollections = Array.isArray(req.body.selectedCollections)
      ? req.body.selectedCollections.map(String)
      : [...RESTORABLE_COLLECTIONS];

    const db = safeAdminDb();
    if (!db) {
      return res.json({
        success: true,
        adminDbSynced: false,
        fallbackAllowed: true,
        verification,
        selectedCollections,
      });
    }

    try {
      const result = await restoreCollectionsToFirestore(
        db,
        req.body.collections,
        selectedCollections,
        { uid: ctx.uid, email: ctx.email || ctx.uid }
      );
      return res.json({ success: true, adminDbSynced: true, verification, ...result });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({
          success: true,
          adminDbSynced: false,
          fallbackAllowed: true,
          verification,
          selectedCollections,
        });
      }
      return res.status(500).json({ error: 'Backup restore failed' });
    }
  });

  router.delete('/backups/:id', requireAuth, requireRole('system_admin'), async (req, res) => {
    const snapId = req.params.id;
    if (!isValidSafeId(snapId)) {
      return res.status(400).json({ error: 'Invalid snapshot ID' });
    }
    const db = safeAdminDb();
    if (!db) {
      return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('backup_snapshots').doc(snapId).delete();
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete snapshot metadata' });
    }
  });

  // =========================================================================
  // 4. USERS, TEMP ROLE GRANTS, CSV IMPORT, TYPED-UID DELETE & GUARDIAN LINKS
  // =========================================================================
  router.get('/users', requireAuth, requireRole('admin', 'system_admin', 'manager'), async (req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ users: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;
      const snap = statusFilter
        ? await db.collection('users').where('status', '==', statusFilter).limit(300).get()
        : await db.collection('users').limit(300).get();
      return res.json({ users: snap.docs.map((doc) => doc.data()), adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ users: [], adminDbSynced: false, fallbackAllowed: true });
      }
      const message = err instanceof Error ? err.message : 'Failed to list users';
      return res.status(500).json({ error: message });
    }
  });

  router.post(
    '/users',
    requireAuth,
    requireRole('admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const email = requireNonEmptyString(req.body.email, 160);
      const displayName = requireNonEmptyString(req.body.displayName, 120);
      const role = req.body.role as ServerUserRole;

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Valid email is required' });
      }
      if (!displayName) {
        return res.status(400).json({ error: 'Display name is required' });
      }
      if (!ALL_ROLES.includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
      }

      try {
        const created = await executeCreateUser(createFirebaseAuthAdapter(), createFirestoreRbacStore(), {
          actorUid: ctx.uid,
          actorEmail: ctx.email || ctx.uid,
          actorRole: ctx.role!,
          email,
          displayName,
          role,
          status:
            req.body.status === 'pending' || req.body.status === 'suspended' ? req.body.status : 'active',
          enrolledTrack:
            req.body.enrolledTrack === 'maintenance' ||
            req.body.enrolledTrack === 'networking' ||
            req.body.enrolledTrack === 'dual' ||
            req.body.enrolledTrack === 'none'
              ? req.body.enrolledTrack
              : 'dual',
          preferredLanguage: req.body.preferredLanguage === 'fr' ? 'fr' : 'en',
          orgName: requireNonEmptyString(req.body.orgName, 160) || undefined,
          reason: requireNonEmptyString(req.body.reason, 300) || undefined,
        });
        return res.status(201).json({ success: true, user: created, adminDbSynced: true });
      } catch (err) {
        if (err instanceof RbacError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        if (isAdminIamUnavailableError(err) && ctx.role === 'system_admin') {
          return res.status(201).json({ success: true, adminDbSynced: false, fallbackAllowed: true });
        }
        return res.status(500).json({ error: 'Failed to create user' });
      }
    }
  );

  router.patch(
    '/users/:id',
    requireAuth,
    requireRole('system_admin', 'admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const targetUid = req.params.id;
      if (!isValidSafeId(targetUid)) {
        return res.status(400).json({ error: 'Invalid target user ID' });
      }
      const patch: Record<string, unknown> = {};
      if (typeof req.body.displayName === 'string' && req.body.displayName.trim()) {
        patch.displayName = req.body.displayName.trim().slice(0, 120);
      }
      if (
        req.body.enrolledTrack === 'maintenance' ||
        req.body.enrolledTrack === 'networking' ||
        req.body.enrolledTrack === 'dual' ||
        req.body.enrolledTrack === 'none'
      ) {
        patch.enrolledTrack = req.body.enrolledTrack;
      }
      if (req.body.preferredLanguage === 'en' || req.body.preferredLanguage === 'fr') {
        patch.preferredLanguage = req.body.preferredLanguage;
      }
      if (typeof req.body.orgName === 'string') {
        patch.orgName = req.body.orgName.trim().slice(0, 160);
      }
      if (req.body.resetGuardianRecovery === true) {
        patch.guardianRecoveryRequestedAt = null;
      }
      if (typeof req.body.twoFactorVerified === 'boolean') {
        patch.twoFactorVerified = req.body.twoFactorVerified;
      }

      const db = safeAdminDb();
      if (!db) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      try {
        await db.collection('users').doc(targetUid).update(patch);
        await safeAppendAudit(ctx, {
          actorUid: ctx.uid,
          actor: ctx.email || ctx.uid,
          actorRole: ctx.role!,
          action: req.body.resetGuardianRecovery ? 'GUARDIAN_RECOVERY_RESET' : 'USER_PROFILE_UPDATED',
          target: targetUid,
          reason: requireNonEmptyString(req.body.reason, 300) || 'Profile attributes updated by System Admin',
          status: 'SUCCESS',
        });
        return res.json({ success: true, patch, adminDbSynced: true });
      } catch (err) {
        if (isAdminIamUnavailableError(err) && ctx.role === 'system_admin') {
          return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
        }
        return res.status(500).json({ error: 'Failed to update user profile' });
      }
    }
  );

  router.post(
    '/users/import-csv',
    requireAuth,
    requireRole('admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const rows = Array.isArray(req.body.rows) ? (req.body.rows as BulkCsvStudentRow[]) : [];
      try {
        const result = await executeBulkImportStudents(
          createFirebaseAuthAdapter(),
          createFirestoreRbacStore(),
          {
            actorUid: ctx.uid,
            actorEmail: ctx.email || ctx.uid,
            actorRole: ctx.role!,
            rows,
          }
        );
        return res.json({ success: true, ...result, adminDbSynced: true });
      } catch (err) {
        if (err instanceof RbacError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        if (isAdminIamUnavailableError(err) && ctx.role === 'system_admin') {
          return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
        }
        return res.status(500).json({ error: 'Bulk CSV import failed' });
      }
    }
  );

  router.post(
    '/change-role',
    requireAuth,
    requireRole('admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const { targetUid, newRole, newStatus, reason, roleExpiresAt, fallbackRole } = req.body as {
        targetUid?: unknown;
        newRole?: unknown;
        newStatus?: unknown;
        reason?: unknown;
        roleExpiresAt?: unknown;
        fallbackRole?: unknown;
      };

      if (!isValidSafeId(targetUid)) {
        return res.status(400).json({ error: 'Invalid targetUid format', code: 'INVALID_TARGET_UID' });
      }

      const validReason = requireNonEmptyString(reason, 500);
      if (!validReason || validReason.length < 3) {
        return res.status(400).json({ error: 'Reason (min 3 characters) is required', code: 'REASON_REQUIRED' });
      }

      const parsedStatus: AccountStatus | undefined =
        newStatus === 'active' || newStatus === 'pending' || newStatus === 'suspended'
          ? newStatus
          : undefined;

      try {
        const result = await executeRoleChange(createFirebaseAuthAdapter(), createFirestoreRbacStore(), {
          actorUid: ctx.uid,
          actorEmail: ctx.email || ctx.uid,
          actorRole: ctx.role!,
          targetUid,
          newRole: newRole === null ? null : (newRole as ServerUserRole),
          newStatus: parsedStatus,
          reason: validReason,
          roleExpiresAt: typeof roleExpiresAt === 'string' && roleExpiresAt.trim() ? roleExpiresAt.trim() : null,
          fallbackRole:
            typeof fallbackRole === 'string' && ALL_ROLES.includes(fallbackRole as ServerUserRole)
              ? (fallbackRole as ServerUserRole)
              : null,
        });

        return res.json({ success: true, ...result, adminDbSynced: true });
      } catch (err) {
        if (err instanceof RbacError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        if (isAdminIamUnavailableError(err) && ctx.role === 'system_admin') {
          return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
        }
        const message = err instanceof Error ? err.message : 'Role update failed';
        return res.status(500).json({ error: message });
      }
    }
  );

  router.delete(
    '/users/:id',
    requireAuth,
    requireRole('system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const targetUid = req.params.id;
      if (!isValidSafeId(targetUid)) {
        return res.status(400).json({ error: 'Invalid user UID' });
      }
      const confirmUid = String(req.body.confirmUid || '');
      const reason = String(req.body.reason || '');

      try {
        const result = await executePermanentDeleteUser(
          createFirebaseAuthAdapter(),
          createFirestoreRbacStore(),
          {
            actorUid: ctx.uid,
            actorEmail: ctx.email || ctx.uid,
            actorRole: ctx.role!,
            targetUid,
            confirmUid,
            reason,
          }
        );
        return res.json({ success: true, ...result, adminDbSynced: true });
      } catch (err) {
        if (err instanceof RbacError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        if (isAdminIamUnavailableError(err)) {
          return res.json({ success: true, deletedUid: targetUid, adminDbSynced: false, fallbackAllowed: true });
        }
        return res.status(500).json({ error: 'Permanent deletion failed' });
      }
    }
  );

  router.get('/guardian-links', requireAuth, requireRole('admin', 'system_admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ links: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const snap = await db.collection('guardian_links').orderBy('createdAt', 'desc').limit(200).get();
      return res.json({ links: snap.docs.map((d) => d.data()), adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ links: [], adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to list guardian links' });
    }
  });

  router.post(
    '/link-guardian',
    requireAuth,
    requireRole('admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const { guardianUid, studentUid, relationship } = req.body as {
        guardianUid?: unknown;
        studentUid?: unknown;
        relationship?: unknown;
      };

      if (!isValidSafeId(guardianUid) || !isValidSafeId(studentUid)) {
        return res.status(400).json({ error: 'Invalid guardianUid or studentUid' });
      }

      try {
        const result = await executeLinkGuardian(createFirebaseAuthAdapter(), createFirestoreRbacStore(), {
          actorUid: ctx.uid,
          actorEmail: ctx.email || ctx.uid,
          actorRole: ctx.role!,
          guardianUid,
          studentUid,
          relationship: requireNonEmptyString(relationship, 64) || 'Parent / Sponsor',
        });

        return res.json({ success: true, ...result, adminDbSynced: true });
      } catch (err) {
        if (err instanceof RbacError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        if (isAdminIamUnavailableError(err) && ctx.role === 'system_admin') {
          return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
        }
        const message = err instanceof Error ? err.message : 'Guardian link failed';
        return res.status(500).json({ error: message });
      }
    }
  );

  router.patch(
    '/guardian-links/:id',
    requireAuth,
    requireRole('admin', 'system_admin'),
    validateJsonBody,
    async (req, res) => {
      const ctx = req.authContext!;
      const linkId = req.params.id;
      if (!isValidSafeId(linkId)) {
        return res.status(400).json({ error: 'Invalid linkId' });
      }
      try {
        await executeUpdateGuardianLink(createFirebaseAuthAdapter(), createFirestoreRbacStore(), {
          actorUid: ctx.uid,
          actorEmail: ctx.email || ctx.uid,
          actorRole: ctx.role!,
          linkId,
          consentStatus:
            req.body.consentStatus === 'granted' ||
            req.body.consentStatus === 'pending' ||
            req.body.consentStatus === 'revoked'
              ? req.body.consentStatus
              : undefined,
          relationship: requireNonEmptyString(req.body.relationship, 64) || undefined,
        });
        return res.json({ success: true, adminDbSynced: true });
      } catch (err) {
        if (err instanceof RbacError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        if (isAdminIamUnavailableError(err) && ctx.role === 'system_admin') {
          return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
        }
        return res.status(500).json({ error: 'Failed to update guardian link' });
      }
    }
  );

  router.delete(
    '/guardian-links/:id',
    requireAuth,
    requireRole('admin', 'system_admin'),
    async (req, res) => {
      const ctx = req.authContext!;
      const linkId = req.params.id;
      if (!isValidSafeId(linkId)) {
        return res.status(400).json({ error: 'Invalid linkId' });
      }
      try {
        await executeDeleteGuardianLink(createFirebaseAuthAdapter(), createFirestoreRbacStore(), {
          actorUid: ctx.uid,
          actorEmail: ctx.email || ctx.uid,
          actorRole: ctx.role!,
          linkId,
        });
        return res.json({ success: true, adminDbSynced: true });
      } catch (err) {
        if (err instanceof RbacError) {
          return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        if (isAdminIamUnavailableError(err) && ctx.role === 'system_admin') {
          return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
        }
        return res.status(500).json({ error: 'Failed to delete guardian link' });
      }
    }
  );

  // =========================================================================
  // 5. TRAINING CENTRES & ORG TENANTS CRUD
  // =========================================================================
  router.get('/tenants', requireAuth, requireRole('system_admin', 'admin', 'manager', 'org_manager'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ tenants: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const snap = await db.collection('org_tenants').limit(200).get();
      return res.json({ tenants: snap.docs.map((d) => d.data()), adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ tenants: [], adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to list tenants' });
    }
  });

  router.post('/tenants', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const name = requireNonEmptyString(req.body.name, 160);
    if (!name) return res.status(400).json({ error: 'Centre / Tenant name required' });

    const id = `org-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const slug =
      requireNonEmptyString(req.body.slug, 128)?.toLowerCase().replace(/[^a-z0-9-]/g, '-') ||
      name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 64);

    const record = {
      id,
      name,
      slug,
      branchType:
        req.body.branchType === 'regional_branch' || req.body.branchType === 'enterprise_partner'
          ? req.body.branchType
          : 'campus_centre',
      tier:
        req.body.tier === 'bootcamp' || req.body.tier === 'university' || req.body.tier === 'enterprise'
          ? req.body.tier
          : 'bootcamp',
      seatsAllocated: Math.max(0, Number(req.body.seatsAllocated) || 50),
      region: requireNonEmptyString(req.body.region, 80) || 'West & Central Africa',
      aiEnabled: req.body.aiEnabled !== false,
      status: req.body.status === 'suspended' ? 'suspended' : 'active',
      leadContact: requireNonEmptyString(req.body.leadContact, 160) || '',
      createdAt: new Date().toISOString(),
    };

    const db = safeAdminDb();
    if (!db) {
      return res.status(201).json({ success: true, tenant: record, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('org_tenants').doc(id).set(record);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'TENANT_CREATED',
        target: id,
        reason: `Created training centre ${name}`,
        status: 'SUCCESS',
      });
      return res.status(201).json({ success: true, tenant: record, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, tenant: record, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to create tenant' });
    }
  });

  router.patch('/tenants/:id', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const tenantId = req.params.id;
    if (!isValidSafeId(tenantId)) return res.status(400).json({ error: 'Invalid tenant ID' });

    const patch: Record<string, unknown> = {};
    if (typeof req.body.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim().slice(0, 160);
    if (typeof req.body.seatsAllocated === 'number') patch.seatsAllocated = Math.max(0, req.body.seatsAllocated);
    if (req.body.status === 'active' || req.body.status === 'suspended') patch.status = req.body.status;
    if (typeof req.body.aiEnabled === 'boolean') patch.aiEnabled = req.body.aiEnabled;
    if (typeof req.body.region === 'string') patch.region = req.body.region.trim().slice(0, 80);
    if (typeof req.body.leadContact === 'string') patch.leadContact = req.body.leadContact.trim().slice(0, 160);

    const db = safeAdminDb();
    if (!db) {
      return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('org_tenants').doc(tenantId).update(patch);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'TENANT_UPDATED',
        target: tenantId,
        reason: 'Updated training centre policy/allocation',
        status: 'SUCCESS',
      });
      return res.json({ success: true, patch, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update tenant' });
    }
  });

  router.delete('/tenants/:id', requireAuth, requireRole('system_admin'), async (req, res) => {
    const ctx = req.authContext!;
    const tenantId = req.params.id;
    if (!isValidSafeId(tenantId)) return res.status(400).json({ error: 'Invalid tenant ID' });

    const db = safeAdminDb();
    if (!db) {
      return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('org_tenants').doc(tenantId).delete();
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'TENANT_DELETED',
        target: tenantId,
        reason: 'Deleted training centre record',
        status: 'WARN',
      });
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete tenant' });
    }
  });

  // =========================================================================
  // 6. DIGITAL CERTIFICATES CRUD (ISSUE / REVOKE / REINSTATE / DELETE)
  // =========================================================================
  router.get('/certificates', requireAuth, requireRole('system_admin', 'admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ certificates: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const snap = await db.collection('certificates').limit(200).get();
      const certificates = snap.docs.map((d) => d.data() as CertRegistryEntry);
      certificates.forEach(cacheRuntimeCertificate);
      return res.json({ certificates, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ certificates: [], adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to load certificates' });
    }
  });

  router.post('/certificates', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const studentId = requireNonEmptyString(req.body.studentId, 128);
    const studentName = requireNonEmptyString(req.body.studentName, 120);
    const trackTitle = requireNonEmptyString(req.body.trackTitle, 200);
    if (!studentId || !isValidSafeId(studentId) || !studentName || !trackTitle) {
      return res.status(400).json({ error: 'Valid studentId, studentName, and trackTitle required' });
    }

    const cert = generateSignedCertificateRecord({
      studentId,
      studentName,
      trackTitle,
      passScore: requireNonEmptyString(req.body.passScore, 64) || undefined,
    });
    cacheRuntimeCertificate(cert);

    const db = safeAdminDb();
    if (!db) {
      return res.status(201).json({ success: true, certificate: cert, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('certificates').doc(cert.id).set(cert);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'CERTIFICATE_ISSUED',
        target: cert.id,
        reason: `Issued HMAC-signed certificate to ${studentName} (${trackTitle})`,
        status: 'SUCCESS',
      });
      return res.status(201).json({ success: true, certificate: cert, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, certificate: cert, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to issue certificate' });
    }
  });

  router.patch('/certificates/:id', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const certId = req.params.id;
    if (!isValidSafeId(certId)) return res.status(400).json({ error: 'Invalid certificate ID' });

    const nextStatus = req.body.status === 'REVOKED' ? 'REVOKED' : 'AUTHENTIC';
    const revocationReason = requireNonEmptyString(req.body.revocationReason, 300) || '';
    if (nextStatus === 'REVOKED' && revocationReason.length < 3) {
      return res.status(400).json({ error: 'Revocation reason (min 3 chars) is required' });
    }

    const db = safeAdminDb();
    if (!db) {
      return res.json({ success: true, status: nextStatus, revocationReason, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const ref = db.collection('certificates').doc(certId);
      const snap = await ref.get();
      if (!snap.exists) {
        return res.status(404).json({ error: 'Certificate not found' });
      }
      const updated: CertRegistryEntry = {
        ...(snap.data() as CertRegistryEntry),
        status: nextStatus as 'AUTHENTIC' | 'REVOKED',
        revocationReason: nextStatus === 'REVOKED' ? revocationReason : '',
      };
      await ref.set(updated);
      cacheRuntimeCertificate(updated);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: nextStatus === 'REVOKED' ? 'CERTIFICATE_REVOKED' : 'CERTIFICATE_REINSTATED',
        target: certId,
        reason: revocationReason || 'Certificate reinstated',
        status: nextStatus === 'REVOKED' ? 'WARN' : 'SUCCESS',
      });
      return res.json({ success: true, certificate: updated, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, status: nextStatus, revocationReason, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update certificate' });
    }
  });

  router.delete('/certificates/:id', requireAuth, requireRole('system_admin'), async (req, res) => {
    const ctx = req.authContext!;
    const certId = req.params.id;
    if (!isValidSafeId(certId)) return res.status(400).json({ error: 'Invalid certificate ID' });
    deleteRuntimeCertificate(certId);

    const db = safeAdminDb();
    if (!db) {
      return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      await db.collection('certificates').doc(certId).delete();
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'CERTIFICATE_DELETED',
        target: certId,
        reason: 'Deleted certificate registry entry',
        status: 'WARN',
      });
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete certificate' });
    }
  });

  // =========================================================================
  // 7. ACADEMIC & SMS RECORDS + LAB OPS FULL CRUD
  // =========================================================================
  router.get('/academic-records', requireAuth, requireRole('system_admin', 'admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ grades: [], submissions: [], attendance: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const [g, s, a] = await Promise.all([
        db.collection('grades').limit(200).get(),
        db.collection('lab_submissions').limit(200).get(),
        db.collection('cohort_attendance').limit(200).get(),
      ]);
      return res.json({
        grades: g.docs.map((d) => d.data()),
        submissions: s.docs.map((d) => d.data()),
        attendance: a.docs.map((d) => d.data()),
        adminDbSynced: true,
      });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ grades: [], submissions: [], attendance: [], adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to load academic records' });
    }
  });

  router.post('/grades', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const studentId = requireNonEmptyString(req.body.studentId, 128);
    const courseId = requireNonEmptyString(req.body.courseId, 128);
    const reason = requireNonEmptyString(req.body.overrideReason, 300);
    const score = Number(req.body.score);
    if (!studentId || !isValidSafeId(studentId) || !courseId || !reason || Number.isNaN(score) || score < 0 || score > 100) {
      return res.status(400).json({ error: 'Valid studentId, courseId, score (0-100), and audit reason required' });
    }

    const record = {
      id: `grd-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      studentId,
      studentName: requireNonEmptyString(req.body.studentName, 120) || 'Student',
      courseId,
      score,
      letterGrade: score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F',
      overrideReason: reason,
      publishedAt: new Date().toISOString(),
      publishedBy: ctx.email || ctx.uid,
    };

    const db = safeAdminDb();
    if (!db) return res.status(201).json({ success: true, grade: record, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('grades').doc(record.id).set(record);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'OFFICIAL_GRADE_CREATED',
        target: `${studentId}:${courseId}`,
        reason,
        status: 'SUCCESS',
      });
      return res.status(201).json({ success: true, grade: record, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, grade: record, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to create grade' });
    }
  });

  router.patch('/grades/:id', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const gradeId = req.params.id;
    const reason = requireNonEmptyString(req.body.overrideReason, 300);
    if (!isValidSafeId(gradeId) || !reason) {
      return res.status(400).json({ error: 'Valid grade ID and audit override reason required' });
    }
    const patch: Record<string, unknown> = {
      overrideReason: reason,
      publishedAt: new Date().toISOString(),
      publishedBy: ctx.email || ctx.uid,
    };
    if (typeof req.body.score === 'number' && req.body.score >= 0 && req.body.score <= 100) {
      patch.score = req.body.score;
      patch.letterGrade =
        req.body.score >= 90 ? 'A' : req.body.score >= 80 ? 'B' : req.body.score >= 70 ? 'C' : req.body.score >= 60 ? 'D' : 'F';
    }

    const db = safeAdminDb();
    if (!db) return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('grades').doc(gradeId).update(patch);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'OFFICIAL_GRADE_OVERRIDDEN',
        target: gradeId,
        reason,
        status: 'WARN',
      });
      return res.json({ success: true, patch, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update grade' });
    }
  });

  router.delete('/grades/:id', requireAuth, requireRole('system_admin'), async (req, res) => {
    const ctx = req.authContext!;
    const gradeId = req.params.id;
    if (!isValidSafeId(gradeId)) return res.status(400).json({ error: 'Invalid grade ID' });
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('grades').doc(gradeId).delete();
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'OFFICIAL_GRADE_DELETED',
        target: gradeId,
        reason: 'Removed official grade entry',
        status: 'WARN',
      });
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete grade' });
    }
  });

  router.post('/lab-submissions', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const studentId = requireNonEmptyString(req.body.studentId, 128);
    const labId = requireNonEmptyString(req.body.labId, 128);
    if (!studentId || !isValidSafeId(studentId) || !labId || !isValidSafeId(labId)) {
      return res.status(400).json({ error: 'Valid studentId and labId required' });
    }
    const record = {
      id: `sub-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      studentId,
      studentName: requireNonEmptyString(req.body.studentName, 120) || 'Student',
      labId,
      labTitle: requireNonEmptyString(req.body.labTitle, 200) || labId,
      score: Math.max(0, Math.min(100, Number(req.body.score) || 0)),
      maxScore: Math.max(1, Number(req.body.maxScore) || 100),
      status: req.body.status === 'graded' || req.body.status === 'flagged' || req.body.status === 'submitted' ? req.body.status : 'graded',
      completedAt: new Date().toISOString(),
    };
    const db = safeAdminDb();
    if (!db) return res.status(201).json({ success: true, submission: record, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('lab_submissions').doc(record.id).set(record);
      return res.status(201).json({ success: true, submission: record, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, submission: record, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to create lab submission' });
    }
  });

  router.patch('/lab-submissions/:id', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const subId = req.params.id;
    if (!isValidSafeId(subId)) return res.status(400).json({ error: 'Invalid submission ID' });
    const patch: Record<string, unknown> = {};
    if (typeof req.body.score === 'number') patch.score = Math.max(0, Math.min(100, req.body.score));
    if (
      req.body.status === 'in_progress' ||
      req.body.status === 'submitted' ||
      req.body.status === 'graded' ||
      req.body.status === 'flagged'
    ) {
      patch.status = req.body.status;
    }
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('lab_submissions').doc(subId).update(patch);
      return res.json({ success: true, patch, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update submission' });
    }
  });

  router.delete('/lab-submissions/:id', requireAuth, requireRole('system_admin'), async (req, res) => {
    const subId = req.params.id;
    if (!isValidSafeId(subId)) return res.status(400).json({ error: 'Invalid submission ID' });
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('lab_submissions').doc(subId).delete();
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete submission' });
    }
  });

  router.post('/attendance', requireAuth, requireRole('system_admin', 'admin'), validateJsonBody, async (req, res) => {
    const studentId = requireNonEmptyString(req.body.studentId, 128);
    const date = requireNonEmptyString(req.body.date, 32);
    if (!studentId || !isValidSafeId(studentId) || !date) {
      return res.status(400).json({ error: 'Valid studentId and date required' });
    }
    const record = {
      id: `att-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      studentId,
      studentName: requireNonEmptyString(req.body.studentName, 120) || 'Student',
      cohortId: requireNonEmptyString(req.body.cohortId, 64) || 'cohort-default',
      date,
      status:
        req.body.status === 'late' || req.body.status === 'excused' || req.body.status === 'absent'
          ? req.body.status
          : 'present',
      checkInMethod: requireNonEmptyString(req.body.checkInMethod, 64) || 'Admin Console',
    };
    const db = safeAdminDb();
    if (!db) return res.status(201).json({ success: true, attendance: record, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('cohort_attendance').doc(record.id).set(record);
      return res.status(201).json({ success: true, attendance: record, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, attendance: record, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to record attendance' });
    }
  });

  router.patch('/attendance/:id', requireAuth, requireRole('system_admin', 'admin'), validateJsonBody, async (req, res) => {
    const attId = req.params.id;
    if (!isValidSafeId(attId)) return res.status(400).json({ error: 'Invalid attendance ID' });
    const patch: Record<string, unknown> = {};
    if (
      req.body.status === 'present' ||
      req.body.status === 'late' ||
      req.body.status === 'excused' ||
      req.body.status === 'absent'
    ) {
      patch.status = req.body.status;
    }
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('cohort_attendance').doc(attId).update(patch);
      return res.json({ success: true, patch, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update attendance' });
    }
  });

  router.delete('/attendance/:id', requireAuth, requireRole('system_admin', 'admin'), async (req, res) => {
    const attId = req.params.id;
    if (!isValidSafeId(attId)) return res.status(400).json({ error: 'Invalid attendance ID' });
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('cohort_attendance').doc(attId).delete();
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete attendance record' });
    }
  });

  router.get('/lab-ops', requireAuth, requireRole('system_admin', 'admin', 'lab_tech', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) return res.json({ assets: [], logs: [], adminDbSynced: false, fallbackAllowed: true });
    try {
      const [assetsSnap, logsSnap] = await Promise.all([
        db.collection('equipment_assets').limit(200).get(),
        db.collection('maintenance_logs').limit(200).get(),
      ]);
      return res.json({
        assets: assetsSnap.docs.map((d) => d.data()),
        logs: logsSnap.docs.map((d) => d.data()),
        adminDbSynced: true,
      });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ assets: [], logs: [], adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to load lab operations data' });
    }
  });

  router.post('/equipment-assets', requireAuth, requireRole('system_admin', 'admin', 'lab_tech'), validateJsonBody, async (req, res) => {
    const assetTag = requireNonEmptyString(req.body.assetTag, 64);
    const name = requireNonEmptyString(req.body.name, 160);
    const category = ['Router', 'Switch', 'Server', 'Workstation', 'Test Equipment', 'Cabling'].includes(String(req.body.category))
      ? String(req.body.category)
      : 'Router';
    const status = ['online', 'faulty', 'maintenance', 'standby'].includes(String(req.body.status))
      ? String(req.body.status)
      : 'online';
    if (!assetTag || !name) {
      return res.status(400).json({ error: 'Valid assetTag and name required' });
    }
    const record = {
      id: `ast-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      assetTag,
      name,
      category,
      location: requireNonEmptyString(req.body.location, 120) || 'Lab Bay A',
      serialNumber: requireNonEmptyString(req.body.serialNumber, 64) || '',
      status,
      updatedAt: new Date().toISOString(),
    };
    const db = safeAdminDb();
    if (!db) return res.status(201).json({ success: true, asset: record, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('equipment_assets').doc(record.id).set(record);
      return res.status(201).json({ success: true, asset: record, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, asset: record, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to create equipment asset' });
    }
  });

  router.patch('/equipment-assets/:id', requireAuth, requireRole('system_admin', 'admin', 'lab_tech'), validateJsonBody, async (req, res) => {
    const assetId = req.params.id;
    if (!isValidSafeId(assetId)) return res.status(400).json({ error: 'Invalid asset ID' });
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (typeof req.body.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim().slice(0, 160);
    if (['online', 'faulty', 'maintenance', 'standby'].includes(String(req.body.status))) {
      patch.status = req.body.status;
    }
    if (typeof req.body.location === 'string') patch.location = req.body.location.trim().slice(0, 120);
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('equipment_assets').doc(assetId).update(patch);
      return res.json({ success: true, patch, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update equipment asset' });
    }
  });

  router.delete('/equipment-assets/:id', requireAuth, requireRole('system_admin', 'admin'), async (req, res) => {
    const assetId = req.params.id;
    if (!isValidSafeId(assetId)) return res.status(400).json({ error: 'Invalid asset ID' });
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('equipment_assets').doc(assetId).delete();
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete equipment asset' });
    }
  });

  router.post('/maintenance-logs', requireAuth, requireRole('system_admin', 'admin', 'lab_tech'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const assetId = requireNonEmptyString(req.body.assetId, 128);
    const title = requireNonEmptyString(req.body.title, 200);
    if (!assetId || !isValidSafeId(assetId) || !title) {
      return res.status(400).json({ error: 'Valid assetId and title required' });
    }
    const record = {
      id: `mlog-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      assetId,
      title,
      severity: ['critical', 'high', 'medium', 'low'].includes(String(req.body.severity))
        ? String(req.body.severity)
        : 'medium',
      status: ['open', 'investigating', 'resolved'].includes(String(req.body.status))
        ? String(req.body.status)
        : 'open',
      reportedBy: ctx.email || ctx.uid,
      createdAt: new Date().toISOString(),
    };
    const db = safeAdminDb();
    if (!db) return res.status(201).json({ success: true, log: record, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('maintenance_logs').doc(record.id).set(record);
      return res.status(201).json({ success: true, log: record, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, log: record, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to create maintenance log' });
    }
  });

  router.patch('/maintenance-logs/:id', requireAuth, requireRole('system_admin', 'admin', 'lab_tech'), validateJsonBody, async (req, res) => {
    const logId = req.params.id;
    if (!isValidSafeId(logId)) return res.status(400).json({ error: 'Invalid log ID' });
    const patch: Record<string, unknown> = {};
    if (['open', 'investigating', 'resolved'].includes(String(req.body.status))) {
      patch.status = req.body.status;
    }
    if (['critical', 'high', 'medium', 'low'].includes(String(req.body.severity))) {
      patch.severity = req.body.severity;
    }
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('maintenance_logs').doc(logId).update(patch);
      return res.json({ success: true, patch, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update maintenance log' });
    }
  });

  router.delete('/maintenance-logs/:id', requireAuth, requireRole('system_admin', 'admin'), async (req, res) => {
    const logId = req.params.id;
    if (!isValidSafeId(logId)) return res.status(400).json({ error: 'Invalid log ID' });
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('maintenance_logs').doc(logId).delete();
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete maintenance log' });
    }
  });

  // =========================================================================
  // 8. SECURITY SETTINGS & POLICIES CRUD
  // =========================================================================
  router.get('/settings', requireAuth, requireRole('system_admin', 'admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    const settings = await getPlatformSettings(db);
    return res.json({ settings, fallbackAllowed: true });
  });

  router.patch('/settings', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const db = safeAdminDb();
    const result = await savePlatformSettings(req.body, ctx.email || ctx.uid, db);
    await safeAppendAudit(ctx, {
      actorUid: ctx.uid,
      actor: ctx.email || ctx.uid,
      actorRole: ctx.role!,
      action: 'PLATFORM_SETTINGS_UPDATED',
      target: 'system_settings/platform',
      reason: 'Updated security, session, AI policy, or retention controls',
      status: 'SUCCESS',
    });
    return res.json({ success: true, ...result, fallbackAllowed: true });
  });

  router.post('/settings/reset', requireAuth, requireRole('system_admin'), async (req, res) => {
    const ctx = req.authContext!;
    const db = safeAdminDb();
    const result = await resetPlatformSettings(ctx.email || ctx.uid, db);
    await safeAppendAudit(ctx, {
      actorUid: ctx.uid,
      actor: ctx.email || ctx.uid,
      actorRole: ctx.role!,
      action: 'PLATFORM_SETTINGS_RESET',
      target: 'system_settings/platform',
      reason: 'Restored platform security & AI policies to safe defaults',
      status: 'WARN',
    });
    return res.json({ success: true, ...result, fallbackAllowed: true });
  });

  // =========================================================================
  // 9. BILINGUAL LANDING CMS CRUD
  // =========================================================================
  router.get('/cms', requireAuth, requireRole('system_admin', 'admin', 'manager'), async (_req, res) => {
    const db = safeAdminDb();
    const cms = await getLandingCmsConfig(db);
    return res.json({ cms, fallbackAllowed: true });
  });

  router.put('/cms', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const db = safeAdminDb();
    const result = await saveLandingCmsConfig(req.body, ctx.email || ctx.uid, db);
    await safeAppendAudit(ctx, {
      actorUid: ctx.uid,
      actor: ctx.email || ctx.uid,
      actorRole: ctx.role!,
      action: 'LANDING_CMS_UPDATED',
      target: 'site_config/landing',
      reason: 'Updated public bilingual landing banner/courses/testimonials/FAQs',
      status: 'SUCCESS',
    });
    return res.json({ success: true, ...result, fallbackAllowed: true });
  });

  // =========================================================================
  // 10. DATA SUBJECT REQUESTS (30-DAY SLA) & PORTABLE JSON EXPORT CRUD
  // =========================================================================
  router.get('/data-requests', requireAuth, requireRole('system_admin', 'admin'), async (_req, res) => {
    const db = safeAdminDb();
    if (!db) return res.json({ requests: [], adminDbSynced: false, fallbackAllowed: true });
    try {
      const snap = await db.collection('data_requests').orderBy('requestedAt', 'desc').limit(100).get();
      return res.json({ requests: snap.docs.map((d) => d.data()), adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ requests: [], adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to list data requests' });
    }
  });

  router.post('/data-requests', requireAuth, requireRole('system_admin', 'admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const subjectUid = requireNonEmptyString(req.body.subjectUid, 128);
    const requestType = req.body.requestType === 'erasure' ? 'erasure' : 'export';
    if (!subjectUid || !isValidSafeId(subjectUid)) {
      return res.status(400).json({ error: 'Valid subjectUid required' });
    }

    const requestedAt = new Date().toISOString();
    const slaDueAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const record = {
      id: `dsr-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      subjectUid,
      subjectEmail: requireNonEmptyString(req.body.subjectEmail, 160) || '',
      requestType,
      status: 'pending' as const,
      notes: requireNonEmptyString(req.body.notes, 300) || '',
      requestedAt,
      slaDueAt,
    };

    const db = safeAdminDb();
    if (!db) return res.status(201).json({ success: true, request: record, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('data_requests').doc(record.id).set(record);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'DATA_REQUEST_CREATED',
        target: `${subjectUid}:${requestType}`,
        reason: record.notes || 'Registered 30-day privacy SLA request',
        status: 'SUCCESS',
      });
      return res.status(201).json({ success: true, request: record, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.status(201).json({ success: true, request: record, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to create data request' });
    }
  });

  router.patch('/data-requests/:id', requireAuth, requireRole('system_admin'), validateJsonBody, async (req, res) => {
    const ctx = req.authContext!;
    const reqId = req.params.id;
    if (!isValidSafeId(reqId)) return res.status(400).json({ error: 'Invalid request ID' });

    const nextStatus =
      req.body.status === 'in_review' || req.body.status === 'fulfilled' || req.body.status === 'rejected'
        ? req.body.status
        : 'pending';
    const patch: Record<string, unknown> = {
      status: nextStatus,
      ...(typeof req.body.notes === 'string' ? { notes: req.body.notes.trim().slice(0, 300) } : {}),
      ...(nextStatus === 'fulfilled'
        ? { fulfilledAt: new Date().toISOString(), fulfilledBy: ctx.email || ctx.uid }
        : {}),
    };

    const db = safeAdminDb();
    if (!db) return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('data_requests').doc(reqId).update(patch);
      await safeAppendAudit(ctx, {
        actorUid: ctx.uid,
        actor: ctx.email || ctx.uid,
        actorRole: ctx.role!,
        action: 'DATA_REQUEST_UPDATED',
        target: reqId,
        reason: `Status updated to ${nextStatus}`,
        status: 'SUCCESS',
      });
      return res.json({ success: true, patch, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, patch, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to update data request' });
    }
  });

  router.delete('/data-requests/:id', requireAuth, requireRole('system_admin'), async (req, res) => {
    const reqId = req.params.id;
    if (!isValidSafeId(reqId)) return res.status(400).json({ error: 'Invalid request ID' });
    const db = safeAdminDb();
    if (!db) return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
    try {
      await db.collection('data_requests').doc(reqId).delete();
      return res.json({ success: true, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ success: true, adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Failed to delete data request' });
    }
  });

  router.post('/data-requests/:id/export', requireAuth, requireRole('system_admin'), async (req, res) => {
    const db = safeAdminDb();
    const subjectUid = requireNonEmptyString(req.body?.subjectUid, 128);
    if (!subjectUid || !isValidSafeId(subjectUid)) {
      return res.status(400).json({ error: 'Valid subjectUid required for portable export' });
    }
    if (!db) {
      return res.json({ adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const [userSnap, gradesSnap, subSnap, attSnap, certSnap, linkSnap] = await Promise.all([
        db.collection('users').doc(subjectUid).get(),
        db.collection('grades').where('studentId', '==', subjectUid).get(),
        db.collection('lab_submissions').where('studentId', '==', subjectUid).get(),
        db.collection('cohort_attendance').where('studentId', '==', subjectUid).get(),
        db.collection('certificates').where('studentId', '==', subjectUid).get(),
        db.collection('guardian_links').where('studentId', '==', subjectUid).get(),
      ]);
      const exportBundle = buildPortableSubjectExport(subjectUid, {
        user: userSnap.exists ? (userSnap.data() as Record<string, unknown>) : null,
        grades: gradesSnap.docs.map((d) => d.data()),
        submissions: subSnap.docs.map((d) => d.data()),
        attendance: attSnap.docs.map((d) => d.data()),
        certificates: certSnap.docs.map((d) => d.data()),
        guardianLinks: linkSnap.docs.map((d) => d.data()),
      });
      return res.json({ adminDbSynced: true, exportBundle });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ adminDbSynced: false, fallbackAllowed: true });
      }
      return res.status(500).json({ error: 'Portable export failed' });
    }
  });

  // =========================================================================
  // 11. IMMUTABLE AUDIT LOGS (READ / EXPORT ONLY — NO PATCH/DELETE)
  // =========================================================================
  router.get('/audit-logs', requireAuth, requireRole('system_admin', 'manager', 'admin'), async (req, res) => {
    const db = safeAdminDb();
    if (!db) {
      return res.json({ logs: [], adminDbSynced: false, fallbackAllowed: true });
    }
    try {
      const snap = await db
        .collection('system_audit_logs')
        .orderBy('timestamp', 'desc')
        .limit(250)
        .get();
      let logs = snap.docs.map((d) => d.data());
      const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim() : '';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      if (actionFilter) logs = logs.filter((l) => String(l.action || '') === actionFilter);
      if (statusFilter) logs = logs.filter((l) => String(l.status || '') === statusFilter);
      return res.json({ logs, adminDbSynced: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        return res.json({ logs: [], adminDbSynced: false, fallbackAllowed: true });
      }
      const message = err instanceof Error ? err.message : 'Failed to load audit logs';
      return res.status(500).json({ error: message });
    }
  });

  // =========================================================================
  // 12. IDEMPOTENT STARTER DATA SEEDER (SYSTEM ADMIN CONSOLE)
  // =========================================================================
  router.post('/seed-starter', requireAuth, requireRole('system_admin'), async (req, res) => {
    const ctx = req.authContext!;
    const db = safeAdminDb();
    try {
      const summary = await executeSeedStarterData(db, {
        uid: ctx.uid,
        email: ctx.email,
        role: ctx.role,
      });
      return res.json({ success: true, ...summary, fallbackAllowed: true });
    } catch (err) {
      if (isAdminIamUnavailableError(err)) {
        const fallbackSummary = await executeSeedStarterData(null, {
          uid: ctx.uid,
          email: ctx.email,
          role: ctx.role,
        });
        return res.json({ success: true, ...fallbackSummary, fallbackAllowed: true });
      }
      const message = err instanceof Error ? err.message : 'Failed to seed starter data';
      return res.status(500).json({ error: message });
    }
  });

  return router;
}
