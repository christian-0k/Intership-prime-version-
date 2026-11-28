import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  OFFLINE_TTL_MS,
  OfflineCourseSummaryPack,
  OfflineLabDefinition,
} from '../../shared/offlineLabs';
import type { UserProfile } from '../types/auth';
import {
  EncryptedPayload,
  decryptJson,
  encryptJson,
  generateAesGcmJwk,
} from './offlineCrypto';

export const OFFLINE_BUDGET_BYTES = 150 * 1024 * 1024; // 150 MB hard cap
export const OFFLINE_QUOTA_WARN_RATIO = 0.8; // 80% warning threshold (120 MB)
export const LAST_ACTIVE_SESSION_SCOPE = '__last_active__';

export type SyncItemType =
  | 'lab_attempt'
  | 'hardware_3d'
  | 'quiz_attempt'
  | 'course_progress'
  | 'profile_update'
  | 'instructor_grade'
  | 'instructor_attendance'
  | 'instructor_lab_draft'
  | 'lab_equipment_update'
  | 'lab_maintenance_log'
  | 'lab_spares_adjust'
  | 'org_seat_action'
  | 'guardian_ack'
  | 'public_inquiry'
  | 'flashcard_review'
  | 'study_plan_step';

export type SyncItemStatus = 'pending_sync' | 'syncing' | 'synced' | 'failed' | 'conflict';

export interface ServerConflictDetail {
  canonicalVersion?: string;
  serverTimestamp?: string;
  reason?: string;
  serverSummary?: Record<string, unknown>;
}

