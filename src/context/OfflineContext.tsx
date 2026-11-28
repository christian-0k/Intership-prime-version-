import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  OfflineCourseSummaryPack,
  OfflineLabDefinition,
} from '../../shared/offlineLabs';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  DecryptedLessonNote,
  DecryptedPageSnapshot,
  DecryptedSyncQueueItem,
  DownloadedCourseEntry,
  DownloadedLabEntry,
  OFFLINE_BUDGET_BYTES,
  OfflineMetaRecord,
} from '../services/offlineDb';
import {
  StorageUsageSummary,
  getScopeForUser,
  syncQueueService,
} from '../services/syncQueueService';
import { useAuth } from './AuthContext';

const BROADCAST_CHANNEL_NAME = 'netmentor_offline_sync_v1';

interface OfflineContextValue {
  isOnline: boolean;
  scope: string;
  downloadedLabs: DownloadedLabEntry[];
  downloadedLabIds: Set<string>;
  downloadedCourses: DownloadedCourseEntry[];
  downloadedCourseIds: Set<string>;
  visitedSnapshots: DecryptedPageSnapshot[];
  lessonNotes: DecryptedLessonNote[];
  queueItems: DecryptedSyncQueueItem[];
  storage: StorageUsageSummary;
  meta: OfflineMetaRecord | null;
  isBusy: boolean;
  isSyncing: boolean;
  syncNotice: string | null;
  crossTabSyncedAt: number | null;
  needRefresh: boolean;
  offlineReady: boolean;
  dismissRefresh: () => void;
  applyServiceWorkerUpdate: () => Promise<void>;
  refreshOfflineState: () => Promise<void>;
  downloadFullLabPack: () => Promise<void>;
  downloadSingleLab: (lab: OfflineLabDefinition) => Promise<void>;
  removeLab: (labId: string) => Promise<void>;
  removeAllLabs: () => Promise<void>;
  downloadCoursePack: (course: OfflineCourseSummaryPack) => Promise<void>;
  downloadAllCourses: () => Promise<void>;
  removeCourse: (courseId: string) => Promise<void>;
  recordPageSnapshot: <T = unknown>(input: {
    routeKey: string;
    path: string;
    title: string;
    data: T;
  }) => Promise<DecryptedPageSnapshot<T> | null>;
  getPageSnapshot: <T = unknown>(routeKey: string) => Promise<DecryptedPageSnapshot<T> | null>;
  evictPageSnapshot: (routeKey: string) => Promise<void>;
  clearVisitedSnapshots: () => Promise<void>;
  saveLessonNote: (input: {
    lessonId: string;
    courseId: string;
    text: string;
  }) => Promise<DecryptedLessonNote>;
  getLessonNote: (lessonId: string) => Promise<DecryptedLessonNote | null>;
  checkContentVersions: () => Promise<void>;
  enqueueLabAttempt: (input: {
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
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueHardware3dRun: (input: {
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
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueQuizAttempt: (input: {
    quizId: string;
    quizTitle: string;
    score: number;
    maxScore: number;
    answers: number[];
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueCourseProgress: (input: {
    courseId: string;
    lessonId: string;
    lessonTitle: string;
    completed: boolean;
    noteText?: string;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueProfileUpdate: (input: {
    displayName?: string;
    enrolledTrack?: string;
    preferredLanguage?: 'en' | 'fr';
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueInstructorGrade: (input: {
    submissionId: string;
    studentId: string;
    studentName: string;
    labTitle: string;
    score: number;
    action: 'grade_sign' | 'intervention';
    note?: string;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueInstructorAttendance: (input: {
    cohortId: string;
    studentId: string;
    studentName: string;
    date: string;
    status: 'present' | 'late' | 'excused' | 'absent';
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueInstructorLabDraft: (input: {
    labDraftId: string;
    title: string;
    yamlContent: string;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueLabEquipmentUpdate: (input: {
    assetId: string;
    assetName: string;
    status: 'online' | 'faulty' | 'maintenance' | 'standby';
    bay?: string;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueLabMaintenanceLog: (input: {
    logId: string;
    assetId: string;
    title: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    status: 'open' | 'investigating' | 'resolved';
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueLabSparesAdjust: (input: {
    action: 'restock_sku' | 'approve_po';
    targetId: string;
    sku?: string;
    itemName: string;
    quantityDelta?: number;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueOrgSeatAction: (input: {
    action: 'invite' | 'revoke';
    memberId: string;
    email: string;
    roleLabel?: string;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueGuardianAck: (input: {
    action: 'update_rules' | 'test_dispatch';
    emailAlerts: boolean;
    smsAlerts: boolean;
    webhookAlerts: boolean;
    attFloor: number;
    failThreshold: number;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueuePublicInquiry: (input: {
    inquiryType: 'enrollment' | 'enterprise_demo';
    fullName: string;
    email: string;
    track: string;
    experienceLevel?: string;
    companyName?: string;
    teamSize?: number;
    estimatedMonthlyUsd?: number;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueFlashcardReview: (input: {
    cardId: string;
    domain: string;
    quality: 0 | 1 | 2 | 3;
    intervalDays: number;
    easeFactor: number;
    repetitions: number;
    nextReviewAt: string;
    lastReviewedAt: string;
    reviewCount: number;
  }) => Promise<DecryptedSyncQueueItem>;
  enqueueStudyPlanStep: (input: {
    planId: string;
    stepId: string;
    stepTitle: string;
    completed: boolean;
  }) => Promise<DecryptedSyncQueueItem>;
  syncNow: (forceAll?: boolean) => Promise<{
    synced: number;
    failed: number;
    conflict: number;
    requiresFirebaseAuth: boolean;
    issuedCertificates?: Array<{ certHash: string; title: string; track: string }>;
  }>;
  lastIssuedCertificates: Array<{ certHash: string; title: string; track: string }>;
  clearLastIssuedCertificates: () => void;
  retryItem: (itemId: string) => Promise<void>;
  resolveConflictRetry: (itemId: string) => Promise<void>;
  discardConflictItem: (itemId: string) => Promise<void>;
  clearSyncedItems: () => Promise<void>;
  removeQueueItem: (itemId: string) => Promise<void>;
  clearSyncNotice: () => void;
}

const OfflineContext = createContext<OfflineContextValue | undefined>(undefined);

const EMPTY_STORAGE: StorageUsageSummary = {
  labsBytes: 0,
  coursesBytes: 0,
  snapshotsBytes: 0,
  notesBytes: 0,
  queueBytes: 0,
  totalOfflineBytes: 0,
  budgetLimitBytes: OFFLINE_BUDGET_BYTES,
  budgetPercent: 0,
  isNearQuota: false,
  browserUsageBytes: null,
  browserQuotaBytes: null,
};

async function registerBackgroundSyncTag() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (reg?.sync?.register) {
      await reg.sync.register('netmentor-sync-queue');
    }
  } catch {
    // Background Sync API is optional across browsers
  }
}

export const OfflineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();
  const scope = getScopeForUser(user?.id);

  const [downloadedLabs, setDownloadedLabs] = useState<DownloadedLabEntry[]>([]);
  const [downloadedCourses, setDownloadedCourses] = useState<DownloadedCourseEntry[]>([]);
  const [visitedSnapshots, setVisitedSnapshots] = useState<DecryptedPageSnapshot[]>([]);
  const [lessonNotes, setLessonNotes] = useState<DecryptedLessonNote[]>([]);
  const [queueItems, setQueueItems] = useState<DecryptedSyncQueueItem[]>([]);
  const [storage, setStorage] = useState<StorageUsageSummary>(EMPTY_STORAGE);
  const [meta, setMeta] = useState<OfflineMetaRecord | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [lastIssuedCertificates, setLastIssuedCertificates] = useState<
    Array<{ certHash: string; title: string; track: string }>
  >([]);
  const [crossTabSyncedAt, setCrossTabSyncedAt] = useState<number | null>(null);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const tabIdRef = useRef<string>(Math.random().toString(36).slice(2, 10));

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.warn('Service Worker registration note:', error);
    },
  });

  const refreshOfflineState = useCallback(async () => {
    try {
      const state = await syncQueueService.loadState(scope);
      setDownloadedLabs(state.labs);
      setDownloadedCourses(state.courses);
      setVisitedSnapshots(state.snapshots);
      setLessonNotes(state.notes);
      setQueueItems(state.queue);
      setStorage(state.storage);
      setMeta(state.meta);
    } catch (err) {
      console.warn('Failed to refresh encrypted offline store:', err);
    }
  }, [scope]);

  const broadcastStateChange = useCallback(
    (reason: string) => {
      if (channelRef.current) {
        try {
          channelRef.current.postMessage({
            type: 'state_updated',
            scope,
            reason,
            sourceTab: tabIdRef.current,
            ts: Date.now(),
          });
        } catch {
          // Ignore closed channel errors
        }
      }
    },
    [scope]
  );

  // Cross-tab BroadcastChannel listener
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channelRef.current = ch;

    ch.onmessage = (event: MessageEvent<{ type?: string; scope?: string; sourceTab?: string; ts?: number }>) => {
      const data = event.data;
      if (!data || data.sourceTab === tabIdRef.current) return;
      if (data.type === 'state_updated' && data.scope === scope) {
        setCrossTabSyncedAt(data.ts || Date.now());
        void refreshOfflineState();
      }
    };

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [refreshOfflineState, scope]);

  useEffect(() => {
    void refreshOfflineState();
  }, [refreshOfflineState]);

  const syncNow = useCallback(
    async (forceAll = true) => {
      if (!isOnline) {
        setSyncNotice('Offline mode active. Queued mutations will sync automatically when reconnected.');
        return { synced: 0, failed: 0, conflict: 0, requiresFirebaseAuth: false };
      }

      setIsSyncing(true);
      try {
        const res = await syncQueueService.flushQueue(scope, { forceAll });
        await refreshOfflineState();
        broadcastStateChange('flush_queue');

        if (res.issuedCertificates && res.issuedCertificates.length > 0) {
          setLastIssuedCertificates(res.issuedCertificates);
        }

        if (res.requiresFirebaseAuth && queueItems.some((q) => q.status === 'pending_sync' && q.type !== 'public_inquiry')) {
          setSyncNotice(
            'Demo preview mode: sign in with a registered Firebase account to write official grades to Firestore.'
          );
        } else if (res.issuedCertificates && res.issuedCertificates.length > 0) {
          setSyncNotice(
            `Synchronized ${res.synced} item(s) — Earned ${res.issuedCertificates.length} signed graduation certificate(s)!`
          );
        } else if (res.synced > 0) {
          setSyncNotice(
            `Synchronized ${res.synced} queued item${res.synced > 1 ? 's' : ''} — Official records confirmed.`
          );
        } else if (res.conflict > 0) {
          setSyncNotice(
            `${res.conflict} item flagged due to content version conflict. Inspect in Download Manager.`
          );
        } else if (res.failed > 0) {
          setSyncNotice(
            `${res.failed} item failed to sync and is scheduled for automatic backoff retry.`
          );
        }
        return res;
      } finally {
        setIsSyncing(false);
      }
    },
    [broadcastStateChange, isOnline, scope, refreshOfflineState, queueItems]
  );

  // Automatic background sync when connection returns + periodic retry check
  useEffect(() => {
    if (!isOnline) return;
    const hasPendingOrDue = queueItems.some(
      (item) =>
        item.status === 'pending_sync' ||
        (item.status === 'failed' && item.nextRetryAt <= Date.now())
    );
    if (hasPendingOrDue && !isSyncing) {
      void syncNow(false);
    }
  }, [isOnline, queueItems, isSyncing, syncNow]);

  useEffect(() => {
    if (!isOnline) return;
    const timer = setInterval(() => {
      const hasRetryDue = queueItems.some(
        (item) => item.status === 'failed' && item.nextRetryAt <= Date.now()
      );
      if (hasRetryDue && !isSyncing) {
        void syncNow(false);
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [isOnline, queueItems, isSyncing, syncNow]);

  const downloadFullLabPack = async () => {
    setIsBusy(true);
    try {
      await syncQueueService.downloadFullLabPack(scope);
      await refreshOfflineState();
      broadcastStateChange('download_full_pack');
      setSyncNotice('Offline Lab Pack (8 labs) encrypted & cached locally (14-day TTL).');
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setIsBusy(false);
    }
  };

  const downloadSingleLab = async (lab: OfflineLabDefinition) => {
    setIsBusy(true);
    try {
      await syncQueueService.downloadLab(scope, lab);
      await refreshOfflineState();
      broadcastStateChange('download_lab');
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setIsBusy(false);
    }
  };

  const removeLab = async (labId: string) => {
    setIsBusy(true);
    try {
      await syncQueueService.removeLab(scope, labId);
      await refreshOfflineState();
      broadcastStateChange('remove_lab');
    } finally {
      setIsBusy(false);
    }
  };

  const removeAllLabs = async () => {
    setIsBusy(true);
    try {
      await syncQueueService.removeAllLabs(scope);
      await refreshOfflineState();
      broadcastStateChange('remove_all_labs');
      setSyncNotice('Offline Lab Pack removed from local storage.');
    } finally {
      setIsBusy(false);
    }
  };

  const downloadCoursePack = async (course: OfflineCourseSummaryPack) => {
    setIsBusy(true);
    try {
      await syncQueueService.downloadCoursePack(scope, course);
      await refreshOfflineState();
      broadcastStateChange('download_course');
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setIsBusy(false);
    }
  };

  const downloadAllCourses = async () => {
    setIsBusy(true);
    try {
      await syncQueueService.downloadAllCourses(scope);
      await refreshOfflineState();
      broadcastStateChange('download_all_courses');
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setIsBusy(false);
    }
  };

  const removeCourse = async (courseId: string) => {
    setIsBusy(true);
    try {
      await syncQueueService.removeCourse(scope, courseId);
      await refreshOfflineState();
      broadcastStateChange('remove_course');
    } finally {
      setIsBusy(false);
    }
  };

  const recordPageSnapshot = useCallback(
    async <T = unknown,>(input: {
      routeKey: string;
      path: string;
      title: string;
      data: T;
    }): Promise<DecryptedPageSnapshot<T> | null> => {
      try {
        const snap = await syncQueueService.saveVisitedPageSnapshot<T>(scope, input);
        await refreshOfflineState();
        broadcastStateChange('snapshot_saved');
        return snap;
      } catch (err) {
        setSyncNotice(err instanceof Error ? err.message : 'Failed to cache page snapshot');
        return null;
      }
    },
    [broadcastStateChange, refreshOfflineState, scope]
  );

  const getPageSnapshot = useCallback(
    async <T = unknown,>(routeKey: string) => {
      return syncQueueService.getVisitedPageSnapshot<T>(scope, routeKey);
    },
    [scope]
  );

  const evictPageSnapshot = useCallback(
    async (routeKey: string) => {
      await syncQueueService.removeVisitedPageSnapshot(scope, routeKey);
      await refreshOfflineState();
      broadcastStateChange('snapshot_evicted');
    },
    [broadcastStateChange, refreshOfflineState, scope]
  );

  const clearVisitedSnapshots = useCallback(async () => {
    await syncQueueService.clearVisitedPageSnapshots(scope);
    await refreshOfflineState();
    broadcastStateChange('snapshots_cleared');
    setSyncNotice('Visited page snapshots evicted from encrypted cache.');
  }, [broadcastStateChange, refreshOfflineState, scope]);

  const saveLessonNote = useCallback(
    async (input: { lessonId: string; courseId: string; text: string }) => {
      const saved = await syncQueueService.saveLessonNote(scope, input);
      await refreshOfflineState();
      broadcastStateChange('lesson_note_saved');
      return saved;
    },
    [broadcastStateChange, refreshOfflineState, scope]
  );

  const getLessonNote = useCallback(
    async (lessonId: string) => {
      return syncQueueService.getLessonNote(scope, lessonId);
    },
    [scope]
  );

  const checkContentVersions = async () => {
    if (!isOnline) {
      setSyncNotice('Reconnect to run a live manifest version check.');
      return;
    }
    setIsBusy(true);
    try {
      const check = await syncQueueService.checkContentVersions(scope);
      await refreshOfflineState();
      broadcastStateChange('version_check');
      if (check.outdatedLabIds.length === 0) {
        setSyncNotice(`All cached labs match canonical manifest v${check.manifestVersion}.`);
      } else {
        setSyncNotice(
          `${check.outdatedLabIds.length} cached lab(s) outdated. Re-download before submitting graded work.`
        );
      }
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Version check failed');
    } finally {
      setIsBusy(false);
    }
  };

  const withEnqueue = useCallback(
    async <T extends DecryptedSyncQueueItem>(fn: () => Promise<T>): Promise<T> => {
      const item = await fn();
      await refreshOfflineState();
      broadcastStateChange('enqueue');
      if (!isOnline) {
        void registerBackgroundSyncTag();
      } else {
        void syncNow(true);
      }
      return item;
    },
    [broadcastStateChange, isOnline, refreshOfflineState, syncNow]
  );

  const enqueueLabAttempt: OfflineContextValue['enqueueLabAttempt'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueLabAttempt(scope, input));

  const enqueueHardware3dRun: OfflineContextValue['enqueueHardware3dRun'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueHardware3dRun(scope, input));

  const enqueueQuizAttempt: OfflineContextValue['enqueueQuizAttempt'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueQuizAttempt(scope, input));

  const enqueueCourseProgress: OfflineContextValue['enqueueCourseProgress'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueCourseProgress(scope, input));

  const enqueueProfileUpdate: OfflineContextValue['enqueueProfileUpdate'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueProfileUpdate(scope, input));

  const enqueueInstructorGrade: OfflineContextValue['enqueueInstructorGrade'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueInstructorGrade(scope, input));

  const enqueueInstructorAttendance: OfflineContextValue['enqueueInstructorAttendance'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueInstructorAttendance(scope, input));

  const enqueueInstructorLabDraft: OfflineContextValue['enqueueInstructorLabDraft'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueInstructorLabDraft(scope, input));

  const enqueueLabEquipmentUpdate: OfflineContextValue['enqueueLabEquipmentUpdate'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueLabEquipmentUpdate(scope, input));

  const enqueueLabMaintenanceLog: OfflineContextValue['enqueueLabMaintenanceLog'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueLabMaintenanceLog(scope, input));

  const enqueueLabSparesAdjust: OfflineContextValue['enqueueLabSparesAdjust'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueLabSparesAdjust(scope, input));

  const enqueueOrgSeatAction: OfflineContextValue['enqueueOrgSeatAction'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueOrgSeatAction(scope, input));

  const enqueueGuardianAck: OfflineContextValue['enqueueGuardianAck'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueGuardianAck(scope, input));

  const enqueuePublicInquiry: OfflineContextValue['enqueuePublicInquiry'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueuePublicInquiry(scope, input));

  const enqueueFlashcardReview: OfflineContextValue['enqueueFlashcardReview'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueFlashcardReview(scope, input));

  const enqueueStudyPlanStep: OfflineContextValue['enqueueStudyPlanStep'] = async (input) =>
    withEnqueue(() => syncQueueService.enqueueStudyPlanStep(scope, input));

  const retryItem = async (itemId: string) => {
    setIsSyncing(true);
    try {
      await syncQueueService.retrySingleItem(scope, itemId);
      await refreshOfflineState();
      broadcastStateChange('retry_item');
    } finally {
      setIsSyncing(false);
    }
  };

  const resolveConflictRetry = async (itemId: string) => {
    setIsSyncing(true);
    try {
      const res = await syncQueueService.resolveConflictWithLatest(scope, itemId);
      await refreshOfflineState();
      broadcastStateChange('resolve_conflict');
      if (res.synced > 0) {
        setSyncNotice('Updated pack version & synchronized conflicted item successfully.');
      } else if (res.requiresFirebaseAuth) {
        setSyncNotice('Sign in with a verified Firebase account to submit resolved items.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const discardConflictItem = async (itemId: string) => {
    await syncQueueService.removeItem(itemId);
    await refreshOfflineState();
    broadcastStateChange('discard_conflict');
    setSyncNotice('Conflicted local item discarded.');
  };

  const clearSyncedItems = async () => {
    await syncQueueService.clearSyncedItems(scope);
    await refreshOfflineState();
    broadcastStateChange('clear_synced');
  };

  const removeQueueItem = async (itemId: string) => {
    await syncQueueService.removeItem(itemId);
    await refreshOfflineState();
    broadcastStateChange('remove_item');
  };

  const downloadedLabIds = useMemo(
    () => new Set(downloadedLabs.map((l) => l.lab.id)),
    [downloadedLabs]
  );

  const downloadedCourseIds = useMemo(
    () => new Set(downloadedCourses.map((c) => c.course.id)),
    [downloadedCourses]
  );

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        scope,
        downloadedLabs,
        downloadedLabIds,
        downloadedCourses,
        downloadedCourseIds,
        visitedSnapshots,
        lessonNotes,
        queueItems,
        storage,
        meta,
        isBusy,
        isSyncing,
        syncNotice,
        crossTabSyncedAt,
        needRefresh,
        offlineReady,
        dismissRefresh: () => setNeedRefresh(false),
        applyServiceWorkerUpdate: () => updateServiceWorker(true),
        refreshOfflineState,
        downloadFullLabPack,
        downloadSingleLab,
        removeLab,
        removeAllLabs,
        downloadCoursePack,
        downloadAllCourses,
        removeCourse,
        recordPageSnapshot,
        getPageSnapshot,
        evictPageSnapshot,
        clearVisitedSnapshots,
        saveLessonNote,
        getLessonNote,
        checkContentVersions,
        enqueueLabAttempt,
        enqueueHardware3dRun,
        enqueueQuizAttempt,
        enqueueCourseProgress,
        enqueueProfileUpdate,
        enqueueInstructorGrade,
        enqueueInstructorAttendance,
        enqueueInstructorLabDraft,
        enqueueLabEquipmentUpdate,
        enqueueLabMaintenanceLog,
        enqueueLabSparesAdjust,
        enqueueOrgSeatAction,
        enqueueGuardianAck,
        enqueuePublicInquiry,
        enqueueFlashcardReview,
        enqueueStudyPlanStep,
        syncNow,
        lastIssuedCertificates,
        clearLastIssuedCertificates: () => setLastIssuedCertificates([]),
        retryItem,
        resolveConflictRetry,
        discardConflictItem,
        clearSyncedItems,
        removeQueueItem,
        clearSyncNotice: () => setSyncNotice(null),
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
};

export const useOffline = () => {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used within an OfflineProvider');
  return ctx;
};
