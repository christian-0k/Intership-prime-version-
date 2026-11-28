import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  assignStepScheduleDates,
  computeSm2NextState,
  recalculateDailyStudyGoal,
  toCalendarDateIso,
  type DailyGoalSnapshot,
  type FlashcardRecord,
  type Sm2Quality,
  type StudyMilestoneRecord,
  type StudyMilestoneStatus,
  type StudyPlanRecord,
  type StudyPlanStep,
} from '../../shared/phase5';
import type { CohortRecord } from '../../shared/cohortAnalytics';
import { auth, getAuthHeaders } from '../lib/firebase';
import { firestoreService } from '../services/firestoreService';
import { useAuth } from './AuthContext';
import { useLanguage } from './LanguageContext';
import { useOffline } from './OfflineContext';

interface CachedStudyBundle {
  plans: StudyPlanRecord[];
  milestones: StudyMilestoneRecord[];
  cohorts: CohortRecord[];
  cards: FlashcardRecord[];
  weakestDomains: string[];
  completedLabTitles: string[];
  recentScores: number[];
}

const DEFAULT_WEAK_DOMAINS = [
  'Multi-Area OSPF Routing Protocols',
  'IPv4/IPv6 Binary Subnetting',
  'ATX Power Delivery & POST Diagnostics',
];

interface StudyGoalContextValue {
  plans: StudyPlanRecord[];
  activePlan: StudyPlanRecord | null;
  milestones: StudyMilestoneRecord[];
  cohorts: CohortRecord[];
  cards: FlashcardRecord[];
  weakestDomains: string[];
  completedLabTitles: string[];
  recentScores: number[];
  dailyGoal: DailyGoalSnapshot;
  loading: boolean;
  generatingPlan: boolean;
  generatingDeck: boolean;
  refreshStudyGoal: () => Promise<void>;
  generateAdaptivePlan: (targetCertOverride?: string) => Promise<StudyPlanRecord>;
  togglePlanStep: (step: StudyPlanStep) => Promise<{ queuedOffline: boolean }>;
  saveMilestone: (input: {
    id?: string;
    titleEn: string;
    titleFr?: string;
    targetCert: string;
    track: 'networking' | 'maintenance' | 'dual';
    targetDate: string;
    targetReadiness: number;
    status?: StudyMilestoneStatus;
  }) => Promise<StudyMilestoneRecord>;
  removeMilestone: (milestoneId: string) => Promise<void>;
  generateFlashcards: (count?: number) => Promise<FlashcardRecord[]>;
  rateFlashcard: (
    card: FlashcardRecord,
    quality: Sm2Quality
  ) => Promise<{ nextIntervalDays: number; queuedOffline: boolean }>;
}

const StudyGoalContext = createContext<StudyGoalContextValue | undefined>(undefined);

