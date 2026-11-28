import crypto from 'crypto';
import { ALL_ROLES, AccountStatus, ROLE_RANK, ServerUserRole } from '../types';
import { writeAuditLog } from './auditLogService';

export class RbacError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface RbacUserRecord {
  id: string;
  email: string;
  phoneNumber?: string | null;
  displayName?: string;
  role: ServerUserRole | null;
  status: AccountStatus;
  linkedStudentIds?: string[];
  enrolledTrack?: 'maintenance' | 'networking' | 'dual' | 'none';
  preferredLanguage?: 'en' | 'fr';
  orgName?: string;
  approvedBy?: string;
  approvedAt?: string;
  roleExpiresAt?: string | null;
  fallbackRole?: ServerUserRole | null;
  tempGrantReason?: string | null;
  guardianRecoveryRequestedAt?: string | null;
  twoFactorVerified?: boolean;
  completedLabs?: number;
  totalLabs?: number;
  certReadiness?: number;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface RbacAuthAdapter {
  setCustomUserClaims(uid: string, claims: Record<string, unknown>): Promise<void>;
  revokeRefreshTokens(uid: string): Promise<void>;
  deleteUser?: (uid: string) => Promise<void>;
}

export interface RbacStoreAdapter {
  getUser(uid: string): Promise<RbacUserRecord | null>;
  createUser?: (user: RbacUserRecord) => Promise<void>;
  updateUser(uid: string, data: Partial<RbacUserRecord> & Record<string, unknown>): Promise<void>;
  deleteUserDoc?: (uid: string) => Promise<void>;
  countActiveSystemAdmins(): Promise<number>;
  createGuardianLink(link: {
    id: string;
    guardianId: string;
    studentId: string;
    relationship: string;
    consentStatus: 'granted' | 'pending' | 'revoked';
    createdBy: string;
    createdAt: string;
  }): Promise<void>;
  getGuardianLink?: (linkId: string) => Promise<{
    id: string;
    guardianId: string;
    studentId: string;
    relationship?: string;
    consentStatus: 'granted' | 'pending' | 'revoked';
  } | null>;
  updateGuardianLink?: (linkId: string, patch: Record<string, unknown>) => Promise<void>;
  deleteGuardianLink?: (linkId: string) => Promise<void>;
  appendAudit(entry: Parameters<typeof writeAuditLog>[1]): Promise<unknown>;
  emitAlert?: (alert: {
    severity: 'critical' | 'high' | 'medium' | 'low';
    category: string;
    title: string;
    detail: string;
    actor: string;
    target: string;
  }) => Promise<unknown>;
}

export interface ChangeRoleParams {
  actorUid: string;
  actorEmail: string;
  actorRole: ServerUserRole;
  targetUid: string;
  newRole: ServerUserRole | null;
  newStatus?: AccountStatus;
  reason: string;
  roleExpiresAt?: string | null;
  fallbackRole?: ServerUserRole | null;
}

const ADMIN_MANAGEABLE_ROLES: Array<ServerUserRole | null> = [null, 'student', 'guardian'];

export function resolveExpiredRoleGrant(
  user: Pick<RbacUserRecord, 'role' | 'status' | 'roleExpiresAt' | 'fallbackRole'>,
  nowMs = Date.now()
): {
  expired: boolean;
  effectiveRole: ServerUserRole | null;
  expiredFromRole: ServerUserRole | null;
} {
  if (!user.roleExpiresAt || !user.role || user.role === 'system_admin') {
    return { expired: false, effectiveRole: user.role, expiredFromRole: null };
  }
  const expiresMs = Date.parse(user.roleExpiresAt);
  if (Number.isNaN(expiresMs) || expiresMs > nowMs) {
    return { expired: false, effectiveRole: user.role, expiredFromRole: null };
  }
  const fallback = user.fallbackRole && ALL_ROLES.includes(user.fallbackRole)
    ? user.fallbackRole
    : 'student';
  return {
    expired: true,
    effectiveRole: fallback,
    expiredFromRole: user.role,
  };
}

export async function executeRoleChange(
  authAdapter: RbacAuthAdapter,
  store: RbacStoreAdapter,
  params: ChangeRoleParams
): Promise<{
  targetUid: string;
  oldRole: ServerUserRole | null;
  newRole: ServerUserRole | null;
  newStatus: AccountStatus;
  tokensRevoked: boolean;
  roleExpiresAt?: string | null;
  fallbackRole?: ServerUserRole | null;
}> {
  const { actorUid, actorEmail, actorRole, targetUid, newRole, reason } = params;

  if (!targetUid || typeof targetUid !== 'string') {
    throw new RbacError(400, 'INVALID_TARGET', 'Target user ID is required.');
  }

  if (!reason || reason.trim().length < 3) {
    throw new RbacError(400, 'REASON_REQUIRED', 'An administrative reason (min 3 chars) is required for audit compliance.');
  }

  if (newRole !== null && !ALL_ROLES.includes(newRole)) {
    throw new RbacError(400, 'INVALID_ROLE', `Unsupported role: ${String(newRole)}`);
  }

  if (params.roleExpiresAt) {
    const expMs = Date.parse(params.roleExpiresAt);
    if (Number.isNaN(expMs) || expMs <= Date.now()) {
      throw new RbacError(400, 'INVALID_EXPIRY', 'Temporary role expiration timestamp must be in the future.');
    }
    if (newRole === 'system_admin') {
      throw new RbacError(400, 'TEMP_SYSADMIN_NOT_ALLOWED', 'Temporary grants cannot target system_admin.');
    }
  }

  // FR-13.4: Nobody can change their own role
  if (actorUid === targetUid) {
    await store.appendAudit({
      actorUid,
      actor: actorEmail,
      actorRole,
      action: 'ROLE_CHANGE_BLOCKED_SELF',
      target: targetUid,
      oldRole: actorRole,
      newRole: newRole ?? 'none',
      reason,
      status: 'DENIED',
    });
    if (store.emitAlert) {
      await store.emitAlert({
        severity: 'high',
        category: 'rbac_policy',
        title: 'Self Role Escalation Blocked',
        detail: `${actorEmail} attempted to modify their own role to ${newRole ?? 'none'}.`,
        actor: actorEmail,
        target: targetUid,
      });
    }
    throw new RbacError(403, 'SELF_ROLE_CHANGE_FORBIDDEN', 'Users cannot modify their own role or privileges.');
  }

  if (actorRole !== 'admin' && actorRole !== 'system_admin') {
    throw new RbacError(403, 'FORBIDDEN', 'Insufficient privileges to manage roles.');
  }

  const targetUser = await store.getUser(targetUid);
  if (!targetUser) {
    throw new RbacError(404, 'USER_NOT_FOUND', 'Target user profile does not exist.');
  }

  const oldRole = targetUser.role ?? null;
  const oldStatus = targetUser.status ?? 'pending';
  const nextStatus: AccountStatus = params.newStatus ?? (newRole ? 'active' : 'pending');

  if (actorRole === 'admin') {
    if (!ADMIN_MANAGEABLE_ROLES.includes(oldRole)) {
      await store.appendAudit({
        actorUid,
        actor: actorEmail,
        actorRole,
        action: 'ROLE_CHANGE_DENIED_STAFF_TARGET',
        target: targetUid,
        oldRole: oldRole ?? 'none',
        newRole: newRole ?? 'none',
        reason,
        status: 'DENIED',
      });
      throw new RbacError(
        403,
        'ADMIN_SCOPE_EXCEEDED',
        'Admins can only manage Student and Guardian accounts. Staff roles require a System Admin.'
      );
    }

    if (!ADMIN_MANAGEABLE_ROLES.includes(newRole)) {
      await store.appendAudit({
        actorUid,
        actor: actorEmail,
        actorRole,
        action: 'ROLE_ESCALATION_BLOCKED',
        target: targetUid,
        oldRole: oldRole ?? 'none',
        newRole: newRole ?? 'none',
        reason,
        status: 'DENIED',
      });
      if (store.emitAlert) {
        await store.emitAlert({
          severity: 'critical',
          category: 'privilege_escalation',
          title: 'Privilege Escalation Blocked',
          detail: `Admin ${actorEmail} attempted unauthorized escalation of ${targetUid} to ${newRole ?? 'none'}.`,
          actor: actorEmail,
          target: targetUid,
        });
      }
      throw new RbacError(
        403,
        'ADMIN_CANNOT_ASSIGN_PRIVILEGED_ROLE',
        'Admins cannot assign staff, Admin, or System Admin roles.'
      );
    }
  }

  // FR-13.5: At least two active System Admins must remain
  const isRemovingActiveSystemAdmin =
    oldRole === 'system_admin' &&
    oldStatus === 'active' &&
    (newRole !== 'system_admin' || nextStatus !== 'active');

  if (isRemovingActiveSystemAdmin) {
    const activeSysAdminCount = await store.countActiveSystemAdmins();
    if (activeSysAdminCount <= 2) {
      await store.appendAudit({
        actorUid,
        actor: actorEmail,
        actorRole,
        action: 'LAST_SYSADMIN_PROTECTION_TRIGGERED',
        target: targetUid,
        oldRole: oldRole ?? 'none',
        newRole: newRole ?? 'none',
        reason,
        status: 'DENIED',
      });
      if (store.emitAlert) {
        await store.emitAlert({
          severity: 'high',
          category: 'sysadmin_guard',
          title: 'Minimum-2 System Admin Guard Triggered',
          detail: `Blocked attempt by ${actorEmail} to demote/suspend ${targetUid} while <= 2 active System Admins remain.`,
          actor: actorEmail,
          target: targetUid,
        });
      }
      throw new RbacError(
        409,
        'MIN_SYSADMIN_INVARIANT',
        'Operation blocked: at least two active System Admins must remain on the platform.'
      );
    }
  }

  const normalizedExpiry = params.roleExpiresAt || null;
  const normalizedFallback =
    normalizedExpiry && params.fallbackRole && ALL_ROLES.includes(params.fallbackRole)
      ? params.fallbackRole
      : normalizedExpiry
      ? oldRole || 'student'
      : null;

  const claims: Record<string, unknown> = {
    role: newRole,
    status: nextStatus,
    linkedStudentIds: targetUser.linkedStudentIds ?? [],
    ...(normalizedExpiry ? { roleExpiresAt: normalizedExpiry, fallbackRole: normalizedFallback } : {}),
  };
  await authAdapter.setCustomUserClaims(targetUid, claims);

  await store.updateUser(targetUid, {
    role: newRole,
    status: nextStatus,
    approvedBy: actorUid,
    approvedAt: new Date().toISOString(),
    roleExpiresAt: normalizedExpiry,
    fallbackRole: normalizedFallback,
    tempGrantReason: normalizedExpiry ? reason.trim() : null,
  });

  const oldRank = oldRole ? ROLE_RANK[oldRole] : 0;
  const newRank = newRole ? ROLE_RANK[newRole] : 0;
  const shouldRevokeTokens =
    newRank < oldRank || nextStatus === 'suspended' || (oldStatus === 'active' && nextStatus !== 'active');

  if (shouldRevokeTokens) {
    await authAdapter.revokeRefreshTokens(targetUid);
  }

  await store.appendAudit({
    actorUid,
    actor: actorEmail,
    actorRole,
    action: normalizedExpiry
      ? 'TEMP_ROLE_GRANTED'
      : nextStatus === 'suspended'
      ? 'ACCOUNT_SUSPENDED'
      : oldRole === null
      ? 'USER_APPROVED'
      : 'ROLE_CHANGED',
    target: targetUid,
    oldRole: oldRole ?? 'none',
    newRole: newRole ?? 'none',
    reason: reason.trim(),
    status: 'SUCCESS',
    metadata: {
      oldStatus,
      newStatus: nextStatus,
      tokensRevoked: shouldRevokeTokens,
      roleExpiresAt: normalizedExpiry,
      fallbackRole: normalizedFallback,
    },
  });

  if ((newRole === 'admin' || newRole === 'system_admin') && newRole !== oldRole && store.emitAlert) {
    await store.emitAlert({
      severity: newRole === 'system_admin' ? 'critical' : 'high',
      category: 'privileged_grant',
      title: `Privileged Role Assigned (${newRole})`,
      detail: `${actorEmail} assigned ${newRole} to ${targetUser.email || targetUid}. Reason: ${reason.trim()}`,
      actor: actorEmail,
      target: targetUid,
    });
  }

  return {
    targetUid,
    oldRole,
    newRole,
    newStatus: nextStatus,
    tokensRevoked: shouldRevokeTokens,
    roleExpiresAt: normalizedExpiry,
    fallbackRole: normalizedFallback,
  };
}

export async function executeCreateUser(
  authAdapter: RbacAuthAdapter,
  store: RbacStoreAdapter,
  params: {
    actorUid: string;
    actorEmail: string;
    actorRole: ServerUserRole;
    email: string;
    displayName: string;
    role: ServerUserRole;
    status?: AccountStatus;
    enrolledTrack?: 'maintenance' | 'networking' | 'dual' | 'none';
    preferredLanguage?: 'en' | 'fr';
    orgName?: string;
    reason?: string;
  }
): Promise<RbacUserRecord> {
  if (params.actorRole !== 'system_admin' && params.actorRole !== 'admin') {
    throw new RbacError(403, 'FORBIDDEN', 'Only Admin or System Admin can provision accounts.');
  }
  if (params.actorRole === 'admin' && params.role !== 'student' && params.role !== 'guardian') {
    throw new RbacError(403, 'ADMIN_SCOPE_EXCEEDED', 'Admins can only create student or guardian accounts.');
  }
  if (!ALL_ROLES.includes(params.role)) {
    throw new RbacError(400, 'INVALID_ROLE', 'Unsupported role.');
  }
  if (!store.createUser) {
    throw new RbacError(500, 'STORE_UNSUPPORTED', 'User creation adapter unavailable.');
  }

  const nowIso = new Date().toISOString();
  const uid = `usr-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const status: AccountStatus = params.status || 'active';

  const record: RbacUserRecord = {
    id: uid,
    email: params.email.trim().toLowerCase(),
    displayName: params.displayName.trim().slice(0, 120),
    role: params.role,
    status,
    enrolledTrack: params.enrolledTrack || 'dual',
    preferredLanguage: params.preferredLanguage === 'fr' ? 'fr' : 'en',
    ...(params.orgName ? { orgName: params.orgName.trim().slice(0, 160) } : {}),
    linkedStudentIds: [],
    completedLabs: 0,
    totalLabs: 28,
    certReadiness: 0,
    approvedBy: params.actorUid,
    approvedAt: nowIso,
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };

  await store.createUser(record);
  await authAdapter.setCustomUserClaims(uid, {
    role: record.role,
    status: record.status,
    linkedStudentIds: [],
  });

  await store.appendAudit({
    actorUid: params.actorUid,
    actor: params.actorEmail,
    actorRole: params.actorRole,
    action: 'USER_PROVISIONED',
    target: uid,
    oldRole: 'none',
    newRole: record.role ?? 'none',
    reason: params.reason?.trim() || `Manual provisioning (${record.email})`,
    status: 'SUCCESS',
  });

  return record;
}

export interface BulkCsvStudentRow {
  email: string;
  displayName: string;
  track?: string;
  preferredLanguage?: string;
  orgName?: string;
}

export async function executeBulkImportStudents(
  authAdapter: RbacAuthAdapter,
  store: RbacStoreAdapter,
  params: {
    actorUid: string;
    actorEmail: string;
    actorRole: ServerUserRole;
    rows: BulkCsvStudentRow[];
  }
): Promise<{ imported: RbacUserRecord[]; rejected: Array<{ index: number; email: string; error: string }> }> {
  if (params.actorRole !== 'system_admin' && params.actorRole !== 'admin') {
    throw new RbacError(403, 'FORBIDDEN', 'Only Admin or System Admin can import student cohorts.');
  }
  if (!Array.isArray(params.rows) || params.rows.length === 0) {
    throw new RbacError(400, 'EMPTY_IMPORT', 'At least one student row is required.');
  }
  if (params.rows.length > 100) {
    throw new RbacError(400, 'BATCH_TOO_LARGE', 'Maximum 100 students per CSV import batch.');
  }

  const imported: RbacUserRecord[] = [];
  const rejected: Array<{ index: number; email: string; error: string }> = [];
  const seenEmails = new Set<string>();

  for (let i = 0; i < params.rows.length; i += 1) {
    const row = params.rows[i];
    const email = String(row?.email || '').trim().toLowerCase();
    const displayName = String(row?.displayName || '').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      rejected.push({ index: i + 1, email, error: 'Invalid or missing email address' });
      continue;
    }
    if (!displayName || displayName.length < 2) {
      rejected.push({ index: i + 1, email, error: 'Display name (min 2 chars) required' });
      continue;
    }
    if (seenEmails.has(email)) {
      rejected.push({ index: i + 1, email, error: 'Duplicate email in CSV batch' });
      continue;
    }
    seenEmails.add(email);

    const track =
      row.track === 'maintenance' || row.track === 'networking' || row.track === 'dual' || row.track === 'none'
        ? row.track
        : 'dual';
    const lang = row.preferredLanguage === 'fr' ? 'fr' : 'en';

    const created = await executeCreateUser(authAdapter, store, {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      email,
      displayName,
      role: 'student',
      status: 'active',
      enrolledTrack: track,
      preferredLanguage: lang,
      orgName: row.orgName,
      reason: 'Bulk CSV Student Import',
    });
    imported.push(created);
  }

  await store.appendAudit({
    actorUid: params.actorUid,
    actor: params.actorEmail,
    actorRole: params.actorRole,
    action: 'BULK_CSV_IMPORT',
    target: `students:${imported.length}`,
    reason: `Imported ${imported.length} students (${rejected.length} rejected)`,
    status: 'SUCCESS',
  });

  if (store.emitAlert && imported.length >= 10) {
    await store.emitAlert({
      severity: 'medium',
      category: 'bulk_operation',
      title: `Bulk Student Import (${imported.length} accounts)`,
      detail: `${params.actorEmail} provisioned ${imported.length} student accounts via CSV import.`,
      actor: params.actorEmail,
      target: `batch:${imported.length}`,
    });
  }

  return { imported, rejected };
}

export async function executePermanentDeleteUser(
  authAdapter: RbacAuthAdapter,
  store: RbacStoreAdapter,
  params: {
    actorUid: string;
    actorEmail: string;
    actorRole: ServerUserRole;
    targetUid: string;
    confirmUid: string;
    reason: string;
  }
): Promise<{ deletedUid: string }> {
  const { actorUid, actorEmail, actorRole, targetUid, confirmUid, reason } = params;

  if (actorRole !== 'system_admin') {
    throw new RbacError(403, 'FORBIDDEN', 'Only System Administrators can permanently delete accounts.');
  }
  if (actorUid === targetUid) {
    throw new RbacError(403, 'SELF_DELETE_FORBIDDEN', 'You cannot permanently delete your own active account.');
  }
  if (!confirmUid || confirmUid.trim() !== targetUid) {
    throw new RbacError(400, 'UID_CONFIRMATION_MISMATCH', 'Typed UID confirmation does not match target user UID.');
  }
  if (!reason || reason.trim().length < 5) {
    throw new RbacError(400, 'REASON_REQUIRED', 'A formal deletion reason (min 5 chars) is required.');
  }

  const targetUser = await store.getUser(targetUid);
  if (!targetUser) {
    throw new RbacError(404, 'USER_NOT_FOUND', 'Target user does not exist.');
  }

  if (targetUser.role === 'system_admin' && targetUser.status === 'active') {
    const activeCount = await store.countActiveSystemAdmins();
    if (activeCount <= 2) {
      await store.appendAudit({
        actorUid,
        actor: actorEmail,
        actorRole,
        action: 'LAST_SYSADMIN_DELETE_BLOCKED',
        target: targetUid,
        oldRole: targetUser.role,
        newRole: 'deleted',
        reason,
        status: 'DENIED',
      });
      throw new RbacError(
        409,
        'MIN_SYSADMIN_INVARIANT',
        'Deletion blocked: at least two active System Admins must remain on the platform.'
      );
    }
  }

  try {
    await authAdapter.revokeRefreshTokens(targetUid);
  } catch {
    // Non-fatal if seeded/offline doc has no Auth user
  }
  if (authAdapter.deleteUser) {
    try {
      await authAdapter.deleteUser(targetUid);
    } catch {
      // Non-fatal if seeded doc has no Auth identity
    }
  }
  if (store.deleteUserDoc) {
    await store.deleteUserDoc(targetUid);
  }

  await store.appendAudit({
    actorUid,
    actor: actorEmail,
    actorRole,
    action: 'USER_PERMANENTLY_DELETED',
    target: targetUid,
    oldRole: targetUser.role ?? 'pending',
    newRole: 'deleted',
    reason: reason.trim(),
    status: 'WARN',
  });

  if (store.emitAlert) {
    await store.emitAlert({
      severity: 'critical',
      category: 'account_deletion',
      title: `Account Permanently Deleted (${targetUser.email || targetUid})`,
      detail: `${actorEmail} permanently deleted user ${targetUid}. Reason: ${reason.trim()}`,
      actor: actorEmail,
      target: targetUid,
    });
  }

  return { deletedUid: targetUid };
}

export async function executeLinkGuardian(
  authAdapter: RbacAuthAdapter,
  store: RbacStoreAdapter,
  params: {
    actorUid: string;
    actorEmail: string;
    actorRole: ServerUserRole;
    guardianUid: string;
    studentUid: string;
    relationship: string;
  }
): Promise<{ linkId: string; linkedStudentIds: string[] }> {
  const { actorUid, actorEmail, actorRole, guardianUid, studentUid, relationship } = params;

  if (actorRole !== 'admin' && actorRole !== 'system_admin') {
    throw new RbacError(403, 'FORBIDDEN', 'Only Admins or System Admins can link guardians.');
  }

  const guardian = await store.getUser(guardianUid);
  const student = await store.getUser(studentUid);

  if (!guardian || guardian.role !== 'guardian') {
    throw new RbacError(400, 'INVALID_GUARDIAN', 'Target guardian user must exist and hold the guardian role.');
  }
  if (!student || student.role !== 'student') {
    throw new RbacError(400, 'INVALID_STUDENT', 'Target student user must exist and hold the student role.');
  }

  const existingIds = Array.isArray(guardian.linkedStudentIds) ? guardian.linkedStudentIds : [];
  const nextLinkedIds = Array.from(new Set([...existingIds, studentUid])).slice(0, 10);
  const linkId = `gl-${guardianUid.slice(0, 16)}-${studentUid.slice(0, 16)}`;
  const nowIso = new Date().toISOString();

  await store.createGuardianLink({
    id: linkId,
    guardianId: guardianUid,
    studentId: studentUid,
    relationship: relationship || 'Parent / Sponsor',
    consentStatus: 'granted',
    createdBy: actorUid,
    createdAt: nowIso,
  });

  await store.updateUser(guardianUid, { linkedStudentIds: nextLinkedIds });
  await authAdapter.setCustomUserClaims(guardianUid, {
    role: guardian.role,
    status: guardian.status,
    linkedStudentIds: nextLinkedIds,
  });

  await store.appendAudit({
    actorUid,
    actor: actorEmail,
    actorRole,
    action: 'GUARDIAN_LINKED',
    target: `${guardianUid}->${studentUid}`,
    reason: `Linked guardian to student (${relationship || 'Parent / Sponsor'})`,
    status: 'SUCCESS',
  });

  return { linkId, linkedStudentIds: nextLinkedIds };
}

export async function executeUpdateGuardianLink(
  authAdapter: RbacAuthAdapter,
  store: RbacStoreAdapter,
  params: {
    actorUid: string;
    actorEmail: string;
    actorRole: ServerUserRole;
    linkId: string;
    consentStatus?: 'granted' | 'pending' | 'revoked';
    relationship?: string;
  }
): Promise<void> {
  if (params.actorRole !== 'admin' && params.actorRole !== 'system_admin') {
    throw new RbacError(403, 'FORBIDDEN', 'Only Admins or System Admins can update guardian links.');
  }
  if (!store.getGuardianLink || !store.updateGuardianLink) {
    throw new RbacError(500, 'STORE_UNSUPPORTED', 'Guardian link update unavailable.');
  }
  const link = await store.getGuardianLink(params.linkId);
  if (!link) {
    throw new RbacError(404, 'LINK_NOT_FOUND', 'Guardian link not found.');
  }

  const nextConsent = params.consentStatus || link.consentStatus;
  await store.updateGuardianLink(params.linkId, {
    consentStatus: nextConsent,
    ...(params.relationship ? { relationship: params.relationship.trim().slice(0, 64) } : {}),
  });

  const guardian = await store.getUser(link.guardianId);
  if (guardian) {
    const existingIds = Array.isArray(guardian.linkedStudentIds) ? guardian.linkedStudentIds : [];
    const nextIds =
      nextConsent === 'revoked'
        ? existingIds.filter((id) => id !== link.studentId)
        : Array.from(new Set([...existingIds, link.studentId])).slice(0, 10);
    await store.updateUser(link.guardianId, { linkedStudentIds: nextIds });
    await authAdapter.setCustomUserClaims(link.guardianId, {
      role: guardian.role,
      status: guardian.status,
      linkedStudentIds: nextIds,
    });
  }

  await store.appendAudit({
    actorUid: params.actorUid,
    actor: params.actorEmail,
    actorRole: params.actorRole,
    action: 'GUARDIAN_LINK_UPDATED',
    target: params.linkId,
    reason: `Consent set to ${nextConsent}`,
    status: 'SUCCESS',
  });
}

export async function executeDeleteGuardianLink(
  authAdapter: RbacAuthAdapter,
  store: RbacStoreAdapter,
  params: {
    actorUid: string;
    actorEmail: string;
    actorRole: ServerUserRole;
    linkId: string;
  }
): Promise<void> {
  if (params.actorRole !== 'admin' && params.actorRole !== 'system_admin') {
    throw new RbacError(403, 'FORBIDDEN', 'Only Admins or System Admins can unlink guardians.');
  }
  if (!store.getGuardianLink || !store.deleteGuardianLink) {
    throw new RbacError(500, 'STORE_UNSUPPORTED', 'Guardian link deletion unavailable.');
  }
  const link = await store.getGuardianLink(params.linkId);
  if (!link) {
    throw new RbacError(404, 'LINK_NOT_FOUND', 'Guardian link not found.');
  }

  await store.deleteGuardianLink(params.linkId);

  const guardian = await store.getUser(link.guardianId);
  if (guardian) {
    const nextIds = (guardian.linkedStudentIds || []).filter((id) => id !== link.studentId);
    await store.updateUser(link.guardianId, { linkedStudentIds: nextIds });
    await authAdapter.setCustomUserClaims(link.guardianId, {
      role: guardian.role,
      status: guardian.status,
      linkedStudentIds: nextIds,
    });
  }

  await store.appendAudit({
    actorUid: params.actorUid,
    actor: params.actorEmail,
    actorRole: params.actorRole,
    action: 'GUARDIAN_UNLINKED',
    target: `${link.guardianId}->${link.studentId}`,
    reason: 'Removed guardian link',
    status: 'WARN',
  });
}