export interface QueuedLabAttemptData {
  attemptId: string;
  labId: string;
  labTitle: string;
  contentVersion: string;
  authoredYamlContent?: string;
  commands: string[];
  actions: string[];
  pinOrder: string[];
  localScore: number;
  maxScore: number;
  passed: boolean;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedQuizAttemptData {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  score: number;
  maxScore: number;
  answers: number[];
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedCourseProgressData {
  attemptId: string;
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  completed: boolean;
  noteText?: string;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedProfileUpdateData {
  attemptId: string;
  displayName?: string;
  enrolledTrack?: string;
  preferredLanguage?: 'en' | 'fr';
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedInstructorGradeData {
  attemptId: string;
  submissionId: string;
  studentId: string;
  studentName: string;
  labTitle: string;
  score: number;
  action: 'grade_sign' | 'intervention';
  note?: string;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedInstructorAttendanceData {
  attemptId: string;
  cohortId: string;
  studentId: string;
  studentName: string;
  date: string;
  status: 'present' | 'late' | 'excused' | 'absent';
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedInstructorLabDraftData {
  attemptId: string;
  labDraftId: string;
  yamlContent: string;
  title: string;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedLabEquipmentUpdateData {
  attemptId: string;
  assetId: string;
  assetName: string;
  status: 'online' | 'faulty' | 'maintenance' | 'standby';
  bay?: string;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedLabMaintenanceLogData {
  attemptId: string;
  logId: string;
  assetId: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'investigating' | 'resolved';
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedLabSparesAdjustData {
  attemptId: string;
  action: 'restock_sku' | 'approve_po';
  targetId: string;
  sku?: string;
  itemName: string;
  quantityDelta?: number;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedOrgSeatActionData {
  attemptId: string;
  action: 'invite' | 'revoke';
  memberId: string;
  email: string;
  roleLabel?: string;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedGuardianAckData {
  attemptId: string;
  action: 'update_rules' | 'test_dispatch';
  emailAlerts: boolean;
  smsAlerts: boolean;
  webhookAlerts: boolean;
  attFloor: number;
  failThreshold: number;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedPublicInquiryData {
  attemptId: string;
  inquiryType: 'enrollment' | 'enterprise_demo';
  fullName: string;
  email: string;
  track: string;
  experienceLevel?: string;
  companyName?: string;
  teamSize?: number;
  estimatedMonthlyUsd?: number;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedHardware3dData {
  attemptId: string;
  scenarioId: string;
  assemblyId: string;
  actions: Array<{
    stepId?: string;
    toolUsed: string;
    partId: string;
    elapsedMs?: number;
  }>;
  localScore: number;
  passed: boolean;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedFlashcardReviewData {
  attemptId: string;
  cardId: string;
  quality: 0 | 1 | 2 | 3;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  nextReviewAt: string;
  lastReviewedAt: string;
  reviewCount: number;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export interface QueuedStudyPlanStepData {
  attemptId: string;
  planId: string;
  stepId: string;
  completed: boolean;
  clientTimestamp: string;
  deviceId: string;
  payloadDigest: string;
}

export type QueuedActionPayload =
  | QueuedLabAttemptData
  | QueuedHardware3dData
  | QueuedQuizAttemptData
  | QueuedCourseProgressData
  | QueuedProfileUpdateData
  | QueuedInstructorGradeData
  | QueuedInstructorAttendanceData
  | QueuedInstructorLabDraftData
  | QueuedLabEquipmentUpdateData
  | QueuedLabMaintenanceLogData
  | QueuedLabSparesAdjustData
  | QueuedOrgSeatActionData
  | QueuedGuardianAckData
  | QueuedPublicInquiryData
  | QueuedFlashcardReviewData
  | QueuedStudyPlanStepData;

export interface StoredKeyRecord {
  scope: string;
  keyJwk: JsonWebKey | null;
  createdAt: number;
  expiresAt: number;
}

export interface StoredLabPackRecord {
  storageKey: string;
  scope: string;
  labId: string;
  contentVersion: string;
  downloadedAt: number;
  expiresAt: number;
  byteSize: number;
  encrypted: EncryptedPayload;
}

export interface StoredCoursePackRecord {
  storageKey: string;
  scope: string;
  courseId: string;
  contentVersion: string;
  downloadedAt: number;
  expiresAt: number;
  byteSize: number;
  encrypted: EncryptedPayload;
}

export interface StoredSessionVaultRecord {
  scope: string;
  savedAt: number;
  expiresAt: number;
  encrypted: EncryptedPayload;
}

export interface StoredPageSnapshotRecord {
  storageKey: string;
  scope: string;
  routeKey: string;
  path: string;
  title: string;
  cachedAt: number;
  expiresAt: number;
  byteSize: number;
  encrypted: EncryptedPayload;
}

export interface StoredLessonNoteRecord {
  storageKey: string;
  scope: string;
  lessonId: string;
  courseId: string;
  updatedAt: number;
  expiresAt: number;
  byteSize: number;
  encrypted: EncryptedPayload;
}

export interface SyncQueueMetadataRecord {
  id: string;
  scope: string;
  type: SyncItemType;
  status: SyncItemStatus;
  targetId: string;
  title: string;
  contentVersion: string;
  localScore?: number;
  maxScore?: number;
  officialScore?: number;
  passed?: boolean;
  serverMessage?: string;
  serverConflict?: ServerConflictDetail;
  retryCount: number;
  nextRetryAt: number;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  byteSize: number;
  encrypted: EncryptedPayload;
}

export interface OfflineMetaRecord {
  scope: string;
  deviceId: string;
  lastVersionCheckAt: number | null;
  latestManifestVersion: string | null;
  outdatedLabIds: string[];
}

interface NetMentorOfflineSchema extends DBSchema {
  keystore: {
    key: string;
    value: StoredKeyRecord;
  };
  lab_packs: {
    key: string;
    value: StoredLabPackRecord;
    indexes: { 'by-scope': string };
  };
  course_packs: {
    key: string;
    value: StoredCoursePackRecord;
    indexes: { 'by-scope': string };
  };
  sync_queue: {
    key: string;
    value: SyncQueueMetadataRecord;
    indexes: { 'by-scope': string };
  };
  offline_meta: {
    key: string;
    value: OfflineMetaRecord;
  };
  session_vault: {
    key: string;
    value: StoredSessionVaultRecord;
  };
  page_snapshots: {
    key: string;
    value: StoredPageSnapshotRecord;
    indexes: { 'by-scope': string };
  };
  lesson_notes: {
    key: string;
    value: StoredLessonNoteRecord;
    indexes: { 'by-scope': string };
  };
}

const DB_NAME = 'netmentor_offline_v1';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<NetMentorOfflineSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<NetMentorOfflineSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<NetMentorOfflineSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('keystore')) {
          db.createObjectStore('keystore', { keyPath: 'scope' });
        }
        if (!db.objectStoreNames.contains('lab_packs')) {
          const store = db.createObjectStore('lab_packs', { keyPath: 'storageKey' });
          store.createIndex('by-scope', 'scope');
        }
        if (!db.objectStoreNames.contains('course_packs')) {
          const store = db.createObjectStore('course_packs', { keyPath: 'storageKey' });
          store.createIndex('by-scope', 'scope');
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const store = db.createObjectStore('sync_queue', { keyPath: 'id' });
          store.createIndex('by-scope', 'scope');
        }
        if (!db.objectStoreNames.contains('offline_meta')) {
          db.createObjectStore('offline_meta', { keyPath: 'scope' });
        }
        if (!db.objectStoreNames.contains('session_vault')) {
          db.createObjectStore('session_vault', { keyPath: 'scope' });
        }
        if (!db.objectStoreNames.contains('page_snapshots')) {
          const store = db.createObjectStore('page_snapshots', { keyPath: 'storageKey' });
          store.createIndex('by-scope', 'scope');
        }
        if (!db.objectStoreNames.contains('lesson_notes')) {
          const store = db.createObjectStore('lesson_notes', { keyPath: 'storageKey' });
          store.createIndex('by-scope', 'scope');
        }
      },
    });
  }
  return dbPromise;
}

function estimatePayloadBytes(encrypted: EncryptedPayload): number {
  return new TextEncoder().encode(JSON.stringify(encrypted)).length;
}

async function getScopeUsageBytes(scope: string): Promise<number> {
  const db = await getDb();
  const [labs, courses, queue, snapshots, notes] = await Promise.all([
    db.getAllFromIndex('lab_packs', 'by-scope', scope),
    db.getAllFromIndex('course_packs', 'by-scope', scope),
    db.getAllFromIndex('sync_queue', 'by-scope', scope),
    db.getAllFromIndex('page_snapshots', 'by-scope', scope),
    db.getAllFromIndex('lesson_notes', 'by-scope', scope),
  ]);
  const sum = (items: Array<{ byteSize?: number }>) =>
    items.reduce((acc, item) => acc + Number(item.byteSize || 0), 0);
  return sum(labs) + sum(courses) + sum(queue) + sum(snapshots) + sum(notes);
}

/**
 * Enforces the 150 MB offline storage budget by evicting oldest cached page snapshots first.
 * Sync queue mutations and lesson notes are never evicted automatically.
 */
async function ensureStorageBudget(
  scope: string,
  incomingBytes: number,
  excludeSnapshotKey?: string
): Promise<boolean> {
  const db = await getDb();
  let currentBytes = await getScopeUsageBytes(scope);

  if (excludeSnapshotKey) {
    const existing = await db.get('page_snapshots', excludeSnapshotKey);
    if (existing) {
      currentBytes = Math.max(0, currentBytes - existing.byteSize);
    }
  }

  if (currentBytes + incomingBytes <= OFFLINE_BUDGET_BYTES) {
    return true;
  }

  const snapshots = (await db.getAllFromIndex('page_snapshots', 'by-scope', scope))
    .filter((s) => s.storageKey !== excludeSnapshotKey)
    .sort((a, b) => a.cachedAt - b.cachedAt);

  for (const snap of snapshots) {
    await db.delete('page_snapshots', snap.storageKey);
    currentBytes = Math.max(0, currentBytes - snap.byteSize);
    if (currentBytes + incomingBytes <= OFFLINE_BUDGET_BYTES) {
      return true;
    }
  }

  return currentBytes + incomingBytes <= OFFLINE_BUDGET_BYTES;
}

export async function getOrCreateScopeKey(scope: string): Promise<StoredKeyRecord> {
  const db = await getDb();
  const existing = await db.get('keystore', scope);
  const now = Date.now();

  if (existing && existing.expiresAt > now) {
    return existing;
  }

  if (existing && existing.expiresAt <= now) {
    await clearScopeOfflineData(scope);
  }

  const record: StoredKeyRecord = {
    scope,
    keyJwk: await generateAesGcmJwk(),
    createdAt: now,
    expiresAt: now + OFFLINE_TTL_MS,
  };
  await db.put('keystore', record);
  return record;
}

export async function getOrCreateDeviceId(scope: string): Promise<string> {
  const db = await getDb();
  const meta = await db.get('offline_meta', scope);
  if (meta?.deviceId) return meta.deviceId;

  const deviceId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await db.put('offline_meta', {
    scope,
    deviceId,
    lastVersionCheckAt: null,
    latestManifestVersion: null,
    outdatedLabIds: [],
  });
  return deviceId;
}

export async function getOfflineMeta(scope: string): Promise<OfflineMetaRecord> {
  const db = await getDb();
  const existing = await db.get('offline_meta', scope);
  if (existing) return existing;

  const deviceId = await getOrCreateDeviceId(scope);
  return {
    scope,
    deviceId,
    lastVersionCheckAt: null,
    latestManifestVersion: null,
    outdatedLabIds: [],
  };
}

export async function updateOfflineMeta(
  scope: string,
  patch: Partial<Omit<OfflineMetaRecord, 'scope'>>
): Promise<OfflineMetaRecord> {
  const db = await getDb();
  const current = await getOfflineMeta(scope);
  const next: OfflineMetaRecord = { ...current, ...patch, scope };
  await db.put('offline_meta', next);
  return next;
}

// =========================================================================
// ENCRYPTED SESSION VAULT (Offline protected-portal resume + 2FA state)
// =========================================================================

export async function saveEncryptedSessionProfile(
  scope: string,
  profile: UserProfile,
  ttlMs: number = OFFLINE_TTL_MS
): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  const expiresAt = now + Math.max(60_000, ttlMs);

  const scopeKey = await getOrCreateScopeKey(scope);
  const encryptedProfile = await encryptJson(profile, scopeKey.keyJwk);
  await db.put('session_vault', {
    scope,
    savedAt: now,
    expiresAt,
    encrypted: encryptedProfile,
  });

  // Store encrypted pointer for cold offline reloads before Firebase resolves currentUser
  const pointerKey = await getOrCreateScopeKey(LAST_ACTIVE_SESSION_SCOPE);
  const encryptedPointer = await encryptJson(
    { scope, uid: profile.id, updatedAt: now },
    pointerKey.keyJwk
  );
  await db.put('session_vault', {
    scope: LAST_ACTIVE_SESSION_SCOPE,
    savedAt: now,
    expiresAt,
    encrypted: encryptedPointer,
  });
}

export async function loadEncryptedSessionProfile(
  preferredScope?: string | null
): Promise<UserProfile | null> {
  const db = await getDb();
  const now = Date.now();

  let targetScope = preferredScope && preferredScope.trim() ? preferredScope.trim() : null;
  if (!targetScope) {
    const pointerRec = await db.get('session_vault', LAST_ACTIVE_SESSION_SCOPE);
    if (!pointerRec || pointerRec.expiresAt <= now) {
      if (pointerRec) await db.delete('session_vault', LAST_ACTIVE_SESSION_SCOPE);
      return null;
    }
    try {
      const pointerKey = await getOrCreateScopeKey(LAST_ACTIVE_SESSION_SCOPE);
      const pointer = await decryptJson<{ scope: string }>(pointerRec.encrypted, pointerKey.keyJwk);
      targetScope = pointer.scope;
    } catch {
      await db.delete('session_vault', LAST_ACTIVE_SESSION_SCOPE);
      return null;
    }
  }

  if (!targetScope) return null;
  const vaultRec = await db.get('session_vault', targetScope);
  if (!vaultRec || vaultRec.expiresAt <= now) {
    if (vaultRec) await db.delete('session_vault', targetScope);
    return null;
  }

  try {
    const scopeKey = await getOrCreateScopeKey(targetScope);
    return await decryptJson<UserProfile>(vaultRec.encrypted, scopeKey.keyJwk);
  } catch {
    await db.delete('session_vault', targetScope);
    return null;
  }
}

export async function clearEncryptedSessionProfile(scope?: string | null): Promise<void> {
  const db = await getDb();
  if (scope) {
    await db.delete('session_vault', scope);
  }
  await db.delete('session_vault', LAST_ACTIVE_SESSION_SCOPE);
}

// =========================================================================
// VISITED PAGE AUTO-CACHE (AES-GCM Encrypted + 150 MB Budget Eviction)
// =========================================================================

export interface DecryptedPageSnapshot<T = unknown> {
  routeKey: string;
  path: string;
  title: string;
  cachedAt: number;
  expiresAt: number;
  byteSize: number;
  data: T;
}

export async function savePageSnapshot<T = unknown>(
  scope: string,
  input: { routeKey: string; path: string; title: string; data: T }
): Promise<DecryptedPageSnapshot<T>> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const now = Date.now();
  const encrypted = await encryptJson(input.data, keyRec.keyJwk);
  const byteSize = estimatePayloadBytes(encrypted);
  const storageKey = `${scope}::${input.routeKey}`;

  const withinBudget = await ensureStorageBudget(scope, byteSize, storageKey);
  if (!withinBudget) {
    throw new Error('150 MB offline storage budget reached. Remove cached packs or pages in Download Manager.');
  }

  const expiresAt = now + OFFLINE_TTL_MS;
  await db.put('page_snapshots', {
    storageKey,
    scope,
    routeKey: input.routeKey,
    path: input.path,
    title: input.title,
    cachedAt: now,
    expiresAt,
    byteSize,
    encrypted,
  });

  return {
    routeKey: input.routeKey,
    path: input.path,
    title: input.title,
    cachedAt: now,
    expiresAt,
    byteSize,
    data: input.data,
  };
}

export async function getPageSnapshot<T = unknown>(
  scope: string,
  routeKey: string
): Promise<DecryptedPageSnapshot<T> | null> {
  const db = await getDb();
  const storageKey = `${scope}::${routeKey}`;
  const rec = await db.get('page_snapshots', storageKey);
  if (!rec) return null;
  if (rec.expiresAt <= Date.now()) {
    await db.delete('page_snapshots', storageKey);
    return null;
  }
  try {
    const keyRec = await getOrCreateScopeKey(scope);
    const data = await decryptJson<T>(rec.encrypted, keyRec.keyJwk);
    return {
      routeKey: rec.routeKey,
      path: rec.path,
      title: rec.title,
      cachedAt: rec.cachedAt,
      expiresAt: rec.expiresAt,
      byteSize: rec.byteSize,
      data,
    };
  } catch {
    await db.delete('page_snapshots', storageKey);
    return null;
  }
}

export async function listPageSnapshots(scope: string): Promise<DecryptedPageSnapshot[]> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const records = await db.getAllFromIndex('page_snapshots', 'by-scope', scope);
  const now = Date.now();
  const results: DecryptedPageSnapshot[] = [];

  for (const rec of records) {
    if (rec.expiresAt <= now) {
      await db.delete('page_snapshots', rec.storageKey);
      continue;
    }
    try {
      const data = await decryptJson<unknown>(rec.encrypted, keyRec.keyJwk);
      results.push({
        routeKey: rec.routeKey,
        path: rec.path,
        title: rec.title,
        cachedAt: rec.cachedAt,
        expiresAt: rec.expiresAt,
        byteSize: rec.byteSize,
        data,
      });
    } catch {
      await db.delete('page_snapshots', rec.storageKey);
    }
  }

  return results.sort((a, b) => b.cachedAt - a.cachedAt);
}

export async function removePageSnapshot(scope: string, routeKey: string): Promise<void> {
  const db = await getDb();
  await db.delete('page_snapshots', `${scope}::${routeKey}`);
}

export async function clearPageSnapshots(scope: string): Promise<void> {
  const db = await getDb();
  const recs = await db.getAllFromIndex('page_snapshots', 'by-scope', scope);
  for (const rec of recs) {
    await db.delete('page_snapshots', rec.storageKey);
  }
}

// =========================================================================
// PERSISTENT ENCRYPTED LESSON NOTES
// =========================================================================

export interface DecryptedLessonNote {
  lessonId: string;
  courseId: string;
  text: string;
  updatedAt: number;
  byteSize: number;
}

export async function saveLessonNoteRecord(
  scope: string,
  input: { lessonId: string; courseId: string; text: string }
): Promise<DecryptedLessonNote> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const now = Date.now();
  const encrypted = await encryptJson({ text: input.text }, keyRec.keyJwk);
  const byteSize = estimatePayloadBytes(encrypted);
  const storageKey = `${scope}::${input.lessonId}`;

  await db.put('lesson_notes', {
    storageKey,
    scope,
    lessonId: input.lessonId,
    courseId: input.courseId,
    updatedAt: now,
    expiresAt: now + OFFLINE_TTL_MS,
    byteSize,
    encrypted,
  });

  return {
    lessonId: input.lessonId,
    courseId: input.courseId,
    text: input.text,
    updatedAt: now,
    byteSize,
  };
}

export async function getLessonNoteRecord(
  scope: string,
  lessonId: string
): Promise<DecryptedLessonNote | null> {
  const db = await getDb();
  const storageKey = `${scope}::${lessonId}`;
  const rec = await db.get('lesson_notes', storageKey);
  if (!rec) return null;
  if (rec.expiresAt <= Date.now()) {
    await db.delete('lesson_notes', storageKey);
    return null;
  }
  try {
    const keyRec = await getOrCreateScopeKey(scope);
    const data = await decryptJson<{ text: string }>(rec.encrypted, keyRec.keyJwk);
    return {
      lessonId: rec.lessonId,
      courseId: rec.courseId,
      text: data.text || '',
      updatedAt: rec.updatedAt,
      byteSize: rec.byteSize,
    };
  } catch {
    await db.delete('lesson_notes', storageKey);
    return null;
  }
}

export async function listLessonNotes(scope: string): Promise<DecryptedLessonNote[]> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const records = await db.getAllFromIndex('lesson_notes', 'by-scope', scope);
  const now = Date.now();
  const results: DecryptedLessonNote[] = [];

  for (const rec of records) {
    if (rec.expiresAt <= now) {
      await db.delete('lesson_notes', rec.storageKey);
      continue;
    }
    try {
      const data = await decryptJson<{ text: string }>(rec.encrypted, keyRec.keyJwk);
      results.push({
        lessonId: rec.lessonId,
        courseId: rec.courseId,
        text: data.text || '',
        updatedAt: rec.updatedAt,
        byteSize: rec.byteSize,
      });
    } catch {
      await db.delete('lesson_notes', rec.storageKey);
    }
  }

  return results;
}

// =========================================================================
// OFFLINE LAB PACKS & COURSE PACKS
// =========================================================================

export interface DownloadedLabEntry {
  lab: OfflineLabDefinition;
  downloadedAt: number;
  expiresAt: number;
  byteSize: number;
  contentVersion: string;
}

export async function saveDownloadedLab(scope: string, lab: OfflineLabDefinition): Promise<DownloadedLabEntry> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const now = Date.now();
  const encrypted = await encryptJson(lab, keyRec.keyJwk);
  const byteSize = Math.max(estimatePayloadBytes(encrypted), lab.estimatedBytes);
  const withinBudget = await ensureStorageBudget(scope, byteSize);
  if (!withinBudget) {
    throw new Error('150 MB offline storage budget reached. Remove cached pages or courses in Download Manager.');
  }
  const expiresAt = now + OFFLINE_TTL_MS;

  const record: StoredLabPackRecord = {
    storageKey: `${scope}::${lab.id}`,
    scope,
    labId: lab.id,
    contentVersion: lab.contentVersion,
    downloadedAt: now,
    expiresAt,
    byteSize,
    encrypted,
  };
  await db.put('lab_packs', record);
  return {
    lab,
    downloadedAt: now,
    expiresAt,
    byteSize,
    contentVersion: lab.contentVersion,
  };
}

export async function listDownloadedLabs(scope: string): Promise<DownloadedLabEntry[]> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const records = await db.getAllFromIndex('lab_packs', 'by-scope', scope);
  const now = Date.now();
  const results: DownloadedLabEntry[] = [];

  for (const rec of records) {
    if (rec.expiresAt <= now) {
      await db.delete('lab_packs', rec.storageKey);
      continue;
    }
    try {
      const lab = await decryptJson<OfflineLabDefinition>(rec.encrypted, keyRec.keyJwk);
      results.push({
        lab,
        downloadedAt: rec.downloadedAt,
        expiresAt: rec.expiresAt,
        byteSize: rec.byteSize,
        contentVersion: rec.contentVersion,
      });
    } catch {
      await db.delete('lab_packs', rec.storageKey);
    }
  }

  return results;
}

export async function removeDownloadedLab(scope: string, labId: string): Promise<void> {
  const db = await getDb();
  await db.delete('lab_packs', `${scope}::${labId}`);
}

export interface DownloadedCourseEntry {
  course: OfflineCourseSummaryPack;
  downloadedAt: number;
  expiresAt: number;
  byteSize: number;
  contentVersion: string;
}

export async function saveDownloadedCourse(
  scope: string,
  course: OfflineCourseSummaryPack
): Promise<DownloadedCourseEntry> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const now = Date.now();
  const encrypted = await encryptJson(course, keyRec.keyJwk);
  const byteSize = Math.max(estimatePayloadBytes(encrypted), course.estimatedBytes);
  const withinBudget = await ensureStorageBudget(scope, byteSize);
  if (!withinBudget) {
    throw new Error('150 MB offline storage budget reached. Remove cached pages or labs in Download Manager.');
  }
  const expiresAt = now + OFFLINE_TTL_MS;

  const record: StoredCoursePackRecord = {
    storageKey: `${scope}::${course.id}`,
    scope,
    courseId: course.id,
    contentVersion: course.contentVersion,
    downloadedAt: now,
    expiresAt,
    byteSize,
    encrypted,
  };
  await db.put('course_packs', record);
  return {
    course,
    downloadedAt: now,
    expiresAt,
    byteSize,
    contentVersion: course.contentVersion,
  };
}

export async function listDownloadedCourses(scope: string): Promise<DownloadedCourseEntry[]> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const records = await db.getAllFromIndex('course_packs', 'by-scope', scope);
  const now = Date.now();
  const results: DownloadedCourseEntry[] = [];

