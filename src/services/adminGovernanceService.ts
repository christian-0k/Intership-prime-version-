import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  firestore,
  getAuthHeaders,
  handleFirestoreError,
  isVerifiedRootAdminUser,
  OperationType,
} from '../lib/firebase';
import { AccountStatus, UserProfile, UserRole } from '../types/auth';
import {
  AdminUserRecord,
  AiUsageLogRecord,
  AttendanceRecord,
  AuditLogRecord,
  BackupSnapshotRecord,
  BackupVerificationReport,
  CertificateRecord,
  DataRequestRecord,
  EquipmentAssetRecord,
  GradeRecord,
  GuardianLinkRecord,
  LabSubmissionRecord,
  LandingCmsConfig,
  MaintenanceLogRecord,
  MonitoringSummary,
  OrgTenantRecord,
  PlatformSettings,
  SeedStarterResult,
  SystemAlertRecord,
} from '../types/governance';
import { DEFAULT_LANDING_CMS, DEFAULT_PLATFORM_SETTINGS } from '../context/PlatformConfigContext';

export const RESTORABLE_COLLECTIONS = [
  'users',
  'guardian_links',
  'org_tenants',
  'certificates',
  'grades',
  'lab_submissions',
  'cohort_attendance',
  'equipment_assets',
  'maintenance_logs',
  'system_alerts',
  'system_settings',
  'site_config',
  'data_requests',
] as const;

export function canUseRootFirestoreFallback(currentUser: UserProfile | null): boolean {
  if (!currentUser || currentUser.isDemoPersona) return false;
  return currentUser.role === 'system_admin' || isVerifiedRootAdminUser(auth.currentUser);
}

export function requireOnlineGovernance(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Network connectivity required: Privileged governance mutations, RBAC changes, bulk imports, and permanent deletions are disabled while offline.'
    );
  }
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(16).padStart(16, '0');
}

function randomHex(len = 6): string {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, len);
}

export async function writeAppendOnlyAuditLog(entry: {
  actorUid: string;
  actor: string;
  actorRole: string;
  action: string;
  target: string;
  oldRole?: string | null;
  newRole?: string | null;
  reason?: string;
  status: 'SUCCESS' | 'WARN' | 'DENIED' | 'FAIL';
  metadata?: Record<string, unknown>;
}): Promise<AuditLogRecord> {
  const id = `aud-${Date.now().toString(36)}-${randomHex(6)}`;
  const timestamp = new Date().toISOString();
  const basePayload = {
    id,
    timestamp,
    actorUid: entry.actorUid,
    actor: entry.actor,
    actorRole: entry.actorRole,
    action: entry.action,
    target: entry.target,
    oldRole: entry.oldRole ?? null,
    newRole: entry.newRole ?? null,
    reason: entry.reason ?? '',
    status: entry.status,
    metadata: entry.metadata ?? {},
  };
  const digest = await sha256Hex(JSON.stringify(basePayload));
  const record: AuditLogRecord = {
    ...basePayload,
    merkleHash: '0x' + digest.slice(0, 32),
  };

  if (isVerifiedRootAdminUser(auth.currentUser)) {
    try {
      await setDoc(doc(firestore, 'system_audit_logs', id), record);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `system_audit_logs/${id}`);
    }
  }
  return record;
}

export async function emitClientSecurityAlert(
  actor: UserProfile | null,
  alert: Omit<SystemAlertRecord, 'id' | 'status' | 'createdAt' | 'actor'>
): Promise<SystemAlertRecord> {
  const record: SystemAlertRecord = {
    id: `alrt-${Date.now().toString(36)}-${randomHex(6)}`,
    severity: alert.severity,
    category: alert.category,
    title: alert.title.slice(0, 160),
    detail: alert.detail.slice(0, 500),
    actor: actor?.email || actor?.id || 'system_admin',
    target: alert.target,
    status: 'open',
    createdAt: new Date().toISOString(),
  };

  if (canUseRootFirestoreFallback(actor)) {
    try {
      await setDoc(doc(firestore, 'system_alerts', record.id), record);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `system_alerts/${record.id}`);
    }
  }
  return record;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T & { adminDbSynced?: boolean; fallbackAllowed?: boolean }> {
  const headers = await getAuthHeaders(false);
  const resp = await fetch(path, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers || {}),
    },
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error || `Request failed (${resp.status})`);
  }
  return json as T & { adminDbSynced?: boolean; fallbackAllowed?: boolean };
}