function readStudyCache(userId: string): CachedStudyBundle | null {
  try {
    const raw = localStorage.getItem(`netmentor_study_bundle_${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedStudyBundle;
  } catch {
    return null;
  }
}

function writeStudyCache(userId: string, bundle: CachedStudyBundle) {
  try {
    localStorage.setItem(`netmentor_study_bundle_${userId}`, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export const StudyGoalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const { isOnline, queueItems, enqueueFlashcardReview, enqueueStudyPlanStep } = useOffline();

  const [plans, setPlans] = useState<StudyPlanRecord[]>([]);
  const [milestones, setMilestones] = useState<StudyMilestoneRecord[]>([]);
  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [cards, setCards] = useState<FlashcardRecord[]>([]);
  const [weakestDomains, setWeakestDomains] = useState<string[]>(DEFAULT_WEAK_DOMAINS);
  const [completedLabTitles, setCompletedLabTitles] = useState<string[]>([]);
  const [recentScores, setRecentScores] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [generatingDeck, setGeneratingDeck] = useState(false);

  const isLearnerSurfaceEligible =
    Boolean(user?.id) &&
    user?.status === 'active' &&
    (user.role === 'student' || user.role === 'system_admin');

  const persistCache = useCallback(
    (partial: Partial<CachedStudyBundle>) => {
      if (!user?.id) return;
      const current = readStudyCache(user.id) || {
        plans,
        milestones,
        cohorts,
        cards,
        weakestDomains,
        completedLabTitles,
        recentScores,
      };
      writeStudyCache(user.id, { ...current, ...partial });
    },
    [cards, cohorts, completedLabTitles, milestones, plans, recentScores, user?.id, weakestDomains]
  );

  const refreshStudyGoal = useCallback(async () => {
    if (!user?.id || !isLearnerSurfaceEligible) {
      setPlans([]);
      setMilestones([]);
      setCohorts([]);
      setCards([]);
      setCompletedLabTitles([]);
      setRecentScores([]);
      setLoading(false);
      return;
    }

    const cached = readStudyCache(user.id);
    if (cached) {
      setPlans(cached.plans || []);
      setMilestones(cached.milestones || []);
      setCohorts(cached.cohorts || []);
      setCards(cached.cards || []);
      if (Array.isArray(cached.weakestDomains) && cached.weakestDomains.length > 0) {
        setWeakestDomains(cached.weakestDomains);
      }
      setCompletedLabTitles(cached.completedLabTitles || []);
      setRecentScores(cached.recentScores || []);
    }

    if (!isOnline || !auth.currentUser) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [loadedPlans, loadedMilestones, loadedCohorts, loadedCards, attempts, subs] =
        await Promise.all([
          firestoreService.listStudyPlans(user.id).catch(() => []),
          firestoreService.listStudyMilestones(user.id).catch(() => []),
          firestoreService.listCohorts().catch(() => []),
          firestoreService.listFlashcards(user.id).catch(() => []),
          firestoreService.listQuizAttempts(user.id).catch(() => []),
          firestoreService.getUserLabSubmissions(user.id).catch(() => []),
        ]);

      const domainTotals = new Map<string, { sum: number; count: number }>();
      const scores: number[] = [];
      for (const att of attempts) {
        if (typeof att.percentage === 'number') {
          scores.push(att.percentage);
        }
        for (const bd of att.domainBreakdown || []) {
          const pct = bd.total > 0 ? Math.round((bd.correct / bd.total) * 100) : 0;
          const prev = domainTotals.get(bd.domain) || { sum: 0, count: 0 };
          domainTotals.set(bd.domain, { sum: prev.sum + pct, count: prev.count + 1 });
        }
      }

      let nextWeak = DEFAULT_WEAK_DOMAINS;
      if (domainTotals.size > 0) {
        const ranked = Array.from(domainTotals.entries())
          .map(([domain, val]) => ({ domain, avg: val.sum / val.count }))
          .sort((a, b) => a.avg - b.avg)
          .slice(0, 3)
          .map((item) => item.domain);
        if (ranked.length > 0) {
          nextWeak = ranked;
        }
      }

      const cleared = Array.from(
        new Set(subs.filter((s) => s.score >= 70).map((s) => s.labTitle))
      ).slice(0, 20);
      for (const s of subs) {
        if (typeof s.score === 'number') scores.push(s.score);
      }
      const boundedScores = scores.slice(0, 10);

      setPlans(loadedPlans);
      setMilestones(loadedMilestones);
      setCohorts(loadedCohorts);
      setCards(loadedCards);
      setWeakestDomains(nextWeak);
      setCompletedLabTitles(cleared);
      setRecentScores(boundedScores);

      writeStudyCache(user.id, {
        plans: loadedPlans,
        milestones: loadedMilestones,
        cohorts: loadedCohorts,
        cards: loadedCards,
        weakestDomains: nextWeak,
        completedLabTitles: cleared,
        recentScores: boundedScores,
      });
    } finally {
      setLoading(false);
    }
  }, [isLearnerSurfaceEligible, isOnline, user?.id]);

  useEffect(() => {
    void refreshStudyGoal();
  }, [refreshStudyGoal]);

  const activePlan = plans[0] || null;

  // Include offline queued passed attempts in live recalculation count
  const offlineCompletedLabsBoost = useMemo(
    () =>
      queueItems.filter(
        (q) =>
          q.status !== 'synced' &&
          (q.type === 'lab_attempt' || q.type === 'hardware_3d') &&
          q.passed
      ).length,
    [queueItems]
  );

  const dailyGoal = useMemo<DailyGoalSnapshot>(() => {
    return recalculateDailyStudyGoal({
      plan: activePlan,
      milestones,
      cohorts,
      userId: user?.id || 'anonymous',
      cards,
      recentScores,
      completedLabsCount: completedLabTitles.length + offlineCompletedLabsBoost,
    });
  }, [
    activePlan,
    cards,
    cohorts,
    completedLabTitles.length,
    milestones,
    offlineCompletedLabsBoost,
    recentScores,
    user?.id,
  ]);

  const scheduledActivePlan = useMemo<StudyPlanRecord | null>(() => {
    if (!activePlan) return null;
    const datedSteps = assignStepScheduleDates(
      activePlan.steps,
      dailyGoal.nextMilestone?.targetDate || activePlan.primaryMilestoneDate || null,
      dailyGoal.todayIso
    );
    return {
      ...activePlan,
      steps: datedSteps,
      dailyGoalMinutes: dailyGoal.dailyMinutesTarget,
      completedMinutesToday: dailyGoal.completedMinutesToday,
      pacingStatus: dailyGoal.pacingStatus,
      lastCalculatedDate: dailyGoal.todayIso,
    };
  }, [activePlan, dailyGoal]);

  const generateAdaptivePlan = useCallback(
    async (targetCertOverride?: string): Promise<StudyPlanRecord> => {
      if (!user?.id) {
        throw new Error('Sign in required to generate an adaptive study plan.');
      }
      setGeneratingPlan(true);
      try {
        const headers = auth.currentUser
          ? await getAuthHeaders()
          : { 'Content-Type': 'application/json' };
        const resp = await fetch('/api/tutor/study-plan', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            track: user.track === 'maintenance' || user.track === 'networking' ? user.track : 'dual',
            targetCert: targetCertOverride || dailyGoal.nextMilestone?.targetCert,
            weakestDomains,
            completedLabs: completedLabTitles,
            upcomingMilestones: dailyGoal.allActiveMilestones.slice(0, 6).map((m) => ({
              id: m.id,
              title: language === 'fr' ? m.titleFr : m.titleEn,
              targetCert: m.targetCert,
              targetDate: m.targetDate,
              daysRemaining: m.daysRemaining,
              source: m.source,
              targetReadiness: m.targetReadiness,
            })),
            dueFlashcardsCount: dailyGoal.dueFlashcardsCount,
            recentScores,
            language,
          }),
        });

        const body = await resp.json().catch(() => ({}));
        if (!resp.ok || !body.plan) {
          throw new Error(body.error || 'Failed to build adaptive study plan');
        }

        const plan: StudyPlanRecord = {
          ...body.plan,
          userId: user.id,
        };
        if (auth.currentUser && isOnline) {
          await firestoreService.saveStudyPlan(plan);
        }
        const nextPlans = [plan, ...plans.filter((p) => p.id !== plan.id)];
        setPlans(nextPlans);
        persistCache({ plans: nextPlans });
        return plan;
      } finally {
        setGeneratingPlan(false);
      }
    },
    [
      completedLabTitles,
      dailyGoal.allActiveMilestones,
      dailyGoal.dueFlashcardsCount,
      dailyGoal.nextMilestone?.targetCert,
      isOnline,
      language,
      persistCache,
      plans,
      recentScores,
      user?.id,
      user?.track,
      weakestDomains,
    ]
  );

  const togglePlanStep = useCallback(
    async (step: StudyPlanStep): Promise<{ queuedOffline: boolean }> => {
      if (!activePlan || !user?.id) return { queuedOffline: false };
      const nextCompleted = !step.completed;
      const nowIso = new Date().toISOString();

      const nextSteps = assignStepScheduleDates(
        activePlan.steps,
        dailyGoal.nextMilestone?.targetDate || activePlan.primaryMilestoneDate || null,
        dailyGoal.todayIso
      ).map((s) =>
        s.id === step.id
          ? {
              ...s,
              completed: nextCompleted,
              completedAt: nextCompleted ? nowIso : undefined,
            }
          : s
      );

      const provisionalPlan: StudyPlanRecord = {
        ...activePlan,
        steps: nextSteps,
        updatedAt: nowIso,
      };
      const recalculated = recalculateDailyStudyGoal({
        plan: provisionalPlan,
        milestones,
        cohorts,
        userId: user.id,
        cards,
        recentScores,
        completedLabsCount: completedLabTitles.length + offlineCompletedLabsBoost,
      });

      const finalizedPlan: StudyPlanRecord = {
        ...provisionalPlan,
        primaryMilestoneId: recalculated.nextMilestone?.id || activePlan.primaryMilestoneId,
        primaryMilestoneDate:
          recalculated.nextMilestone?.targetDate || activePlan.primaryMilestoneDate,
        dailyGoalMinutes: recalculated.dailyMinutesTarget,
        completedMinutesToday: recalculated.completedMinutesToday,
        lastCalculatedDate: recalculated.todayIso,
        pacingStatus: recalculated.pacingStatus,
      };

      const nextPlans = plans.map((p) => (p.id === finalizedPlan.id ? finalizedPlan : p));
      setPlans(nextPlans);
      persistCache({ plans: nextPlans });

      if (!isOnline || !auth.currentUser) {
        await enqueueStudyPlanStep({
          planId: activePlan.id,
          stepId: step.id,
          stepTitle: language === 'fr' ? step.titleFr : step.titleEn,
          completed: nextCompleted,
        });
        return { queuedOffline: true };
      }

      try {
        await firestoreService.toggleStudyPlanStep(activePlan, step.id, nextCompleted, {
          dailyGoalMinutes: recalculated.dailyMinutesTarget,
          completedMinutesToday: recalculated.completedMinutesToday,
          lastCalculatedDate: recalculated.todayIso,
          pacingStatus: recalculated.pacingStatus,
        });
        return { queuedOffline: false };
      } catch {
        await enqueueStudyPlanStep({
          planId: activePlan.id,
          stepId: step.id,
          stepTitle: language === 'fr' ? step.titleFr : step.titleEn,
          completed: nextCompleted,
        });
        return { queuedOffline: true };
      }
    },
    [
      activePlan,
      cards,
      cohorts,
      completedLabTitles.length,
      dailyGoal.nextMilestone?.targetDate,
      dailyGoal.todayIso,
      enqueueStudyPlanStep,
      isOnline,
      language,
      milestones,
      offlineCompletedLabsBoost,
      persistCache,
      plans,
      recentScores,
      user?.id,
    ]
  );

  const syncActivePlanPacing = useCallback(
    async (nextMilestones: StudyMilestoneRecord[]) => {
      if (!activePlan || !user?.id) return;
      const nextSnap = recalculateDailyStudyGoal({
        plan: activePlan,
        milestones: nextMilestones,
        cohorts,
        userId: user.id,
        cards,
        recentScores,
        completedLabsCount: completedLabTitles.length + offlineCompletedLabsBoost,
      });
      const reschedSteps = assignStepScheduleDates(
        activePlan.steps.map((s) => (s.completed ? s : { ...s, scheduledDate: undefined })),
        nextSnap.nextMilestone?.targetDate || null,
        nextSnap.todayIso
      );
      const updatedPlan: StudyPlanRecord = {
        ...activePlan,
        steps: reschedSteps,
        primaryMilestoneId: nextSnap.nextMilestone?.id,
        primaryMilestoneDate: nextSnap.nextMilestone?.targetDate,
        dailyGoalMinutes: nextSnap.dailyMinutesTarget,
        completedMinutesToday: nextSnap.completedMinutesToday,
        lastCalculatedDate: nextSnap.todayIso,
        pacingStatus: nextSnap.pacingStatus,
        updatedAt: new Date().toISOString(),
      };
      const nextPlans = plans.map((p) => (p.id === updatedPlan.id ? updatedPlan : p));
      setPlans(nextPlans);
      persistCache({ plans: nextPlans });
      if (isOnline && auth.currentUser) {
        await firestoreService.saveStudyPlan(updatedPlan).catch(() => undefined);
      }
    },
    [
      activePlan,
      cards,
      cohorts,
      completedLabTitles.length,
      isOnline,
      offlineCompletedLabsBoost,
      persistCache,
      plans,
      recentScores,
      user?.id,
    ]
  );

  const saveMilestone = useCallback(
    async (input: {
      id?: string;
      titleEn: string;
      titleFr?: string;
      targetCert: string;
      track: 'networking' | 'maintenance' | 'dual';
      targetDate: string;
      targetReadiness: number;
      status?: StudyMilestoneStatus;
    }): Promise<StudyMilestoneRecord> => {
      if (!user?.id) throw new Error('Sign in required to save milestones.');
      const nowIso = new Date().toISOString();
      const draft: StudyMilestoneRecord = {
        id:
          input.id ||
          `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        userId: user.id,
        titleEn: input.titleEn.trim(),
        titleFr: (input.titleFr || input.titleEn).trim(),
        targetCert: input.targetCert.trim(),
        track: input.track,
        targetDate: input.targetDate.slice(0, 10),
        targetReadiness: Math.max(50, Math.min(100, Math.round(input.targetReadiness))),
        status: input.status || 'active',
        source: 'learner',
        createdAt:
          milestones.find((m) => m.id === input.id)?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const saved =
        isOnline && auth.currentUser
          ? await firestoreService.saveStudyMilestone(draft)
          : draft;

      const nextMilestones = [
        ...milestones.filter((m) => m.id !== saved.id),
        saved,
      ].sort((a, b) => a.targetDate.localeCompare(b.targetDate));
      setMilestones(nextMilestones);
      persistCache({ milestones: nextMilestones });
      await syncActivePlanPacing(nextMilestones);
      return saved;
    },
    [isOnline, milestones, persistCache, syncActivePlanPacing, user?.id]
  );

  const removeMilestone = useCallback(
    async (milestoneId: string) => {
      if (!user?.id) return;
      if (isOnline && auth.currentUser) {
        await firestoreService.deleteStudyMilestone(milestoneId);
      }
      const nextMilestones = milestones.filter((m) => m.id !== milestoneId);
      setMilestones(nextMilestones);
      persistCache({ milestones: nextMilestones });
      await syncActivePlanPacing(nextMilestones);
    },
    [isOnline, milestones, persistCache, syncActivePlanPacing, user?.id]
  );

  const generateFlashcards = useCallback(
    async (count: number = 6): Promise<FlashcardRecord[]> => {
      if (!user?.id) throw new Error('Sign in required to generate flashcards.');
      setGeneratingDeck(true);
      try {
        const headers = auth.currentUser
          ? await getAuthHeaders()
          : { 'Content-Type': 'application/json' };
        const resp = await fetch('/api/tutor/flashcards/generate', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            track: user.track === 'maintenance' || user.track === 'networking' ? user.track : 'dual',
            focusDomains: weakestDomains,
            count,
          }),
        });
        const body = await resp.json().catch(() => ({}));
        if (!resp.ok || !Array.isArray(body.cards)) {
          throw new Error(body.error || 'Failed to generate SM-2 flashcard deck');
        }
        const normalized: FlashcardRecord[] = body.cards.map((c: FlashcardRecord) => ({
          ...c,
          userId: user.id,
        }));
        const saved =
          isOnline && auth.currentUser
            ? await firestoreService.saveFlashcardBatch(normalized)
            : normalized;
        const nextCards = [...saved, ...cards];
        setCards(nextCards);
        persistCache({ cards: nextCards });
        return saved;
      } finally {
        setGeneratingDeck(false);
      }
    },
    [cards, isOnline, persistCache, user?.id, user?.track, weakestDomains]
  );

  const rateFlashcard = useCallback(
    async (
      card: FlashcardRecord,
      quality: Sm2Quality
    ): Promise<{ nextIntervalDays: number; queuedOffline: boolean }> => {
      const next = computeSm2NextState(card, quality);
      const updatedCard: FlashcardRecord = {
        ...card,
        ...next,
        updatedAt: toCalendarDateIso() + new Date().toISOString().slice(10),
      };
      const nextCards = cards.map((c) => (c.id === card.id ? updatedCard : c));
      setCards(nextCards);
      persistCache({ cards: nextCards });

      if (!isOnline || !auth.currentUser) {
        await enqueueFlashcardReview({
          cardId: card.id,
          domain: card.domain,
          quality,
          ...next,
        });
        return { nextIntervalDays: next.intervalDays, queuedOffline: true };
      }

      try {
        await firestoreService.updateFlashcardSm2(card, quality);
        return { nextIntervalDays: next.intervalDays, queuedOffline: false };
      } catch {
        await enqueueFlashcardReview({
          cardId: card.id,
          domain: card.domain,
          quality,
          ...next,
        });
        return { nextIntervalDays: next.intervalDays, queuedOffline: true };
      }
    },
    [cards, enqueueFlashcardReview, isOnline, persistCache]
  );

  const value = useMemo<StudyGoalContextValue>(
    () => ({
      plans,
      activePlan: scheduledActivePlan,
      milestones,
      cohorts,
      cards,
      weakestDomains,
      completedLabTitles,
      recentScores,
      dailyGoal,
      loading,
      generatingPlan,
      generatingDeck,
      refreshStudyGoal,
      generateAdaptivePlan,
      togglePlanStep,
      saveMilestone,
      removeMilestone,
      generateFlashcards,
      rateFlashcard,
    }),
    [
      cards,
      cohorts,
      completedLabTitles,
      dailyGoal,
      generateAdaptivePlan,
      generateFlashcards,
      generatingDeck,
      generatingPlan,
      loading,
      milestones,
      plans,
      rateFlashcard,
      recentScores,
      refreshStudyGoal,
      removeMilestone,
      saveMilestone,
      scheduledActivePlan,
      togglePlanStep,
      weakestDomains,
    ]
  );

  return <StudyGoalContext.Provider value={value}>{children}</StudyGoalContext.Provider>;
};

export function useStudyGoal(): StudyGoalContextValue {
  const ctx = useContext(StudyGoalContext);
  if (!ctx) {
    throw new Error('useStudyGoal must be used within StudyGoalProvider');
  }
  return ctx;
}