  for (const rec of records) {
    if (rec.expiresAt <= now) {
      await db.delete('course_packs', rec.storageKey);
      continue;
    }
    try {
      const course = await decryptJson<OfflineCourseSummaryPack>(rec.encrypted, keyRec.keyJwk);
      results.push({
        course,
        downloadedAt: rec.downloadedAt,
        expiresAt: rec.expiresAt,
        byteSize: rec.byteSize,
        contentVersion: rec.contentVersion,
      });
    } catch {
      await db.delete('course_packs', rec.storageKey);
    }
  }

  return results;
}

export async function removeDownloadedCourse(scope: string, courseId: string): Promise<void> {
  const db = await getDb();
  await db.delete('course_packs', `${scope}::${courseId}`);
}

// =========================================================================
// ENCRYPTED SYNC QUEUE + CONFLICT RESOLUTION METADATA
// =========================================================================

export interface DecryptedSyncQueueItem {
  id: string;
  scope: string;
  type: SyncItemType;
  status: SyncItemStatus;
  targetId: string;
  title: string;
  contentVersion: string;
  localScore?: number;
  maxScore?: number;
  officialScore?: number;
  passed?: boolean;
  serverMessage?: string;
  serverConflict?: ServerConflictDetail;
  retryCount: number;
  nextRetryAt: number;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  byteSize: number;
  payload: QueuedActionPayload;
}

