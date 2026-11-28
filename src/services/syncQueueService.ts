import {
  OFFLINE_COURSE_PACKS,
  OFFLINE_LAB_PACK,
  OFFLINE_PACK_MANIFEST_VERSION,
  OfflineCourseSummaryPack,
  OfflineLabDefinition,
  getOfflineLabById,
} from '../../shared/offlineLabs';
import { auth, getAuthHeaders } from '../lib/firebase';
import type { UserProfile } from '../types/auth';
import { computePayloadDigest } from './offlineCrypto';
import {
  DecryptedLessonNote,
  DecryptedPageSnapshot,
  DecryptedSyncQueueItem,
  DownloadedCourseEntry,
  DownloadedLabEntry,
  OFFLINE_BUDGET_BYTES,
  OFFLINE_QUOTA_WARN_RATIO,
  QueuedActionPayload,
  QueuedCourseProgressData,
  QueuedGuardianAckData,
  QueuedHardware3dData,
  QueuedInstructorAttendanceData,
  QueuedInstructorGradeData,
  QueuedInstructorLabDraftData,
  QueuedLabAttemptData,
  QueuedLabEquipmentUpdateData,
  QueuedLabMaintenanceLogData,
  QueuedLabSparesAdjustData,
  QueuedOrgSeatActionData,
  QueuedProfileUpdateData,
  QueuedPublicInquiryData,
  QueuedQuizAttemptData,
  QueuedFlashcardReviewData,
  QueuedStudyPlanStepData,
  ServerConflictDetail,
  clearAllOfflineData,
  clearEncryptedSessionProfile,
  clearPageSnapshots,
  clearScopeOfflineData,
  enqueueEncryptedItem,
  getLessonNoteRecord,
  getOfflineMeta,
  getOrCreateDeviceId,
  getPageSnapshot,
  listDownloadedCourses,
  listDownloadedLabs,
  listLessonNotes,
  listPageSnapshots,
  listQueueItems,
  loadEncryptedSessionProfile,
  removeDownloadedCourse,
  removeDownloadedLab,
  removePageSnapshot,
  removeQueueItem,
  saveDownloadedCourse,
  saveDownloadedLab,
  saveEncryptedSessionProfile,
  saveLessonNoteRecord,
  savePageSnapshot,
  updateOfflineMeta,
  updateQueueItemForRetry,
  updateQueueItemStatus,
} from './offlineDb';

export interface ServerAttemptResult {
  attemptId: string;
  status: 'synced' | 'conflict' | 'failed';
  officialScore?: number;
  maxScore?: number;
  passed?: boolean;
  message?: string;
  serverState?: ServerConflictDetail;
}

export interface StorageUsageSummary {
  labsBytes: number;
  coursesBytes: number;
  snapshotsBytes: number;
  notesBytes: number;
  queueBytes: number;
  totalOfflineBytes: number;
  budgetLimitBytes: number;
  budgetPercent: number;
  isNearQuota: boolean;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
}

export function getScopeForUser(userId?: string | null): string {
  return userId && userId.trim() ? userId.trim() : 'guest_local';
}

export async function computeStorageSummary(
  labs: DownloadedLabEntry[],
  courses: DownloadedCourseEntry[],
  queue: DecryptedSyncQueueItem[],
  snapshots: DecryptedPageSnapshot[] = [],
  notes: DecryptedLessonNote[] = []
): Promise<StorageUsageSummary> {
  const labsBytes = labs.reduce((acc, item) => acc + item.byteSize, 0);
  const coursesBytes = courses.reduce((acc, item) => acc + item.byteSize, 0);
  const snapshotsBytes = snapshots.reduce((acc, item) => acc + item.byteSize, 0);
  const notesBytes = notes.reduce((acc, item) => acc + item.byteSize, 0);
  const queueBytes = queue.reduce((acc, item) => acc + item.byteSize, 0);
  const totalOfflineBytes = labsBytes + coursesBytes + snapshotsBytes + notesBytes + queueBytes;
  const budgetPercent = Math.min(100, Math.round((totalOfflineBytes / OFFLINE_BUDGET_BYTES) * 100));
  const isNearQuota = totalOfflineBytes >= OFFLINE_BUDGET_BYTES * OFFLINE_QUOTA_WARN_RATIO;

  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      browserUsageBytes = est.usage ?? null;
      browserQuotaBytes = est.quota ?? null;
    } catch {
      // Ignore browser storage estimation restrictions
    }
  }

  return {
    labsBytes,
    coursesBytes,
    snapshotsBytes,
    notesBytes,
    queueBytes,
    totalOfflineBytes,
    budgetLimitBytes: OFFLINE_BUDGET_BYTES,
    budgetPercent,
    isNearQuota,
    browserUsageBytes,
    browserQuotaBytes,
  };
}