async function listFirestoreCollection<T>(colName: string, orderField?: string, max = 200): Promise<T[]> {
  try {
    const colRef = collection(firestore, colName);
    const q = orderField ? query(colRef, orderBy(orderField, 'desc'), limit(max)) : query(colRef, limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    // Retry without orderBy if an optional index/field is absent on empty collections
    if (orderField) {
      try {
        const snap = await getDocs(query(collection(firestore, colName), limit(max)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
      } catch (err2) {
        handleFirestoreError(err2, OperationType.LIST, colName);
      }
    }
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export function downloadTextFile(filename: string, content: string, mimeType = 'application/json') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (!rows.length) {
    downloadTextFile(filename, '', 'text/csv;charset=utf-8');
    return;
  }
  const keys = Array.from(
    rows.reduce((acc, row) => {
      Object.keys(row).forEach((k) => acc.add(k));
      return acc;
    }, new Set<string>())
  );
  const esc = (v: unknown) => {
    const str = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '');
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csv = [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n');
  downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
}

export const adminGovernanceService = {
  // -------------------------------------------------------------------------
  // MONITORING & AI TELEMETRY
  // -------------------------------------------------------------------------
  async fetchMonitoringSummary(currentUser: UserProfile | null): Promise<MonitoringSummary> {
    const res = await apiRequest<MonitoringSummary>('/api/admin/monitoring/summary');
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      const [users, alerts, tenants, certs, reqs, audits] = await Promise.all([
        listFirestoreCollection<AdminUserRecord>('users'),
        listFirestoreCollection<SystemAlertRecord>('system_alerts'),
        listFirestoreCollection<OrgTenantRecord>('org_tenants'),
        listFirestoreCollection<CertificateRecord>('certificates'),
        listFirestoreCollection<DataRequestRecord>('data_requests'),
        listFirestoreCollection<AuditLogRecord>('system_audit_logs'),
      ]);
      res.counts = {
        users: users.length,
        openAlerts: alerts.filter((a) => a.status === 'open').length,
        orgTenants: tenants.length,
        certificates: certs.length,
        pendingDataRequests: reqs.filter((r) => r.status === 'pending' || r.status === 'in_review').length,
        auditLogs: audits.length,
      };
    }
    return res;
  },

  async listAiUsageLogs(currentUser: UserProfile | null): Promise<AiUsageLogRecord[]> {
    const res = await apiRequest<{ logs: AiUsageLogRecord[]; firestoreSynced?: boolean }>('/api/admin/ai-usage');
    if (res.logs?.length) return res.logs;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<AiUsageLogRecord>('ai_usage_logs', 'timestamp');
    }
    return [];
  },

  async purgeAiUsageLogs(currentUser: UserProfile | null, olderThanDays: number): Promise<number> {
    requireOnlineGovernance();
    const res = await apiRequest<{ purgedCount: number; firestoreSynced?: boolean }>('/api/admin/ai-usage/purge', {
      method: 'POST',
      body: JSON.stringify({ olderThanDays }),
    });
    let totalPurged = res.purgedCount || 0;
    if (!res.firestoreSynced && canUseRootFirestoreFallback(currentUser)) {
      const existing = await listFirestoreCollection<AiUsageLogRecord>('ai_usage_logs');
      const cutoff = new Date(Date.now() - Math.max(0, olderThanDays) * 86_400_000).toISOString();
      for (const item of existing) {
        if (olderThanDays <= 0 || item.timestamp < cutoff) {
          try {
            await deleteDoc(doc(firestore, 'ai_usage_logs', item.id));
            totalPurged += 1;
          } catch (error) {
            handleFirestoreError(error, OperationType.DELETE, `ai_usage_logs/${item.id}`);
          }
        }
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'AI_LOGS_PURGED',
          target: `olderThanDays:${olderThanDays}`,
          reason: `Purged ${totalPurged} AI telemetry logs per retention policy`,
          status: 'WARN',
        });
      }
    }
    return totalPurged;
  },

  // -------------------------------------------------------------------------
  // SECURITY ALERTS CRUD
  // -------------------------------------------------------------------------
  async listAlerts(currentUser: UserProfile | null): Promise<SystemAlertRecord[]> {
    const res = await apiRequest<{ alerts: SystemAlertRecord[] }>('/api/admin/alerts');
    if (res.adminDbSynced !== false && res.alerts.length) return res.alerts;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<SystemAlertRecord>('system_alerts', 'createdAt');
    }
    return res.alerts || [];
  },

  async createAlert(
    currentUser: UserProfile | null,
    input: { severity: SystemAlertRecord['severity']; category: string; title: string; detail: string; target?: string }
  ): Promise<SystemAlertRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ alert: SystemAlertRecord }>('/api/admin/alerts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'system_alerts', res.alert.id), res.alert);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `system_alerts/${res.alert.id}`);
      }
    }
    return res.alert;
  },

  async updateAlertStatus(
    currentUser: UserProfile | null,
    alertId: string,
    status: SystemAlertRecord['status']
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/alerts/${alertId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'system_alerts', alertId), {
          status,
          acknowledgedBy: currentUser?.email || currentUser?.id || 'system_admin',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `system_alerts/${alertId}`);
      }
    }
  },

  async deleteAlert(currentUser: UserProfile | null, alertId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/alerts/${alertId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'system_alerts', alertId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `system_alerts/${alertId}`);
      }
    }
  },

  // -------------------------------------------------------------------------
  // BACKUPS, CHECKSUM VERIFY DRY-RUN & SELECTIVE RESTORE
  // -------------------------------------------------------------------------
  async listBackups(currentUser: UserProfile | null): Promise<BackupSnapshotRecord[]> {
    const res = await apiRequest<{ snapshots: BackupSnapshotRecord[] }>('/api/admin/backups');
    if (res.adminDbSynced !== false && res.snapshots.length) return res.snapshots;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<BackupSnapshotRecord>('backup_snapshots', 'createdAt');
    }
    return res.snapshots || [];
  },

  async exportFullBackup(currentUser: UserProfile | null): Promise<{
    snapshot: BackupSnapshotRecord;
    bundle: {
      schemaVersion: string;
      exportedAt: string;
      exportedBy: string;
      checksum: string;
      collections: Record<string, Array<Record<string, unknown> & { id?: string }>>;
    };
  }> {
    requireOnlineGovernance();
    const res = await apiRequest<{
      snapshot?: BackupSnapshotRecord;
      bundle?: {
        schemaVersion: string;
        exportedAt: string;
        exportedBy: string;
        checksum: string;
        collections: Record<string, Array<Record<string, unknown> & { id?: string }>>;
      };
    }>('/api/admin/backups/export');

    if (res.adminDbSynced && res.snapshot && res.bundle) {
      return { snapshot: res.snapshot, bundle: res.bundle };
    }

    if (!canUseRootFirestoreFallback(currentUser)) {
      throw new Error('Root System Admin permissions required to export full Firestore backup.');
    }

    const collections: Record<string, Array<Record<string, unknown> & { id?: string }>> = {};
    let totalRecords = 0;

    for (const colName of [...RESTORABLE_COLLECTIONS, 'system_audit_logs']) {
      const rows = await listFirestoreCollection<Record<string, unknown> & { id?: string }>(colName, undefined, 500);
      collections[colName] = rows;
      totalRecords += rows.length;
    }

    const ordered: Record<string, unknown> = {};
    for (const k of Object.keys(collections).sort()) {
      ordered[k] = collections[k];
    }
    const checksum = 'sha256:' + (await sha256Hex(JSON.stringify(ordered)));
    const createdAt = new Date().toISOString();
    const snapshot: BackupSnapshotRecord = {
      id: `bak-${Date.now().toString(36)}-${randomHex(4)}`,
      createdAt,
      createdBy: currentUser?.email || currentUser?.id || 'system_admin',
      checksum,
      collectionsIncluded: Object.keys(collections),
      totalRecords,
      status: 'created',
    };

    try {
      await setDoc(doc(firestore, 'backup_snapshots', snapshot.id), snapshot);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `backup_snapshots/${snapshot.id}`);
    }

    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: 'BACKUP_EXPORTED',
        target: snapshot.id,
        reason: `Exported verified JSON backup (${totalRecords} records)`,
        status: 'SUCCESS',
      });
    }

    return {
      snapshot,
      bundle: {
        schemaVersion: '1.0',
        exportedAt: createdAt,
        exportedBy: snapshot.createdBy,
        checksum,
        collections,
      },
    };
  },

  async verifyBackupDryRun(
    currentUser: UserProfile | null,
    bundle: { checksum?: string; collections?: Record<string, unknown[]> },
    snapshotIdToMark?: string
  ): Promise<BackupVerificationReport> {
    const res = await apiRequest<{ report: BackupVerificationReport }>('/api/admin/backups/verify', {
      method: 'POST',
      body: JSON.stringify(bundle),
    });
    if (res.report.valid && snapshotIdToMark && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'backup_snapshots', snapshotIdToMark), {
          status: 'verified',
          restoreVerifiedAt: res.report.verifiedAt,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `backup_snapshots/${snapshotIdToMark}`);
      }
    }
    return res.report;
  },

  async restoreBackupCollections(
    currentUser: UserProfile | null,
    bundle: { checksum?: string; collections: Record<string, Array<Record<string, unknown> & { id?: string }>> },
    selectedCollections: string[]
  ): Promise<{ restoredCollections: string[]; restoredCount: number }> {
    requireOnlineGovernance();
    const res = await apiRequest<{
      restoredCollections?: string[];
      restoredCount?: number;
      adminDbSynced?: boolean;
    }>('/api/admin/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ ...bundle, selectedCollections }),
    });

    if (res.adminDbSynced) {
      return {
        restoredCollections: res.restoredCollections || selectedCollections,
        restoredCount: res.restoredCount || 0,
      };
    }

    if (!canUseRootFirestoreFallback(currentUser)) {
      throw new Error('Root System Admin permissions required to restore collections.');
    }

    const restoredCollections: string[] = [];
    let restoredCount = 0;

    for (const colName of selectedCollections) {
      if (!(RESTORABLE_COLLECTIONS as readonly string[]).includes(colName)) continue;
      const rows = bundle.collections[colName];
      if (!Array.isArray(rows)) continue;

      for (const row of rows) {
        if (!row || typeof row.id !== 'string') continue;
        // Skip overwriting active root admin own doc to respect Firestore !isOwner rule
        if (colName === 'users' && row.id === currentUser?.id) continue;
        try {
          await setDoc(doc(firestore, colName, row.id), row);
          restoredCount += 1;
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `${colName}/${row.id}`);
        }
      }
      restoredCollections.push(colName);
    }

    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: 'BACKUP_RESTORED',
        target: restoredCollections.join(',') || 'none',
        reason: `Selective restore executed across ${restoredCount} records`,
        status: 'WARN',
      });
    }

    return { restoredCollections, restoredCount };
  },

  async deleteBackupSnapshot(currentUser: UserProfile | null, snapId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/backups/${snapId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'backup_snapshots', snapId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `backup_snapshots/${snapId}`);
      }
    }
  },

  // -------------------------------------------------------------------------
  // USERS, TEMP GRANTS, BULK CSV IMPORT, TYPED-UID DELETE & GUARDIAN LINKS
  // -------------------------------------------------------------------------
  async listUsers(currentUser: UserProfile | null): Promise<AdminUserRecord[]> {
    const res = await apiRequest<{ users: AdminUserRecord[] }>('/api/admin/users');
    if (res.adminDbSynced !== false && res.users.length) return res.users;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<AdminUserRecord>('users', undefined, 300);
    }
    return res.users || [];
  },

  async createUser(
    currentUser: UserProfile | null,
    input: {
      email: string;
      displayName: string;
      role: UserRole;
      status?: AccountStatus;
      enrolledTrack?: 'maintenance' | 'networking' | 'dual' | 'none';
      preferredLanguage?: 'en' | 'fr';
      orgName?: string;
      reason?: string;
    }
  ): Promise<AdminUserRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ user?: AdminUserRecord }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (res.adminDbSynced && res.user) return res.user;
    if (!canUseRootFirestoreFallback(currentUser)) {
      throw new Error('Root System Admin permissions required to create users in fallback mode.');
    }
    const nowIso = new Date().toISOString();
    const uid = `usr-${Date.now().toString(36)}-${randomHex(6)}`;
    const record: AdminUserRecord = {
      id: uid,
      email: input.email.trim().toLowerCase(),
      displayName: input.displayName.trim().slice(0, 120),
      role: input.role,
      status: input.status || 'active',
      enrolledTrack: input.enrolledTrack || 'dual',
      preferredLanguage: input.preferredLanguage === 'fr' ? 'fr' : 'en',
      ...(input.orgName ? { orgName: input.orgName.trim().slice(0, 160) } : {}),
      linkedStudentIds: [],
      completedLabs: 0,
      totalLabs: 28,
      certReadiness: 0,
      approvedBy: currentUser?.id || 'system_admin',
      approvedAt: nowIso,
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
    try {
      await setDoc(doc(firestore, 'users', uid), record);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }
    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: 'USER_PROVISIONED',
        target: uid,
        oldRole: 'none',
        newRole: record.role,
        reason: input.reason || `Provisioned ${record.email}`,
        status: 'SUCCESS',
      });
    }
    return record;
  },

  async bulkImportStudents(
    currentUser: UserProfile | null,
    rows: Array<{ email: string; displayName: string; track?: string; preferredLanguage?: string; orgName?: string }>
  ): Promise<{ importedCount: number; rejected: Array<{ index: number; email: string; error: string }> }> {
    requireOnlineGovernance();
    const res = await apiRequest<{
      imported?: AdminUserRecord[];
      rejected?: Array<{ index: number; email: string; error: string }>;
    }>('/api/admin/users/import-csv', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    if (res.adminDbSynced && res.imported) {
      return { importedCount: res.imported.length, rejected: res.rejected || [] };
    }
    if (!canUseRootFirestoreFallback(currentUser)) {
      throw new Error('Root System Admin privileges required for bulk import.');
    }

    let importedCount = 0;
    const rejected: Array<{ index: number; email: string; error: string }> = [];
    const seen = new Set<string>();

    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const email = String(r.email || '').trim().toLowerCase();
      const displayName = String(r.displayName || '').trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        rejected.push({ index: i + 1, email, error: 'Invalid email' });
        continue;
      }
      if (!displayName || displayName.length < 2) {
        rejected.push({ index: i + 1, email, error: 'Display name required' });
        continue;
      }
      if (seen.has(email)) {
        rejected.push({ index: i + 1, email, error: 'Duplicate email' });
        continue;
      }
      seen.add(email);
      const track =
        r.track === 'maintenance' || r.track === 'networking' || r.track === 'dual' || r.track === 'none'
          ? r.track
          : 'dual';
      await this.createUser(currentUser, {
        email,
        displayName,
        role: 'student',
        status: 'active',
        enrolledTrack: track,
        preferredLanguage: r.preferredLanguage === 'fr' ? 'fr' : 'en',
        orgName: r.orgName,
        reason: 'Bulk CSV Student Import',
      });
      importedCount += 1;
    }

    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: 'BULK_CSV_IMPORT',
        target: `students:${importedCount}`,
        reason: `Imported ${importedCount} students (${rejected.length} rejected)`,
        status: 'SUCCESS',
      });
    }
    return { importedCount, rejected };
  },

  async changeUserRole(
    currentUser: UserProfile | null,
    params: {
      targetUid: string;
      newRole: UserRole | null;
      newStatus: AccountStatus;
      reason: string;
      roleExpiresAt?: string | null;
      fallbackRole?: UserRole | null;
      allUsers?: AdminUserRecord[];
    }
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest('/api/admin/change-role', {
      method: 'POST',
      body: JSON.stringify(params),
    });

    if (res.adminDbSynced) return;
    if (!canUseRootFirestoreFallback(currentUser)) {
      throw new Error('Root System Admin fallback unavailable.');
    }
    if (currentUser?.id === params.targetUid) {
      throw new Error('Users cannot modify their own role or privileges.');
    }

    const usersList = params.allUsers || (await listFirestoreCollection<AdminUserRecord>('users'));
    const target = usersList.find((u) => u.id === params.targetUid);
    if (!target) throw new Error('Target user not found in Firestore.');

    const removingSysAdmin =
      target.role === 'system_admin' &&
      target.status === 'active' &&
      (params.newRole !== 'system_admin' || params.newStatus !== 'active');
    if (removingSysAdmin) {
      const activeSysAdmins = usersList.filter((u) => u.role === 'system_admin' && u.status === 'active').length;
      if (activeSysAdmins <= 2) {
        throw new Error('Operation blocked: at least two active System Admins must remain on the platform.');
      }
    }

    try {
      await updateDoc(doc(firestore, 'users', params.targetUid), {
        role: params.newRole,
        status: params.newStatus,
        approvedBy: currentUser?.id || 'system_admin',
        approvedAt: new Date().toISOString(),
        roleExpiresAt: params.roleExpiresAt || null,
        fallbackRole: params.roleExpiresAt ? params.fallbackRole || target.role || 'student' : null,
        tempGrantReason: params.roleExpiresAt ? params.reason.trim() : null,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${params.targetUid}`);
    }

    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: params.roleExpiresAt ? 'TEMP_ROLE_GRANTED' : 'ROLE_CHANGED',
        target: params.targetUid,
        oldRole: target.role ?? 'none',
        newRole: params.newRole ?? 'none',
        reason: params.reason,
        status: 'SUCCESS',
      });
      if ((params.newRole === 'admin' || params.newRole === 'system_admin') && params.newRole !== target.role) {
        await emitClientSecurityAlert(currentUser, {
          severity: params.newRole === 'system_admin' ? 'critical' : 'high',
          category: 'privileged_grant',
          title: `Privileged Role Assigned (${params.newRole})`,
          detail: `${currentUser.email} granted ${params.newRole} to ${target.email}. Reason: ${params.reason}`,
          target: params.targetUid,
        });
      }
    }
  },

  async updateUserProfile(
    currentUser: UserProfile | null,
    targetUid: string,
    patch: {
      displayName?: string;
      enrolledTrack?: 'maintenance' | 'networking' | 'dual' | 'none';
      preferredLanguage?: 'en' | 'fr';
      orgName?: string;
      resetGuardianRecovery?: boolean;
      twoFactorVerified?: boolean;
      reason?: string;
    }
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/users/${targetUid}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      const firestorePatch: Record<string, unknown> = {};
      if (patch.displayName) firestorePatch.displayName = patch.displayName;
      if (patch.enrolledTrack) firestorePatch.enrolledTrack = patch.enrolledTrack;
      if (patch.preferredLanguage) firestorePatch.preferredLanguage = patch.preferredLanguage;
      if (patch.orgName !== undefined) firestorePatch.orgName = patch.orgName;
      if (patch.resetGuardianRecovery) firestorePatch.guardianRecoveryRequestedAt = null;
      if (patch.twoFactorVerified !== undefined) firestorePatch.twoFactorVerified = patch.twoFactorVerified;
      try {
        await updateDoc(doc(firestore, 'users', targetUid), firestorePatch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: patch.resetGuardianRecovery ? 'GUARDIAN_RECOVERY_RESET' : 'USER_PROFILE_UPDATED',
          target: targetUid,
          reason: patch.reason || 'Profile attributes updated by System Admin',
          status: 'SUCCESS',
        });
      }
    }
  },

  async permanentDeleteUser(
    currentUser: UserProfile | null,
    params: { targetUid: string; confirmUid: string; reason: string; targetUser?: AdminUserRecord }
  ): Promise<void> {
    requireOnlineGovernance();
    if (currentUser?.id === params.targetUid) {
      throw new Error('You cannot permanently delete your own active account.');
    }
    if (params.confirmUid.trim() !== params.targetUid) {
      throw new Error('Typed UID confirmation does not match.');
    }
    const res = await apiRequest(`/api/admin/users/${params.targetUid}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmUid: params.confirmUid, reason: params.reason }),
    });
    if (res.adminDbSynced) return;
    if (!canUseRootFirestoreFallback(currentUser)) {
      throw new Error('Root System Admin fallback unavailable.');
    }
    if (params.targetUser?.role === 'system_admin') {
      throw new Error('Active System Admin accounts must be demoted first (preserving the >= 2 System Admin invariant) before deletion.');
    }
    try {
      await deleteDoc(doc(firestore, 'users', params.targetUid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${params.targetUid}`);
    }
    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: 'USER_PERMANENTLY_DELETED',
        target: params.targetUid,
        oldRole: params.targetUser?.role ?? 'pending',
        newRole: 'deleted',
        reason: params.reason,
        status: 'WARN',
      });
      await emitClientSecurityAlert(currentUser, {
        severity: 'critical',
        category: 'account_deletion',
        title: `Account Permanently Deleted (${params.targetUser?.email || params.targetUid})`,
        detail: `${currentUser.email} deleted ${params.targetUid}. Reason: ${params.reason}`,
        target: params.targetUid,
      });
    }
  },

  async listGuardianLinks(currentUser: UserProfile | null): Promise<GuardianLinkRecord[]> {
    const res = await apiRequest<{ links: GuardianLinkRecord[] }>('/api/admin/guardian-links');
    if (res.adminDbSynced !== false && res.links.length) return res.links;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<GuardianLinkRecord>('guardian_links', 'createdAt');
    }
    return res.links || [];
  },

  async linkGuardian(
    currentUser: UserProfile | null,
    params: { guardianUid: string; studentUid: string; relationship: string; guardianCurrentLinked?: string[] }
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest('/api/admin/link-guardian', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (res.adminDbSynced) return;
    if (!canUseRootFirestoreFallback(currentUser)) throw new Error('Guardian link failed.');

    const linkId = `gl-${params.guardianUid.slice(0, 16)}-${params.studentUid.slice(0, 16)}`;
    const linkDoc: GuardianLinkRecord = {
      id: linkId,
      guardianId: params.guardianUid,
      studentId: params.studentUid,
      relationship: params.relationship || 'Parent / Sponsor',
      consentStatus: 'granted',
      createdBy: currentUser?.id || 'system_admin',
      createdAt: new Date().toISOString(),
    };
    const nextLinked = Array.from(new Set([...(params.guardianCurrentLinked || []), params.studentUid])).slice(0, 10);
    try {
      await setDoc(doc(firestore, 'guardian_links', linkId), linkDoc);
      await updateDoc(doc(firestore, 'users', params.guardianUid), { linkedStudentIds: nextLinked });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `guardian_links/${linkId}`);
    }
    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: 'GUARDIAN_LINKED',
        target: `${params.guardianUid}->${params.studentUid}`,
        reason: `Linked guardian (${linkDoc.relationship})`,
        status: 'SUCCESS',
      });
    }
  },

  async updateGuardianLink(
    currentUser: UserProfile | null,
    link: GuardianLinkRecord,
    patch: { consentStatus: 'granted' | 'pending' | 'revoked'; relationship?: string }
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/guardian-links/${link.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'guardian_links', link.id), {
          consentStatus: patch.consentStatus,
          ...(patch.relationship ? { relationship: patch.relationship } : {}),
        });
        const gSnap = await getDoc(doc(firestore, 'users', link.guardianId));
        if (gSnap.exists()) {
          const prev = (gSnap.data().linkedStudentIds || []) as string[];
          const nextIds =
            patch.consentStatus === 'revoked'
              ? prev.filter((id) => id !== link.studentId)
              : Array.from(new Set([...prev, link.studentId])).slice(0, 10);
          await updateDoc(doc(firestore, 'users', link.guardianId), { linkedStudentIds: nextIds });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `guardian_links/${link.id}`);
      }
    }
  },

  async deleteGuardianLink(currentUser: UserProfile | null, link: GuardianLinkRecord): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/guardian-links/${link.id}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'guardian_links', link.id));
        const gSnap = await getDoc(doc(firestore, 'users', link.guardianId));
        if (gSnap.exists()) {
          const prev = (gSnap.data().linkedStudentIds || []) as string[];
          await updateDoc(doc(firestore, 'users', link.guardianId), {
            linkedStudentIds: prev.filter((id) => id !== link.studentId),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `guardian_links/${link.id}`);
      }
    }
  },

  // -------------------------------------------------------------------------
  // TRAINING CENTRES & ORG TENANTS CRUD
  // -------------------------------------------------------------------------
  async listTenants(currentUser: UserProfile | null): Promise<OrgTenantRecord[]> {
    const res = await apiRequest<{ tenants: OrgTenantRecord[] }>('/api/admin/tenants');
    if (res.adminDbSynced !== false && res.tenants.length) return res.tenants;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<OrgTenantRecord>('org_tenants');
    }
    return res.tenants || [];
  },

  async createTenant(
    currentUser: UserProfile | null,
    input: Omit<OrgTenantRecord, 'id' | 'createdAt'>
  ): Promise<OrgTenantRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ tenant: OrgTenantRecord }>('/api/admin/tenants', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'org_tenants', res.tenant.id), res.tenant);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `org_tenants/${res.tenant.id}`);
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'TENANT_CREATED',
          target: res.tenant.id,
          reason: `Created training centre ${res.tenant.name}`,
          status: 'SUCCESS',
        });
      }
    }
    return res.tenant;
  },

  async updateTenant(
    currentUser: UserProfile | null,
    tenantId: string,
    patch: Partial<OrgTenantRecord>
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/tenants/${tenantId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'org_tenants', tenantId), patch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `org_tenants/${tenantId}`);
      }
    }
  },

  async deleteTenant(currentUser: UserProfile | null, tenantId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/tenants/${tenantId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'org_tenants', tenantId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `org_tenants/${tenantId}`);
      }
    }
  },

  // -------------------------------------------------------------------------
  // DIGITAL CERTIFICATES CRUD
  // -------------------------------------------------------------------------
  async listCertificates(currentUser: UserProfile | null): Promise<CertificateRecord[]> {
    const res = await apiRequest<{ certificates: CertificateRecord[] }>('/api/admin/certificates');
    if (res.adminDbSynced !== false && res.certificates.length) return res.certificates;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<CertificateRecord>('certificates');
    }
    return res.certificates || [];
  },

  async issueCertificate(
    currentUser: UserProfile | null,
    input: { studentId: string; studentName: string; trackTitle: string; passScore?: string }
  ): Promise<CertificateRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ certificate: CertificateRecord }>('/api/admin/certificates', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'certificates', res.certificate.id), res.certificate);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `certificates/${res.certificate.id}`);
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'CERTIFICATE_ISSUED',
          target: res.certificate.id,
          reason: `Issued certificate to ${input.studentName} (${input.trackTitle})`,
          status: 'SUCCESS',
        });
      }
    }
    return res.certificate;
  },

  async updateCertificateStatus(
    currentUser: UserProfile | null,
    cert: CertificateRecord,
    status: 'AUTHENTIC' | 'REVOKED',
    revocationReason = ''
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/certificates/${cert.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, revocationReason }),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      const next: CertificateRecord = {
        ...cert,
        status,
        revocationReason: status === 'REVOKED' ? revocationReason : '',
      };
      try {
        await setDoc(doc(firestore, 'certificates', cert.id), next);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `certificates/${cert.id}`);
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: status === 'REVOKED' ? 'CERTIFICATE_REVOKED' : 'CERTIFICATE_REINSTATED',
          target: cert.id,
          reason: revocationReason || 'Reinstated by System Admin',
          status: status === 'REVOKED' ? 'WARN' : 'SUCCESS',
        });
      }
    }
  },

  async deleteCertificate(currentUser: UserProfile | null, certId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/certificates/${certId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'certificates', certId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `certificates/${certId}`);
      }
    }
  },

  // -------------------------------------------------------------------------
  // ACADEMIC, SMS & PHYSICAL LAB OPS CRUD
  // -------------------------------------------------------------------------
  async listAcademicRecords(currentUser: UserProfile | null): Promise<{
    grades: GradeRecord[];
    submissions: LabSubmissionRecord[];
    attendance: AttendanceRecord[];
  }> {
    const res = await apiRequest<{
      grades: GradeRecord[];
      submissions: LabSubmissionRecord[];
      attendance: AttendanceRecord[];
    }>('/api/admin/academic-records');
    if (res.adminDbSynced) return res;
    if (canUseRootFirestoreFallback(currentUser)) {
      const [grades, submissions, attendance] = await Promise.all([
        listFirestoreCollection<GradeRecord>('grades'),
        listFirestoreCollection<LabSubmissionRecord>('lab_submissions'),
        listFirestoreCollection<AttendanceRecord>('cohort_attendance'),
      ]);
      return { grades, submissions, attendance };
    }
    return { grades: [], submissions: [], attendance: [] };
  },

  async createGrade(
    currentUser: UserProfile | null,
    input: { studentId: string; studentName: string; courseId: string; score: number; overrideReason: string }
  ): Promise<GradeRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ grade: GradeRecord }>('/api/admin/grades', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'grades', res.grade.id), res.grade);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `grades/${res.grade.id}`);
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'OFFICIAL_GRADE_CREATED',
          target: `${input.studentId}:${input.courseId}`,
          reason: input.overrideReason,
          status: 'SUCCESS',
        });
      }
    }
    return res.grade;
  },

  async updateGrade(
    currentUser: UserProfile | null,
    grade: GradeRecord,
    patch: { score: number; overrideReason: string }
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/grades/${grade.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      const letterGrade =
        patch.score >= 90 ? 'A' : patch.score >= 80 ? 'B' : patch.score >= 70 ? 'C' : patch.score >= 60 ? 'D' : 'F';
      try {
        await updateDoc(doc(firestore, 'grades', grade.id), {
          score: patch.score,
          letterGrade,
          overrideReason: patch.overrideReason,
          publishedAt: new Date().toISOString(),
          publishedBy: currentUser?.email || currentUser?.id || 'system_admin',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `grades/${grade.id}`);
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'OFFICIAL_GRADE_OVERRIDDEN',
          target: grade.id,
          reason: patch.overrideReason,
          status: 'WARN',
        });
      }
    }
  },

  async deleteGrade(currentUser: UserProfile | null, gradeId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/grades/${gradeId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'grades', gradeId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `grades/${gradeId}`);
      }
    }
  },

  async createLabSubmission(
    currentUser: UserProfile | null,
    input: { studentId: string; studentName: string; labId: string; labTitle: string; score: number; status: LabSubmissionRecord['status'] }
  ): Promise<LabSubmissionRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ submission: LabSubmissionRecord }>('/api/admin/lab-submissions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'lab_submissions', res.submission.id), res.submission);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `lab_submissions/${res.submission.id}`);
      }
    }
    return res.submission;
  },

  async updateLabSubmission(
    currentUser: UserProfile | null,
    subId: string,
    patch: { score?: number; status?: LabSubmissionRecord['status'] }
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/lab-submissions/${subId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'lab_submissions', subId), patch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `lab_submissions/${subId}`);
      }
    }
  },

  async deleteLabSubmission(currentUser: UserProfile | null, subId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/lab-submissions/${subId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'lab_submissions', subId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `lab_submissions/${subId}`);
      }
    }
  },

  async createAttendance(
    currentUser: UserProfile | null,
    input: { studentId: string; studentName: string; cohortId: string; date: string; status: AttendanceRecord['status'] }
  ): Promise<AttendanceRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ attendance: AttendanceRecord }>('/api/admin/attendance', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'cohort_attendance', res.attendance.id), res.attendance);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `cohort_attendance/${res.attendance.id}`);
      }
    }
    return res.attendance;
  },

  async updateAttendance(
    currentUser: UserProfile | null,
    attId: string,
    status: AttendanceRecord['status']
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/attendance/${attId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'cohort_attendance', attId), { status });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `cohort_attendance/${attId}`);
      }
    }
  },

  async deleteAttendance(currentUser: UserProfile | null, attId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/attendance/${attId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'cohort_attendance', attId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `cohort_attendance/${attId}`);
      }
    }
  },

  async listLabOps(currentUser: UserProfile | null): Promise<{
    assets: EquipmentAssetRecord[];
    logs: MaintenanceLogRecord[];
  }> {
    const res = await apiRequest<{ assets: EquipmentAssetRecord[]; logs: MaintenanceLogRecord[] }>('/api/admin/lab-ops');
    if (res.adminDbSynced) return res;
    if (canUseRootFirestoreFallback(currentUser)) {
      const [assets, logs] = await Promise.all([
        listFirestoreCollection<EquipmentAssetRecord>('equipment_assets'),
        listFirestoreCollection<MaintenanceLogRecord>('maintenance_logs'),
      ]);
      return { assets, logs };
    }
    return { assets: [], logs: [] };
  },

  async createEquipmentAsset(
    currentUser: UserProfile | null,
    input: { assetTag: string; name: string; category: EquipmentAssetRecord['category']; location?: string; status: EquipmentAssetRecord['status'] }
  ): Promise<EquipmentAssetRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ asset: EquipmentAssetRecord }>('/api/admin/equipment-assets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'equipment_assets', res.asset.id), res.asset);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `equipment_assets/${res.asset.id}`);
      }
    }
    return res.asset;
  },

  async updateEquipmentAssetStatus(
    currentUser: UserProfile | null,
    assetId: string,
    status: EquipmentAssetRecord['status']
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/equipment-assets/${assetId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'equipment_assets', assetId), { status, updatedAt: new Date().toISOString() });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `equipment_assets/${assetId}`);
      }
    }
  },

  async deleteEquipmentAsset(currentUser: UserProfile | null, assetId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/equipment-assets/${assetId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'equipment_assets', assetId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `equipment_assets/${assetId}`);
      }
    }
  },

  // -------------------------------------------------------------------------
  // SECURITY SETTINGS, PRIVACY REQUESTS & BILINGUAL CMS
  // -------------------------------------------------------------------------
  async saveSettings(
    currentUser: UserProfile | null,
    patch: Partial<PlatformSettings>
  ): Promise<PlatformSettings> {
    requireOnlineGovernance();
    const res = await apiRequest<{ settings: PlatformSettings; firestoreSynced?: boolean }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.firestoreSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'system_settings', 'platform'), res.settings);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'system_settings/platform');
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'PLATFORM_SETTINGS_UPDATED',
          target: 'system_settings/platform',
          reason: 'Updated platform security, AI, or privacy settings',
          status: 'SUCCESS',
        });
      }
    }
    return res.settings;
  },

  async resetSettings(currentUser: UserProfile | null): Promise<PlatformSettings> {
    requireOnlineGovernance();
    const res = await apiRequest<{ settings: PlatformSettings; firestoreSynced?: boolean }>('/api/admin/settings/reset', {
      method: 'POST',
    });
    const next = res.settings || DEFAULT_PLATFORM_SETTINGS;
    if (!res.firestoreSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'system_settings', 'platform'), next);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'system_settings/platform');
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'PLATFORM_SETTINGS_RESET',
          target: 'system_settings/platform',
          reason: 'Restored default platform security & AI policies',
          status: 'WARN',
        });
      }
    }
    return next;
  },

  async saveCms(
    currentUser: UserProfile | null,
    cms: Partial<LandingCmsConfig>
  ): Promise<LandingCmsConfig> {
    requireOnlineGovernance();
    const res = await apiRequest<{ cms: LandingCmsConfig; firestoreSynced?: boolean }>('/api/admin/cms', {
      method: 'PUT',
      body: JSON.stringify(cms),
    });
    const next = res.cms || DEFAULT_LANDING_CMS;
    if (!res.firestoreSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'site_config', 'landing'), next);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'site_config/landing');
      }
      if (currentUser) {
        await writeAppendOnlyAuditLog({
          actorUid: currentUser.id,
          actor: currentUser.email,
          actorRole: currentUser.role || 'system_admin',
          action: 'LANDING_CMS_UPDATED',
          target: 'site_config/landing',
          reason: 'Updated bilingual landing page CMS content',
          status: 'SUCCESS',
        });
      }
    }
    return next;
  },

  async listDataRequests(currentUser: UserProfile | null): Promise<DataRequestRecord[]> {
    const res = await apiRequest<{ requests: DataRequestRecord[] }>('/api/admin/data-requests');
    if (res.adminDbSynced !== false && res.requests.length) return res.requests;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<DataRequestRecord>('data_requests', 'requestedAt');
    }
    return res.requests || [];
  },

  async createDataRequest(
    currentUser: UserProfile | null,
    input: { subjectUid: string; subjectEmail?: string; requestType: 'export' | 'erasure'; notes?: string }
  ): Promise<DataRequestRecord> {
    requireOnlineGovernance();
    const res = await apiRequest<{ request: DataRequestRecord }>('/api/admin/data-requests', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await setDoc(doc(firestore, 'data_requests', res.request.id), res.request);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `data_requests/${res.request.id}`);
      }
    }
    return res.request;
  },

  async updateDataRequest(
    currentUser: UserProfile | null,
    reqId: string,
    patch: { status: DataRequestRecord['status']; notes?: string }
  ): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/data-requests/${reqId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await updateDoc(doc(firestore, 'data_requests', reqId), {
          status: patch.status,
          ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
          ...(patch.status === 'fulfilled'
            ? { fulfilledAt: new Date().toISOString(), fulfilledBy: currentUser?.email || 'system_admin' }
            : {}),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `data_requests/${reqId}`);
      }
    }
  },

  async deleteDataRequest(currentUser: UserProfile | null, reqId: string): Promise<void> {
    requireOnlineGovernance();
    const res = await apiRequest(`/api/admin/data-requests/${reqId}`, { method: 'DELETE' });
    if (!res.adminDbSynced && canUseRootFirestoreFallback(currentUser)) {
      try {
        await deleteDoc(doc(firestore, 'data_requests', reqId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `data_requests/${reqId}`);
      }
    }
  },

  async exportPortableSubjectBundle(
    currentUser: UserProfile | null,
    reqId: string,
    subjectUid: string
  ): Promise<Record<string, unknown>> {
    const res = await apiRequest<{ exportBundle?: Record<string, unknown> }>(
      `/api/admin/data-requests/${reqId}/export`,
      {
        method: 'POST',
        body: JSON.stringify({ subjectUid }),
      }
    );
    if (res.adminDbSynced && res.exportBundle) return res.exportBundle;
    if (!canUseRootFirestoreFallback(currentUser)) {
      throw new Error('Root System Admin permissions required to export subject bundle.');
    }

    const [userSnap, gradesSnap, subSnap, attSnap, certSnap, linkSnap] = await Promise.all([
      getDoc(doc(firestore, 'users', subjectUid)),
      getDocs(query(collection(firestore, 'grades'), where('studentId', '==', subjectUid))),
      getDocs(query(collection(firestore, 'lab_submissions'), where('studentId', '==', subjectUid))),
      getDocs(query(collection(firestore, 'cohort_attendance'), where('studentId', '==', subjectUid))),
      getDocs(query(collection(firestore, 'certificates'), where('studentId', '==', subjectUid))),
      getDocs(query(collection(firestore, 'guardian_links'), where('studentId', '==', subjectUid))),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      schemaVersion: '1.0',
      subjectUid,
      profile: userSnap.exists() ? userSnap.data() : null,
      grades: gradesSnap.docs.map((d) => d.data()),
      labSubmissions: subSnap.docs.map((d) => d.data()),
      cohortAttendance: attSnap.docs.map((d) => d.data()),
      certificates: certSnap.docs.map((d) => d.data()),
      guardianLinks: linkSnap.docs.map((d) => d.data()),
    };
  },

  // -------------------------------------------------------------------------
  // IMMUTABLE AUDIT LEDGER (READ-ONLY)
  // -------------------------------------------------------------------------
  async listAuditLogs(currentUser: UserProfile | null): Promise<AuditLogRecord[]> {
    const res = await apiRequest<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs');
    if (res.adminDbSynced !== false && res.logs.length) return res.logs;
    if (canUseRootFirestoreFallback(currentUser)) {
      return listFirestoreCollection<AuditLogRecord>('system_audit_logs', 'timestamp', 250);
    }
    return res.logs || [];
  },

  // -------------------------------------------------------------------------
  // IDEMPOTENT STARTER DATA SEEDER (HYBRID SERVER + ROOT FIRESTORE FALLBACK)
  // -------------------------------------------------------------------------
  async seedStarterData(currentUser: UserProfile | null): Promise<SeedStarterResult> {
    requireOnlineGovernance();
    const res = await apiRequest<{
      createdCounts: Record<string, number>;
      skippedCounts: Record<string, number>;
      totalCreated: number;
      totalSkipped: number;
      adminDbSynced: boolean;
      starterBundle?: {
        collections: Record<string, Array<{ id: string; data: Record<string, unknown> }>>;
      };
    }>('/api/admin/seed-starter', {
      method: 'POST',
    });

    if (res.adminDbSynced) {
      return {
        createdCounts: res.createdCounts || {},
        skippedCounts: res.skippedCounts || {},
        totalCreated: res.totalCreated ?? 0,
        totalSkipped: res.totalSkipped ?? 0,
        adminDbSynced: true,
      };
    }

    if (!canUseRootFirestoreFallback(currentUser) || !res.starterBundle?.collections) {
      throw new Error('Verified Root System Admin identity is required to seed live Firestore.');
    }

    const createdCounts: Record<string, number> = {};
    const skippedCounts: Record<string, number> = {};
    let totalCreated = 0;
    let totalSkipped = 0;

    for (const [colName, entries] of Object.entries(res.starterBundle.collections)) {
      createdCounts[colName] = 0;
      skippedCounts[colName] = 0;
      for (const entry of entries) {
        const ref = doc(firestore, colName, entry.id);
        let exists = false;
        try {
          const snap = await getDoc(ref);
          exists = snap.exists();
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `${colName}/${entry.id}`);
        }

        if (!exists) {
          try {
            await setDoc(ref, entry.data);
            createdCounts[colName] += 1;
            totalCreated += 1;
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, `${colName}/${entry.id}`);
          }
        } else {
          skippedCounts[colName] += 1;
          totalSkipped += 1;
        }
      }
    }

    if (currentUser) {
      await writeAppendOnlyAuditLog({
        actorUid: currentUser.id,
        actor: currentUser.email,
        actorRole: currentUser.role || 'system_admin',
        action: 'STARTER_DATA_SEEDED',
        target: 'firestore:governance-starter',
        reason: `Idempotent starter seed via Root Firestore (${totalCreated} created, ${totalSkipped} existing preserved)`,
        status: 'SUCCESS',
      });
    }

    return {
      createdCounts,
      skippedCounts,
      totalCreated,
      totalSkipped,
      adminDbSynced: true,
    };
  },
};