export async function enqueueEncryptedItem(input: {
  id: string;
  scope: string;
  type: SyncItemType;
  targetId: string;
  title: string;
  contentVersion: string;
  localScore?: number;
  maxScore?: number;
  passed?: boolean;
  payload: QueuedActionPayload;
}): Promise<DecryptedSyncQueueItem> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(input.scope);
  const now = Date.now();
  const encrypted = await encryptJson(input.payload, keyRec.keyJwk);
  const byteSize = estimatePayloadBytes(encrypted);

  const record: SyncQueueMetadataRecord = {
    id: input.id,
    scope: input.scope,
    type: input.type,
    status: 'pending_sync',
    targetId: input.targetId,
    title: input.title,
    contentVersion: input.contentVersion,
    localScore: input.localScore,
    maxScore: input.maxScore,
    passed: input.passed,
    retryCount: 0,
    nextRetryAt: now,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + OFFLINE_TTL_MS,
    byteSize,
    encrypted,
  };

  await db.put('sync_queue', record);

  return {
    id: record.id,
    scope: record.scope,
    type: record.type,
    status: record.status,
    targetId: record.targetId,
    title: record.title,
    contentVersion: record.contentVersion,
    localScore: record.localScore,
    maxScore: record.maxScore,
    passed: record.passed,
    retryCount: record.retryCount,
    nextRetryAt: record.nextRetryAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    expiresAt: record.expiresAt,
    byteSize: record.byteSize,
    payload: input.payload,
  };
}