function makeAttemptId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const syncQueueService = {
  async loadState(scope: string) {
    const [labs, courses, queue, snapshots, notes, meta] = await Promise.all([
      listDownloadedLabs(scope),
      listDownloadedCourses(scope),
      listQueueItems(scope),
      listPageSnapshots(scope),
      listLessonNotes(scope),
      getOfflineMeta(scope),
    ]);
    const storage = await computeStorageSummary(labs, courses, queue, snapshots, notes);
    return { labs, courses, queue, snapshots, notes, meta, storage };
  },

  // Encrypted session vault helpers
  async saveEncryptedSession(profile: UserProfile, ttlMs?: number): Promise<void> {
    const scope = getScopeForUser(profile.id);
    await saveEncryptedSessionProfile(scope, profile, ttlMs);
  },

  async loadEncryptedSession(preferredUid?: string | null): Promise<UserProfile | null> {
    const scope = preferredUid ? getScopeForUser(preferredUid) : null;
    return loadEncryptedSessionProfile(scope);
  },

  async clearEncryptedSession(userId?: string | null): Promise<void> {
    await clearEncryptedSessionProfile(userId ? getScopeForUser(userId) : null);
  },

  // Visited pages snapshot auto-cache helpers
  async saveVisitedPageSnapshot<T = unknown>(
    scope: string,
    input: { routeKey: string; path: string; title: string; data: T }
  ): Promise<DecryptedPageSnapshot<T>> {
    return savePageSnapshot(scope, input);
  },

  async getVisitedPageSnapshot<T = unknown>(
    scope: string,
    routeKey: string
  ): Promise<DecryptedPageSnapshot<T> | null> {
    return getPageSnapshot<T>(scope, routeKey);
  },

  async listVisitedPageSnapshots(scope: string): Promise<DecryptedPageSnapshot[]> {
    return listPageSnapshots(scope);
  },

  async removeVisitedPageSnapshot(scope: string, routeKey: string): Promise<void> {
    await removePageSnapshot(scope, routeKey);
  },

  async clearVisitedPageSnapshots(scope: string): Promise<void> {
    await clearPageSnapshots(scope);
  },

  // Persistent encrypted lesson notes
  async saveLessonNote(
    scope: string,
    input: { lessonId: string; courseId: string; text: string }
  ): Promise<DecryptedLessonNote> {
    return saveLessonNoteRecord(scope, input);
  },

  async getLessonNote(scope: string, lessonId: string): Promise<DecryptedLessonNote | null> {
    return getLessonNoteRecord(scope, lessonId);
  },

  // Offline Lab & Course Pack management
  async downloadFullLabPack(scope: string): Promise<DownloadedLabEntry[]> {
    const entries: DownloadedLabEntry[] = [];
    for (const lab of OFFLINE_LAB_PACK) {
      entries.push(await saveDownloadedLab(scope, lab));
    }
    return entries;
  },

  async downloadLab(scope: string, lab: OfflineLabDefinition): Promise<DownloadedLabEntry> {
    return saveDownloadedLab(scope, lab);
  },

  async removeLab(scope: string, labId: string): Promise<void> {
    await removeDownloadedLab(scope, labId);
  },

  async removeAllLabs(scope: string): Promise<void> {
    for (const lab of OFFLINE_LAB_PACK) {
      await removeDownloadedLab(scope, lab.id);
    }
  },

  async downloadCoursePack(scope: string, course: OfflineCourseSummaryPack): Promise<DownloadedCourseEntry> {
    return saveDownloadedCourse(scope, course);
  },

  async downloadAllCourses(scope: string): Promise<DownloadedCourseEntry[]> {
    const entries: DownloadedCourseEntry[] = [];
    for (const c of OFFLINE_COURSE_PACKS) {
      entries.push(await saveDownloadedCourse(scope, c));
    }
    return entries;
  },

  async removeCourse(scope: string, courseId: string): Promise<void> {
    await removeDownloadedCourse(scope, courseId);
  },

  async checkContentVersions(scope: string): Promise<{
    manifestVersion: string;
    outdatedLabIds: string[];
    checkedAt: number;
  }> {
    const downloadedLabs = await listDownloadedLabs(scope);
    const resp = await fetch('/api/sync/manifest');
    if (!resp.ok) {
      throw new Error(`Manifest check failed (${resp.status})`);
    }
    const manifest = (await resp.json()) as {
      manifestVersion: string;
      labs: Array<{ id: string; contentVersion: string }>;
    };

    const serverVersions = new Map(manifest.labs.map((l) => [l.id, l.contentVersion]));
    const outdatedLabIds = downloadedLabs
      .filter((entry) => {
        const latest = serverVersions.get(entry.lab.id);
        return Boolean(latest && latest !== entry.contentVersion);
      })
      .map((entry) => entry.lab.id);

    const checkedAt = Date.now();
    await updateOfflineMeta(scope, {
      lastVersionCheckAt: checkedAt,
      latestManifestVersion: manifest.manifestVersion,
      outdatedLabIds,
    });

    return {
      manifestVersion: manifest.manifestVersion,
      outdatedLabIds,
      checkedAt,
    };
  },

  // Queue mutation methods
  async enqueueLabAttempt(
    scope: string,
    input: {
      labId: string;
      labTitle: string;
      contentVersion?: string;
      authoredYamlContent?: string;
      commands: string[];
      actions: string[];
      pinOrder: string[];
      localScore: number;
      maxScore: number;
      passed: boolean;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('att');
    const clientTimestamp = new Date().toISOString();
    const contentVersion = input.contentVersion || OFFLINE_PACK_MANIFEST_VERSION;

    const core = {
      attemptId,
      labId: input.labId,
      labTitle: input.labTitle,
      contentVersion,
      ...(input.authoredYamlContent ? { authoredYamlContent: input.authoredYamlContent } : {}),
      commands: input.commands,
      actions: input.actions,
      pinOrder: input.pinOrder,
      localScore: input.localScore,
      maxScore: input.maxScore,
      passed: input.passed,
      clientTimestamp,
      deviceId,
    };

    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedLabAttemptData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'lab_attempt',
      targetId: input.labId,
      title: input.labTitle,
      contentVersion,
      localScore: input.localScore,
      maxScore: input.maxScore,
      passed: input.passed,
      payload,
    });
  },

  async enqueueHardware3dRun(
    scope: string,
    input: {
      scenarioId: string;
      scenarioTitle: string;
      assemblyId: string;
      actions: Array<{
        stepId?: string;
        toolUsed: string;
        partId: string;
        elapsedMs?: number;
      }>;
      localScore: number;
      maxScore: number;
      passed: boolean;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('hw3d');
    const clientTimestamp = new Date().toISOString();
    const contentVersion = 'hardware-3d-v1';

    const core = {
      attemptId,
      scenarioId: input.scenarioId,
      assemblyId: input.assemblyId,
      actions: input.actions.slice(0, 120),
      localScore: input.localScore,
      passed: input.passed,
      clientTimestamp,
      deviceId,
    };

    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedHardware3dData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'hardware_3d',
      targetId: input.scenarioId,
      title: `3D Hardware Lab: ${input.scenarioTitle}`,
      contentVersion,
      localScore: input.localScore,
      maxScore: input.maxScore,
      passed: input.passed,
      payload,
    });
  },

  async enqueueQuizAttempt(
    scope: string,
    input: {
      quizId: string;
      quizTitle: string;
      score: number;
      maxScore: number;
      answers: number[];
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('qatt');
    const clientTimestamp = new Date().toISOString();

    const core = {
      attemptId,
      quizId: input.quizId,
      quizTitle: input.quizTitle,
      score: input.score,
      maxScore: input.maxScore,
      answers: input.answers,
      clientTimestamp,
      deviceId,
    };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedQuizAttemptData = { ...core, payloadDigest };

    const pct = Math.round((input.score / Math.max(1, input.maxScore)) * 100);
    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'quiz_attempt',
      targetId: input.quizId,
      title: input.quizTitle,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      localScore: pct,
      maxScore: 100,
      passed: pct >= 70,
      payload,
    });
  },

  async enqueueCourseProgress(
    scope: string,
    input: {
      courseId: string;
      lessonId: string;
      lessonTitle: string;
      completed: boolean;
      noteText?: string;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('cprog');
    const clientTimestamp = new Date().toISOString();

    const core = {
      attemptId,
      courseId: input.courseId,
      lessonId: input.lessonId,
      lessonTitle: input.lessonTitle,
      completed: input.completed,
      noteText: input.noteText,
      clientTimestamp,
      deviceId,
    };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedCourseProgressData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'course_progress',
      targetId: input.lessonId,
      title: input.lessonTitle,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      localScore: input.completed ? 100 : undefined,
      maxScore: 100,
      passed: input.completed,
      payload,
    });
  },

  async enqueueProfileUpdate(
    scope: string,
    input: { displayName?: string; enrolledTrack?: string; preferredLanguage?: 'en' | 'fr' }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('prof');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedProfileUpdateData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'profile_update',
      targetId: scope,
      title: `Profile Preferences (${input.displayName || 'Account'})`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueInstructorGrade(
    scope: string,
    input: {
      submissionId: string;
      studentId: string;
      studentName: string;
      labTitle: string;
      score: number;
      action: 'grade_sign' | 'intervention';
      note?: string;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('igr');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedInstructorGradeData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'instructor_grade',
      targetId: input.submissionId,
      title:
        input.action === 'intervention'
          ? `Remediation Dispatch: ${input.studentName}`
          : `Signed Grade: ${input.studentName}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      localScore: input.score,
      maxScore: 100,
      payload,
    });
  },

  async enqueueInstructorAttendance(
    scope: string,
    input: {
      cohortId: string;
      studentId: string;
      studentName: string;
      date: string;
      status: 'present' | 'late' | 'excused' | 'absent';
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('iatt');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedInstructorAttendanceData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'instructor_attendance',
      targetId: `${input.cohortId}-${input.studentId}`,
      title: `Attendance (${input.status.toUpperCase()}): ${input.studentName}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueInstructorLabDraft(
    scope: string,
    input: { labDraftId: string; title: string; yamlContent: string }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('yaml');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedInstructorLabDraftData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'instructor_lab_draft',
      targetId: input.labDraftId,
      title: `YAML Topology: ${input.title}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueLabEquipmentUpdate(
    scope: string,
    input: {
      assetId: string;
      assetName: string;
      status: 'online' | 'faulty' | 'maintenance' | 'standby';
      bay?: string;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('leq');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedLabEquipmentUpdateData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'lab_equipment_update',
      targetId: input.assetId,
      title: `Bench ${input.assetId} -> ${input.status.toUpperCase()}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueLabMaintenanceLog(
    scope: string,
    input: {
      logId: string;
      assetId: string;
      title: string;
      severity: 'critical' | 'high' | 'medium' | 'low';
      status: 'open' | 'investigating' | 'resolved';
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('lmt');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedLabMaintenanceLogData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'lab_maintenance_log',
      targetId: input.assetId,
      title: `Maintenance Log: ${input.title}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueLabSparesAdjust(
    scope: string,
    input: {
      action: 'restock_sku' | 'approve_po';
      targetId: string;
      sku?: string;
      itemName: string;
      quantityDelta?: number;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('lsp');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedLabSparesAdjustData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'lab_spares_adjust',
      targetId: input.targetId,
      title:
        input.action === 'approve_po'
          ? `Supplier PO Approved (${input.targetId})`
          : `Spares Restock: ${input.itemName}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueOrgSeatAction(
    scope: string,
    input: { action: 'invite' | 'revoke'; memberId: string; email: string; roleLabel?: string }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('org');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedOrgSeatActionData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'org_seat_action',
      targetId: input.memberId,
      title: `Org Seat ${input.action === 'invite' ? 'Assign' : 'Revoke'}: ${input.email}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueGuardianAck(
    scope: string,
    input: {
      action: 'update_rules' | 'test_dispatch';
      emailAlerts: boolean;
      smsAlerts: boolean;
      webhookAlerts: boolean;
      attFloor: number;
      failThreshold: number;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('grd');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedGuardianAckData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'guardian_ack',
      targetId: scope,
      title:
        input.action === 'test_dispatch'
          ? 'Sponsor Alert Test Dispatch'
          : `Sponsor Policy Rules (Att >= ${input.attFloor}%)`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueuePublicInquiry(
    scope: string,
    input: {
      inquiryType: 'enrollment' | 'enterprise_demo';
      fullName: string;
      email: string;
      track: string;
      experienceLevel?: string;
      companyName?: string;
      teamSize?: number;
      estimatedMonthlyUsd?: number;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('inq');
    const clientTimestamp = new Date().toISOString();
    const core = { attemptId, ...input, clientTimestamp, deviceId };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedPublicInquiryData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'public_inquiry',
      targetId: input.email,
      title:
        input.inquiryType === 'enterprise_demo'
          ? `Enterprise Demo Inquiry: ${input.companyName || input.fullName}`
          : `Track Pass Inquiry: ${input.fullName}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueFlashcardReview(
    scope: string,
    input: {
      cardId: string;
      domain: string;
      quality: 0 | 1 | 2 | 3;
      intervalDays: number;
      easeFactor: number;
      repetitions: number;
      nextReviewAt: string;
      lastReviewedAt: string;
      reviewCount: number;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('fcard');
    const clientTimestamp = new Date().toISOString();
    const core = {
      attemptId,
      cardId: input.cardId,
      quality: input.quality,
      intervalDays: input.intervalDays,
      easeFactor: input.easeFactor,
      repetitions: input.repetitions,
      nextReviewAt: input.nextReviewAt,
      lastReviewedAt: input.lastReviewedAt,
      reviewCount: input.reviewCount,
      clientTimestamp,
      deviceId,
    };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedFlashcardReviewData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'flashcard_review',
      targetId: input.cardId,
      title: `Flashcard SM-2 (${input.domain})`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      payload,
    });
  },

  async enqueueStudyPlanStep(
    scope: string,
    input: {
      planId: string;
      stepId: string;
      stepTitle: string;
      completed: boolean;
    }
  ): Promise<DecryptedSyncQueueItem> {
    const deviceId = await getOrCreateDeviceId(scope);
    const attemptId = makeAttemptId('sstep');
    const clientTimestamp = new Date().toISOString();
    const core = {
      attemptId,
      planId: input.planId,
      stepId: input.stepId,
      completed: input.completed,
      clientTimestamp,
      deviceId,
    };
    const payloadDigest = await computePayloadDigest(core);
    const payload: QueuedStudyPlanStepData = { ...core, payloadDigest };

    return enqueueEncryptedItem({
      id: attemptId,
      scope,
      type: 'study_plan_step',
      targetId: `${input.planId}:${input.stepId}`,
      title: `Study Step: ${input.stepTitle}`,
      contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
      passed: input.completed,
      payload,
    });
  },

  async flushQueue(
    scope: string,
    options: { forceAll?: boolean } = {}
  ): Promise<{
    synced: number;
    failed: number;
    conflict: number;
    requiresFirebaseAuth: boolean;
    issuedCertificates?: Array<{ certHash: string; title: string; track: string }>;
  }> {
    const queue = await listQueueItems(scope);
    const now = Date.now();
    const candidates = queue.filter((item) => {
      if (item.status === 'synced' || item.status === 'conflict') return false;
      if (options.forceAll) return item.status === 'pending_sync' || item.status === 'failed';
      return (
        item.status === 'pending_sync' ||
        (item.status === 'failed' && item.nextRetryAt <= now)
      );
    });

    if (candidates.length === 0) {
      return { synced: 0, failed: 0, conflict: 0, requiresFirebaseAuth: false };
    }

    let synced = 0;
    let failed = 0;
    let conflict = 0;

    // 1. Flush unauthenticated public inquiries cleanly via /api/public/inquiries
    const publicInquiries = candidates.filter((c) => c.type === 'public_inquiry');
    for (const item of publicInquiries) {
      await updateQueueItemStatus(item.id, { status: 'syncing' });
      try {
        const p = item.payload as QueuedPublicInquiryData;
        const resp = await fetch('/api/public/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(p),
        });
        const body = await resp.json().catch(() => ({}));
        if (resp.ok) {
          await updateQueueItemStatus(item.id, {
            status: 'synced',
            serverMessage: body.message || 'Public inquiry recorded on server',
          });
          synced++;
        } else {
          const nextCount = item.retryCount + 1;
          await updateQueueItemStatus(item.id, {
            status: 'failed',
            retryCount: nextCount,
            nextRetryAt: Date.now() + Math.min(60_000, 2_000 * Math.pow(2, nextCount)),
            serverMessage: body.error || `Inquiry rejected (${resp.status})`,
          });
          failed++;
        }
      } catch (err) {
        const nextCount = item.retryCount + 1;
        await updateQueueItemStatus(item.id, {
          status: 'failed',
          retryCount: nextCount,
          nextRetryAt: Date.now() + Math.min(60_000, 2_000 * Math.pow(2, nextCount)),
          serverMessage: err instanceof Error ? err.message : 'Network error',
        });
        failed++;
      }
    }

    // 2. Flush authenticated portal items via /api/sync/attempts
    const authItems = candidates.filter((c) => c.type !== 'public_inquiry');
    if (authItems.length === 0) {
      return { synced, failed, conflict, requiresFirebaseAuth: false };
    }

    if (!auth.currentUser) {
      return { synced, failed, conflict, requiresFirebaseAuth: true };
    }

    for (const item of authItems) {
      await updateQueueItemStatus(item.id, { status: 'syncing' });
    }

    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/sync/attempts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          attempts: authItems.map((c) => ({
            attemptId: c.id,
            type: c.type,
            contentVersion: c.contentVersion,
            payload: c.payload,
          })),
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
        for (const item of authItems) {
          const nextCount = item.retryCount + 1;
          const backoffMs = Math.min(60_000, 2_000 * Math.pow(2, nextCount));
          await updateQueueItemStatus(item.id, {
            status: 'failed',
            retryCount: nextCount,
            nextRetryAt: Date.now() + backoffMs,
            serverMessage: errBody.error || `Sync rejected (${response.status})`,
          });
        }
        return { synced, failed: failed + authItems.length, conflict, requiresFirebaseAuth: false };
      }

      const data = (await response.json()) as {
        results: ServerAttemptResult[];
        issuedCertificates?: Array<{ certHash: string; title: string; track: string }>;
      };
      const resultMap = new Map(data.results.map((r) => [r.attemptId, r]));

      for (const item of authItems) {
        const res = resultMap.get(item.id);
        if (!res) {
          const nextCount = item.retryCount + 1;
          await updateQueueItemStatus(item.id, {
            status: 'failed',
            retryCount: nextCount,
            nextRetryAt: Date.now() + Math.min(60_000, 2_000 * Math.pow(2, nextCount)),
            serverMessage: 'Missing server verification response for attempt.',
          });
          failed++;
        } else if (res.status === 'synced') {
          await updateQueueItemStatus(item.id, {
            status: 'synced',
            officialScore: res.officialScore,
            passed: res.passed,
            serverConflict: undefined,
            serverMessage: res.message || 'Verified by server',
          });
          synced++;
        } else if (res.status === 'conflict') {
          await updateQueueItemStatus(item.id, {
            status: 'conflict',
            officialScore: res.officialScore,
            passed: res.passed,
            serverMessage: res.message || 'Content version conflict flagged for review.',
            serverConflict: res.serverState || {
              canonicalVersion: OFFLINE_PACK_MANIFEST_VERSION,
              reason: res.message,
              serverTimestamp: new Date().toISOString(),
            },
          });
          conflict++;
        } else {
          const nextCount = item.retryCount + 1;
          await updateQueueItemStatus(item.id, {
            status: 'failed',
            retryCount: nextCount,
            nextRetryAt: Date.now() + Math.min(60_000, 2_000 * Math.pow(2, nextCount)),
            serverMessage: res.message || 'Verification failed',
          });
          failed++;
        }
      }

      return {
        synced,
        failed,
        conflict,
        requiresFirebaseAuth: false,
        issuedCertificates: (data.issuedCertificates || []).map((c: Record<string, unknown>) => ({
          certHash: String(c.certHash || c.hash || ''),
          title: String(c.title || c.trackTitle || 'Verified Credential'),
          track: String(c.track || 'maintenance'),
        })),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error during sync';
      for (const item of authItems) {
        const nextCount = item.retryCount + 1;
        await updateQueueItemStatus(item.id, {
          status: 'failed',
          retryCount: nextCount,
          nextRetryAt: Date.now() + Math.min(60_000, 2_000 * Math.pow(2, nextCount)),
          serverMessage: msg,
        });
      }
      return { synced, failed: failed + authItems.length, conflict, requiresFirebaseAuth: false };
    }
  },

  async retrySingleItem(scope: string, itemId: string) {
    await updateQueueItemStatus(itemId, { status: 'pending_sync', nextRetryAt: 0 });
    return this.flushQueue(scope, { forceAll: true });
  },

  async resolveConflictWithLatest(scope: string, itemId: string) {
    const queue = await listQueueItems(scope);
    const target = queue.find((q) => q.id === itemId);
    if (!target) {
      return { synced: 0, failed: 0, conflict: 0, requiresFirebaseAuth: false };
    }

    let nextVersion = OFFLINE_PACK_MANIFEST_VERSION;
    let nextPayload: QueuedActionPayload = target.payload;

    if (target.type === 'lab_attempt') {
      const lab = getOfflineLabById(target.targetId);
      if (lab) {
        await saveDownloadedLab(scope, lab);
        nextVersion = lab.contentVersion;
      }
      nextPayload = {
        ...(target.payload as QueuedLabAttemptData),
        contentVersion: nextVersion,
      };
    }

    await updateQueueItemForRetry(scope, itemId, {
      contentVersion: nextVersion,
      payload: nextPayload,
    });

    return this.flushQueue(scope, { forceAll: true });
  },

  async clearSyncedItems(scope: string): Promise<void> {
    const items = await listQueueItems(scope);
    for (const item of items) {
      if (item.status === 'synced') {
        await removeQueueItem(item.id);
      }
    }
  },

  async removeItem(itemId: string): Promise<void> {
    await removeQueueItem(itemId);
  },

  async clearOnLogout(scope?: string | null): Promise<void> {
    if (scope) {
      await clearScopeOfflineData(scope);
    }
    await clearAllOfflineData();
  },
};