export async function listQueueItems(scope: string): Promise<DecryptedSyncQueueItem[]> {
  const db = await getDb();
  const keyRec = await getOrCreateScopeKey(scope);
  const records = await db.getAllFromIndex('sync_queue', 'by-scope', scope);
  const now = Date.now();
  const results: DecryptedSyncQueueItem[] = [];

  for (const rec of records) {
    if (rec.expiresAt <= now) {
      await db.delete('sync_queue', rec.id);
      continue;
    }
    try {
      const payload = await decryptJson<QueuedActionPayload>(rec.encrypted, keyRec.keyJwk);
      results.push({
        id: rec.id,
        scope: rec.scope,
        type: rec.type,
        status: rec.status,
        targetId: rec.targetId,
        title: rec.title,
        contentVersion: rec.contentVersion,
        localScore: rec.localScore,
        maxScore: rec.maxScore,
        officialScore: rec.officialScore,
        passed: rec.passed,
        serverMessage: rec.serverMessage,
        serverConflict: rec.serverConflict,
        retryCount: rec.retryCount,
        nextRetryAt: rec.nextRetryAt,
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
        expiresAt: rec.expiresAt,
        byteSize: rec.byteSize,
        payload,
      });
    } catch {
      await db.delete('sync_queue', rec.id);
    }
  }

  return results.sort((a, b) => b.createdAt - a.createdAt);
}

export async function updateQueueItemStatus(
  id: string,
  patch: Partial<
    Pick<
      SyncQueueMetadataRecord,
      | 'status'
      | 'officialScore'
      | 'passed'
      | 'serverMessage'
      | 'serverConflict'
      | 'retryCount'
      | 'nextRetryAt'
      | 'contentVersion'
    >
  >
): Promise<void> {
  const db = await getDb();
  const rec = await db.get('sync_queue', id);
  if (!rec) return;
  await db.put('sync_queue', {
    ...rec,
    ...patch,
    updatedAt: Date.now(),
  });
}

export async function updateQueueItemForRetry(
  scope: string,
  id: string,
  patch: { contentVersion: string; payload: QueuedActionPayload }
): Promise<void> {
  const db = await getDb();
  const rec = await db.get('sync_queue', id);
  if (!rec) return;
  const keyRec = await getOrCreateScopeKey(scope);
  const encrypted = await encryptJson(patch.payload, keyRec.keyJwk);
  await db.put('sync_queue', {
    ...rec,
    contentVersion: patch.contentVersion,
    encrypted,
    byteSize: estimatePayloadBytes(encrypted),
    status: 'pending_sync',
    serverConflict: undefined,
    serverMessage: undefined,
    nextRetryAt: 0,
    updatedAt: Date.now(),
  });
}

export async function removeQueueItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('sync_queue', id);
}

export async function clearScopeOfflineData(scope: string): Promise<void> {
  const db = await getDb();

  await db.delete('keystore', scope);
  await db.delete('offline_meta', scope);
  await db.delete('session_vault', scope);
  await db.delete('session_vault', LAST_ACTIVE_SESSION_SCOPE);

  const labRecs = await db.getAllFromIndex('lab_packs', 'by-scope', scope);
  for (const rec of labRecs) {
    await db.delete('lab_packs', rec.storageKey);
  }

  const courseRecs = await db.getAllFromIndex('course_packs', 'by-scope', scope);
  for (const rec of courseRecs) {
    await db.delete('course_packs', rec.storageKey);
  }

  const queueRecs = await db.getAllFromIndex('sync_queue', 'by-scope', scope);
  for (const rec of queueRecs) {
    await db.delete('sync_queue', rec.id);
  }

  const snapRecs = await db.getAllFromIndex('page_snapshots', 'by-scope', scope);
  for (const rec of snapRecs) {
    await db.delete('page_snapshots', rec.storageKey);
  }

  const noteRecs = await db.getAllFromIndex('lesson_notes', 'by-scope', scope);
  for (const rec of noteRecs) {
    await db.delete('lesson_notes', rec.storageKey);
  }
}

export async function clearAllOfflineData(): Promise<void> {
  const db = await getDb();
  await Promise.all([
    db.clear('keystore'),
    db.clear('lab_packs'),
    db.clear('course_packs'),
    db.clear('sync_queue'),
    db.clear('offline_meta'),
    db.clear('session_vault'),
    db.clear('page_snapshots'),
    db.clear('lesson_notes'),
  ]);
}
