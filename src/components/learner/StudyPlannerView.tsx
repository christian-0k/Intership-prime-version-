import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  Compass,
  Cpu,
  Eye,
  Flag,
  HelpCircle,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  Terminal,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useStudyGoal } from '../../context/StudyGoalContext';
import {
  addCalendarDays,
  computeSm2NextState,
  toCalendarDateIso,
  type Sm2Quality,
  type StudyPlanStep,
} from '../../../shared/phase5';

type StudyTab = 'roadmap' | 'flashcards';

function formatShortDate(dateIso: string, lang: 'en' | 'fr'): string {
  const parsed = Date.parse(`${dateIso}T12:00:00.000Z`);
  if (Number.isNaN(parsed)) return dateIso;
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(parsed));
}

export const StudyPlannerView: React.FC = () => {
  const { user, navigateTo } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline } = useOffline();
  const {
    activePlan,
    cards,
    weakestDomains,
    dailyGoal,
    loading,
    generatingPlan,
    generatingDeck,
    generateAdaptivePlan,
    togglePlanStep,
    saveMilestone,
    removeMilestone,
    generateFlashcards,
    rateFlashcard,
  } = useStudyGoal();

  const [activeTab, setActiveTab] = useState<StudyTab>('roadmap');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add Milestone Drawer State
  const [showMilestoneForm, setShowMilestoneForm] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msTargetCert, setMsTargetCert] = useState(
    user?.track === 'maintenance'
      ? 'CompTIA A+ 220-1101/1102'
      : user?.track === 'networking'
      ? 'Cisco CCNA 200-301'
      : 'Cisco CCNA + CompTIA A+'
  );
  const [msTrack, setMsTrack] = useState<'networking' | 'maintenance' | 'dual'>(
    user?.track === 'maintenance' || user?.track === 'networking' ? user.track : 'dual'
  );
  const [msTargetDate, setMsTargetDate] = useState(() => addCalendarDays(toCalendarDateIso(), 14));
  const [msReadiness, setMsReadiness] = useState(80);
  const [savingMilestone, setSavingMilestone] = useState(false);

  // SM-2 2-Zone Stage State
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'due' | 'all'>('due');

  const nowMs = Date.now();
  const dueCards = useMemo(
    () => cards.filter((c) => new Date(c.nextReviewAt).getTime() <= nowMs),
    [cards, nowMs]
  );
  const masteredCount = useMemo(
    () => cards.filter((c) => c.repetitions >= 3 && c.intervalDays >= 6).length,
    [cards]
  );

  const deckQueue = useMemo(() => {
    if (reviewFilter === 'due' && dueCards.length > 0) return dueCards;
    return cards;
  }, [cards, dueCards, reviewFilter]);

  const currentCard = deckQueue[activeCardIdx] || deckQueue[0] || null;

  useEffect(() => {
    if (activeCardIdx >= deckQueue.length && deckQueue.length > 0) {
      setActiveCardIdx(0);
    }
  }, [activeCardIdx, deckQueue.length]);

  const handleGeneratePlan = async () => {
    if (!user?.id) return;
    if (!isOnline) {
      setErrorMsg(
        language === 'fr'
          ? 'Reconnectez-vous pour générer un nouveau plan IA adaptatif.'
          : 'Reconnect to generate a new AI adaptive study plan.'
      );
      return;
    }

    setErrorMsg(null);
    setStatusNote(null);
    try {
      await generateAdaptivePlan();
      setActiveTab('roadmap');
      setStatusNote(
        language === 'fr'
          ? 'Plan d’étude recalibré selon vos jalons et vos résultats.'
          : 'Adaptive study roadmap recalibrated against upcoming milestones and progress.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate study plan');
    }
  };

  const handleGenerateDeck = async () => {
    if (!user?.id) return;
    if (!isOnline) {
      setErrorMsg(
        language === 'fr'
          ? 'Reconnectez-vous pour générer de nouvelles cartes SM-2.'
          : 'Reconnect to generate new SM-2 flashcards.'
      );
      return;
    }

    setErrorMsg(null);
    setStatusNote(null);
    try {
      const saved = await generateFlashcards(6);
      setActiveTab('flashcards');
      setActiveCardIdx(0);
      setIsFlipped(false);
      setShowHint(false);
      setStatusNote(
        language === 'fr'
          ? `${saved.length} cartes ajoutées à votre file SM-2.`
          : `Added ${saved.length} flashcards to your SM-2 spaced-repetition deck.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate flashcard deck');
    }
  };

  const handleToggleStep = async (step: StudyPlanStep) => {
    const res = await togglePlanStep(step);
    if (res.queuedOffline) {
      setStatusNote(
        language === 'fr'
          ? 'Étape mise à jour localement et chiffrée pour synchronisation.'
          : 'Daily goal recalculated locally; step queued encrypted offline for sync.'
      );
    }
  };

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusNote(null);

    const todayIso = toCalendarDateIso();
    if (!msTitle.trim()) {
      setErrorMsg(
        language === 'fr' ? 'Veuillez saisir un titre pour le jalon.' : 'Enter a milestone title.'
      );
      return;
    }
    if (!msTargetDate || msTargetDate < todayIso) {
      setErrorMsg(
        language === 'fr'
          ? 'La date cible doit être aujourd’hui ou ultérieure.'
          : 'Target milestone date must be today or in the future.'
      );
      return;
    }

    setSavingMilestone(true);
    try {
      await saveMilestone({
        titleEn: msTitle.trim(),
        titleFr: msTitle.trim(),
        targetCert: msTargetCert.trim() || 'Cisco CCNA 200-301',
        track: msTrack,
        targetDate: msTargetDate,
        targetReadiness: msReadiness,
      });
      setMsTitle('');
      setShowMilestoneForm(false);
      setStatusNote(
        language === 'fr'
          ? 'Jalon enregistré — objectif quotidien recalculé automatiquement.'
          : 'Milestone saved — daily study minutes and schedule recalculated.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save milestone');
    } finally {
      setSavingMilestone(false);
    }
  };

  const handleMarkMilestoneAchieved = async (id: string) => {
    const target = dailyGoal.allActiveMilestones.find((m) => m.id === id);
    if (!target || target.source === 'cohort') return;
    try {
      await saveMilestone({
        id: target.id,
        titleEn: target.titleEn,
        titleFr: target.titleFr,
        targetCert: target.targetCert,
        track: target.track,
        targetDate: target.targetDate,
        targetReadiness: target.targetReadiness,
        status: 'achieved',
      });
      setStatusNote(
        language === 'fr'
          ? 'Jalon marqué comme atteint et objectifs recalculés.'
          : 'Milestone marked achieved and daily goals updated.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update milestone');
    }
  };

  const handleDeleteMilestone = async (id: string) => {
    try {
      await removeMilestone(id);
      setStatusNote(
        language === 'fr'
          ? 'Jalon supprimé et rythme quotidien mis à jour.'
          : 'Milestone removed and daily goal pacing updated.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove milestone');
    }
  };

  const handleOpenStepModule = (step: StudyPlanStep) => {
    if (step.actionType === 'hardware_3d') {
      navigateTo('hardware_labs');
    } else if (step.actionType === 'quiz') {
      navigateTo('quiz');
    } else if (step.actionType === 'flashcards') {
      setActiveTab('flashcards');
    } else if (step.actionType === 'reading') {
      navigateTo('learn');
    } else {
      navigateTo('labs', step.targetId ? { labId: step.targetId } : undefined);
    }
  };

  const handleRateCard = useCallback(
    async (quality: Sm2Quality) => {
      if (!currentCard) return;
      setIsFlipped(false);
      setShowHint(false);
      if (deckQueue.length > 1) {
        setActiveCardIdx((prev) => (prev + 1) % deckQueue.length);
      }
      const result = await rateFlashcard(currentCard, quality);
      if (result.queuedOffline) {
        setStatusNote(
          language === 'fr'
            ? `Révision SM-2 planifiée (+${result.nextIntervalDays}j) dans la file hors ligne.`
            : `SM-2 interval updated (+${result.nextIntervalDays}d) and queued offline.`
        );
      }
    },
    [currentCard, deckQueue.length, language, rateFlashcard]
  );

  // Keyboard shortcuts on Flashcard stage (Space = flip, 1-4 = Again/Hard/Good/Easy)
  useEffect(() => {
    if (activeTab !== 'flashcards' || !currentCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (isFlipped && e.key === '1') {
        void handleRateCard(0);
      } else if (isFlipped && e.key === '2') {
        void handleRateCard(1);
      } else if (isFlipped && e.key === '3') {
        void handleRateCard(2);
      } else if (isFlipped && e.key === '4') {
        void handleRateCard(3);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, currentCard, isFlipped, handleRateCard]);

  const completedStepsCount = activePlan
    ? activePlan.steps.filter((s) => s.completed).length
    : 0;
  const totalStepsCount = activePlan ? activePlan.steps.length : 0;

  const pacingLabel =
    dailyGoal.pacingStatus === 'ahead'
      ? t('study.ahead')
      : dailyGoal.pacingStatus === 'catch_up'
      ? t('study.catchUp')
      : t('study.onTrack');

  const pacingAccent =
    dailyGoal.pacingStatus === 'ahead'
      ? 'text-emerald-600 dark:text-emerald-400'
      : dailyGoal.pacingStatus === 'catch_up'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-cyan-600 dark:text-cyan-400';

  const progressBarAccent =
    dailyGoal.pacingStatus === 'ahead'
      ? 'bg-emerald-500'
      : dailyGoal.pacingStatus === 'catch_up'
      ? 'bg-amber-500'
      : 'bg-cyan-500';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('nav.dashboard')}</span>
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <Compass className="w-7 h-7 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <span>{t('study.title')}</span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {t('study.subtitle')}
            </p>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {t('study.dueQueue')}:{' '}
              <strong className="text-slate-900 dark:text-white">{dueCards.length}</strong>
              {' · '}
              {t('study.masteredCards')}:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {masteredCount}/{cards.length}
              </strong>
              {' · '}
              {language === 'fr' ? 'Étapes complétées' : 'Roadmap Progress'}:{' '}
              <strong className="text-cyan-600 dark:text-cyan-400">
                {completedStepsCount}/{totalStepsCount}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isOnline && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/40 text-xs font-mono text-amber-800 dark:text-amber-300">
                <WifiOff className="w-3.5 h-3.5" />
                <span>{language === 'fr' ? 'Hors ligne (SM-2 actif)' : 'Offline (SM-2 active)'}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleGeneratePlan()}
              disabled={generatingPlan}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-mono text-xs font-bold transition shadow-sm"
            >
              <Sparkles className={`w-4 h-4 ${generatingPlan ? 'animate-spin' : ''}`} />
              <span>{generatingPlan ? t('study.generatingPlan') : t('study.generatePlan')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleGenerateDeck()}
              disabled={generatingDeck}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-slate-800 dark:text-slate-100 font-mono text-xs font-bold transition"
            >
              <Layers
                className={`w-4 h-4 text-cyan-600 dark:text-cyan-400 ${
                  generatingDeck ? 'animate-spin' : ''
                }`}
              />
              <span>{t('study.generateDeck')}</span>
            </button>
          </div>
        </div>

        {/* Status / Error Feedback */}
        {statusNote && (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs font-mono text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
            <span>{statusNote}</span>
            <button type="button" onClick={() => setStatusNote(null)} className="underline">
              {language === 'fr' ? 'Fermer' : 'Dismiss'}
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs font-mono text-rose-800 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="underline">
              {language === 'fr' ? 'Fermer' : 'Dismiss'}
            </button>
          </div>
        )}

        {/* Primary Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('roadmap')}
              className={`px-4 py-2 rounded-lg font-bold transition flex items-center gap-2 ${
                activeTab === 'roadmap'
                  ? 'bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Plan d’Étude Adaptatif' : 'Adaptive Roadmap'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('flashcards')}
              className={`px-4 py-2 rounded-lg font-bold transition flex items-center gap-2 ${
                activeTab === 'flashcards'
                  ? 'bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                {language === 'fr' ? 'Cartes SM-2' : 'SM-2 Flashcards'} ({dueCards.length})
              </span>
            </button>
          </div>

          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {language === 'fr' ? 'Domaines ciblés' : 'Target Focus'}:{' '}
            <span className="text-slate-800 dark:text-slate-200 font-semibold">
              {weakestDomains.slice(0, 2).join(' · ')}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center font-mono text-xs text-slate-500 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-500" />
            <span>
              {language === 'fr' ? 'Chargement de votre programme...' : 'Loading study workspace...'}
            </span>
          </div>
        ) : activeTab === 'roadmap' ? (
          /* TAB 1: DAILY GOAL FOCUS + MILESTONES + ADAPTIVE ROADMAP */
          <div className="space-y-6">
            {/* Daily Goal & Nearest Milestone Horizon Band */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <Target className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    <span className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      {t('study.dailyGoal')}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className={`font-bold ${pacingAccent}`}>{pacingLabel}</span>
                    {dailyGoal.nextMilestone && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                          T{dailyGoal.nextMilestone.daysRemaining >= 0
                            ? `-${dailyGoal.nextMilestone.daysRemaining}d`
                            : `+${Math.abs(dailyGoal.nextMilestone.daysRemaining)}d`}{' '}
                          (
                          {language === 'fr'
                            ? dailyGoal.nextMilestone.titleFr
                            : dailyGoal.nextMilestone.titleEn}
                          )
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-baseline gap-2.5 tabular-nums">
                    <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                      {dailyGoal.completedMinutesToday} / {dailyGoal.dailyMinutesTarget} min
                    </span>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {dailyGoal.remainingMinutesToday > 0
                        ? language === 'fr'
                          ? `${dailyGoal.remainingMinutesToday} min restantes aujourd’hui`
                          : `${dailyGoal.remainingMinutesToday} min remaining today`
                        : language === 'fr'
                        ? 'Quota quotidien atteint'
                        : 'Daily quota achieved'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                  <div>
                    <span className="block text-[10px] uppercase text-slate-400">
                      {t('study.dueQueue')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('flashcards')}
                      className="font-bold text-cyan-700 dark:text-cyan-400 hover:underline"
                    >
                      {dailyGoal.dueFlashcardsCount}{' '}
                      {language === 'fr' ? 'cartes' : 'cards'} (~{dailyGoal.flashcardMinutesEstimate}m)
                    </button>
                  </div>
                  <div className="h-7 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
                  <div>
                    <span className="block text-[10px] uppercase text-slate-400">
                      {language === 'fr' ? 'Tâches du jour' : 'Focus Queue'}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {dailyGoal.tasksDueToday.length}{' '}
                      {dailyGoal.overdueTasksCount > 0 && (
                        <span className="text-amber-600 dark:text-amber-400">
                          ({dailyGoal.overdueTasksCount} {t('study.rolloverDue').toLowerCase()})
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${dailyGoal.progressPercent}%` }}
                    transition={{ duration: 0.18 }}
                    className={`h-full ${progressBarAccent}`}
                  />
                </div>
                {dailyGoal.capacityWarning && (
                  <p className="text-xs font-mono text-amber-700 dark:text-amber-300">
                    {language === 'fr'
                      ? 'Charge supérieure à 120 min/jour : objectif plafonné à 120 min pour préserver la rétention. Envisagez d’ajuster la date cible ou de prioriser les domaines faibles.'
                      : 'Backlog exceeds 120 min/day before your nearest milestone; daily quota is capped at 120 min to protect retention.'}
                  </p>
                )}
              </div>

              {/* Today's Priority Focus Tasks */}
              {dailyGoal.tasksDueToday.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">
                    {language === 'fr'
                      ? 'Actions prioritaires pour aujourd’hui'
                      : "Today's Scheduled Focus Actions"}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {dailyGoal.tasksDueToday.slice(0, 3).map((task) => {
                      const isRollover =
                        Boolean(task.scheduledDate) && task.scheduledDate! < dailyGoal.todayIso;
                      return (
                        <div
                          key={`today-${task.id}`}
                          className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => void handleToggleStep(task)}
                              className="mt-0.5 text-slate-400 hover:text-emerald-500 transition shrink-0"
                              aria-label="Complete today task"
                            >
                              <Circle className="w-4 h-4" />
                            </button>
                            <div>
                              <div className="text-xs font-bold text-slate-900 dark:text-white">
                                {language === 'fr' ? task.titleFr : task.titleEn}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                {task.domain} · {task.estimatedMinutes} min
                                {isRollover && (
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                    {' '}
                                    · {t('study.rolloverDue')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenStepModule(task)}
                            className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-cyan-700 dark:text-cyan-400 hover:underline self-start sm:self-center shrink-0"
                          >
                            <span>{t('study.launchAction')}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Upcoming Milestones & Cohort Deadlines */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Flag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t('study.milestones')}
                  </h2>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    ({dailyGoal.allActiveMilestones.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMilestoneForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-xs font-mono font-bold text-slate-800 dark:text-slate-100 transition"
                >
                  <Plus className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  <span>{t('study.addMilestone')}</span>
                </button>
              </div>

              {showMilestoneForm && (
                <form
                  onSubmit={(e) => void handleSaveMilestone(e)}
                  className="p-5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 space-y-4 font-mono text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {t('study.milestoneTitle')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={140}
                        value={msTitle}
                        onChange={(e) => setMsTitle(e.target.value)}
                        placeholder={
                          language === 'fr' ? 'Examen CCNA 200-301' : 'CCNA 200-301 Exam Attempt'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {t('study.targetCert')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={110}
                        value={msTargetCert}
                        onChange={(e) => setMsTargetCert(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {t('study.targetDate')}
                      </label>
                      <input
                        type="date"
                        required
                        min={toCalendarDateIso()}
                        value={msTargetDate}
                        onChange={(e) => setMsTargetDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                          Track
                        </label>
                        <select
                          value={msTrack}
                          onChange={(e) =>
                            setMsTrack(e.target.value as 'networking' | 'maintenance' | 'dual')
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        >
                          <option value="networking">CCNA</option>
                          <option value="maintenance">A+</option>
                          <option value="dual">Dual</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                          {language === 'fr' ? 'Cible %' : 'Goal %'}
                        </label>
                        <input
                          type="number"
                          min={50}
                          max={100}
                          value={msReadiness}
                          onChange={(e) => setMsReadiness(Number(e.target.value || 80))}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMilestoneForm(false)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      {language === 'fr' ? 'Annuler' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={savingMilestone}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold"
                    >
                      {savingMilestone
                        ? language === 'fr'
                          ? 'Enregistrement...'
                          : 'Saving...'
                        : t('study.saveMilestone')}
                    </button>
                  </div>
                </form>
              )}

              {dailyGoal.allActiveMilestones.length === 0 ? (
                <div className="p-6 text-xs font-mono text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    {language === 'fr'
                      ? 'Aucune échéance configurée — horizon glissant sur 7 jours actif.'
                      : 'No personal exam date or cohort deadline synced yet — using a 7-day rolling horizon.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMilestoneForm(true)}
                    className="text-cyan-700 dark:text-cyan-400 font-bold hover:underline self-start"
                  >
                    + {t('study.addMilestone')}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {dailyGoal.allActiveMilestones.map((ms) => {
                    const countdownText =
                      ms.daysRemaining === 0
                        ? language === 'fr'
                          ? "Aujourd'hui"
                          : 'Today'
                        : ms.daysRemaining > 0
                        ? `T-${ms.daysRemaining}d`
                        : `+${Math.abs(ms.daysRemaining)}d overdue`;
                    const isPrimary = dailyGoal.nextMilestone?.id === ms.id;

                    return (
                      <div
                        key={ms.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {language === 'fr' ? ms.titleFr : ms.titleEn}
                            </span>
                            {isPrimary && (
                              <span className="text-[11px] font-mono font-bold text-cyan-700 dark:text-cyan-400">
                                · {language === 'fr' ? 'Cible Prioritaire' : 'Primary Anchor'}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            {ms.source === 'cohort'
                              ? t('study.cohortDeadline')
                              : language === 'fr'
                              ? 'Jalon Personnel'
                              : 'Personal Target'}
                            {' · '}
                            {ms.targetCert}
                            {' · '}
                            {formatShortDate(ms.targetDate, language)} ({countdownText})
                            {' · '}
                            {ms.targetReadiness}% {language === 'fr' ? 'cible' : 'goal'}
                          </div>
                        </div>

                        {ms.source !== 'cohort' && (
                          <div className="flex items-center gap-2 text-xs font-mono shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleMarkMilestoneAchieved(ms.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200 transition"
                              title="Mark milestone achieved"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>{language === 'fr' ? 'Atteint' : 'Achieved'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMilestone(ms.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                              aria-label="Delete milestone"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {!activePlan ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4">
                <Compass className="w-10 h-10 text-cyan-500 mx-auto" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {language === 'fr'
                    ? 'Aucun plan adaptatif enregistré pour le moment'
                    : 'No Adaptive Study Plan Generated Yet'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
                  {language === 'fr'
                    ? 'Générez un plan adaptatif pour répartir vos laboratoires et révisions jusqu’à votre prochaine échéance.'
                    : 'Generate an adaptive study plan to distribute targeted labs and reviews smoothly up to your next milestone date.'}
                </p>
                <button
                  type="button"
                  onClick={() => void handleGeneratePlan()}
                  disabled={generatingPlan}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{t('study.generatePlan')}</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-mono uppercase tracking-wider text-cyan-600 dark:text-cyan-400 font-bold">
                      {activePlan.targetCert} · {activePlan.track.toUpperCase()}
                      {dailyGoal.nextMilestone
                        ? ` · ${formatShortDate(dailyGoal.nextMilestone.targetDate, language)}`
                        : ''}
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {language === 'fr' ? activePlan.summaryFr : activePlan.summaryEn}
                    </h2>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {completedStepsCount} / {totalStepsCount}{' '}
                      {language === 'fr' ? 'étapes terminées' : 'steps completed'}
                    </div>
                  </div>
                  <div className="w-full sm:w-48">
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-200"
                        style={{
                          width: `${
                            totalStepsCount > 0
                              ? Math.round((completedStepsCount / totalStepsCount) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activePlan.steps.map((step) => {
                    const ActionIcon =
                      step.actionType === 'hardware_3d'
                        ? Cpu
                        : step.actionType === 'cli_lab'
                        ? Terminal
                        : step.actionType === 'flashcards'
                        ? Layers
                        : BookOpen;

                    const isDueToday =
                      !step.completed &&
                      Boolean(step.scheduledDate) &&
                      step.scheduledDate === dailyGoal.todayIso;
                    const isOverdue =
                      !step.completed &&
                      Boolean(step.scheduledDate) &&
                      step.scheduledDate! < dailyGoal.todayIso;

                    return (
                      <div
                        key={step.id}
                        className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition ${
                          step.completed ? 'bg-slate-50/70 dark:bg-slate-950/40' : ''
                        }`}
                      >
                        <div className="flex items-start gap-3.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleStep(step)}
                            className="mt-0.5 text-slate-400 hover:text-emerald-500 transition shrink-0"
                            aria-label={
                              step.completed ? 'Mark step incomplete' : 'Mark step complete'
                            }
                          >
                            {step.completed ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>

                          <div className="space-y-1">
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-1.5">
                              {step.scheduledDate && (
                                <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 font-semibold">
                                  <Calendar className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                                  {formatShortDate(step.scheduledDate, language)}
                                </span>
                              )}
                              <span>
                                {step.scheduledDate ? '· ' : ''}
                                {language === 'fr' ? `Jour ${step.dayNumber}` : `Day ${step.dayNumber}`}
                                {' · '}
                                {step.domain}
                                {' · '}
                                {step.estimatedMinutes} min
                              </span>
                              {isOverdue && (
                                <span className="text-amber-600 dark:text-amber-400 font-bold">
                                  · {t('study.rolloverDue')}
                                </span>
                              )}
                              {isDueToday && (
                                <span className="text-cyan-600 dark:text-cyan-400 font-bold">
                                  · {language === 'fr' ? "Aujourd'hui" : 'Scheduled Today'}
                                </span>
                              )}
                            </div>
                            <h3
                              className={`text-sm font-bold ${
                                step.completed
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {language === 'fr' ? step.titleFr : step.titleEn}
                            </h3>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              {language === 'fr' ? step.rationaleFr : step.rationaleEn}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenStepModule(step)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 shrink-0 self-start sm:self-center transition"
                        >
                          <ActionIcon className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                          <span>{t('study.launchAction')}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* TAB 2: 2-ZONE SM-2 FLASHCARD STAGE */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => {
                    setReviewFilter('due');
                    setActiveCardIdx(0);
                    setIsFlipped(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg border transition ${
                    reviewFilter === 'due'
                      ? 'bg-cyan-50 dark:bg-cyan-950/50 border-cyan-400 dark:border-cyan-500/60 text-cyan-700 dark:text-cyan-300 font-bold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {t('study.dueQueue')} ({dueCards.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReviewFilter('all');
                    setActiveCardIdx(0);
                    setIsFlipped(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg border transition ${
                    reviewFilter === 'all'
                      ? 'bg-cyan-50 dark:bg-cyan-950/50 border-cyan-400 dark:border-cyan-500/60 text-cyan-700 dark:text-cyan-300 font-bold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {language === 'fr' ? 'Toutes' : 'All Cards'} ({cards.length})
                </button>
              </div>

              {deckQueue.length > 0 && (
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {activeCardIdx + 1} / {deckQueue.length} ·{' '}
                  {language === 'fr' ? 'Raccourcis : Espace / 1-4' : 'Shortcuts: Space / 1-4'}
                </span>
              )}
            </div>

            {!currentCard ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4">
                <Layers className="w-10 h-10 text-cyan-500 mx-auto" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {language === 'fr'
                    ? 'Aucune carte dans cette file'
                    : 'No Flashcards in This Review Queue'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  {language === 'fr'
                    ? 'Générez un nouveau jeu de cartes ciblé avec Gemini pour réviser vos domaines techniques.'
                    : 'Generate a targeted SM-2 flashcard deck with Gemini to drill key CLI & hardware concepts.'}
                </p>
                <button
                  type="button"
                  onClick={() => void handleGenerateDeck()}
                  disabled={generatingDeck}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-mono text-xs font-bold"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{t('study.generateDeck')}</span>
                </button>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-4">
                {/* Zone 1: Card Display Stage */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${currentCard.id}-${isFlipped ? 'back' : 'front'}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 min-h-[280px] flex flex-col justify-between shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                      <span>
                        {currentCard.domain} · EF {currentCard.easeFactor.toFixed(2)} ·{' '}
                        {currentCard.intervalDays}d
                      </span>
                      <span className="uppercase font-bold text-cyan-600 dark:text-cyan-400">
                        {isFlipped
                          ? language === 'fr'
                            ? 'RÉPONSE'
                            : 'ANSWER'
                          : language === 'fr'
                          ? 'QUESTION'
                          : 'PROMPT'}
                      </span>
                    </div>

                    <div className="py-8 text-center space-y-4">
                      <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                        {isFlipped
                          ? language === 'fr'
                            ? currentCard.backFr
                            : currentCard.backEn
                          : language === 'fr'
                          ? currentCard.frontFr
                          : currentCard.frontEn}
                      </p>

                      {!isFlipped &&
                        (currentCard.hintEn || currentCard.hintFr) &&
                        showHint && (
                          <p className="text-xs font-mono text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/40 rounded-lg px-4 py-2 inline-block">
                            {language === 'fr'
                              ? currentCard.hintFr || currentCard.hintEn
                              : currentCard.hintEn || currentCard.hintFr}
                          </p>
                        )}
                    </div>

                    <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                      {!isFlipped && (currentCard.hintEn || currentCard.hintFr) ? (
                        <button
                          type="button"
                          onClick={() => setShowHint((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 hover:text-cyan-600 dark:hover:text-cyan-400"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>{t('study.showHint')}</span>
                        </button>
                      ) : (
                        <span className="text-xs font-mono text-slate-400 tabular-nums">
                          {language === 'fr' ? 'Révisions' : 'Reviews'}: {currentCard.reviewCount}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => setIsFlipped((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-mono text-xs font-bold transition"
                      >
                        {isFlipped ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{language === 'fr' ? 'Voir Question' : 'Show Prompt'}</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>{t('study.flipCard')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </motion.div>
                </AnimatePresence>

                {/* Zone 2: SM-2 Rating Controls */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(
                    [
                      {
                        q: 0 as Sm2Quality,
                        label: t('study.again'),
                        keyHint: '1',
                        cls: 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60',
                      },
                      {
                        q: 1 as Sm2Quality,
                        label: t('study.hard'),
                        keyHint: '2',
                        cls: 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60',
                      },
                      {
                        q: 2 as Sm2Quality,
                        label: t('study.good'),
                        keyHint: '3',
                        cls: 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60',
                      },
                      {
                        q: 3 as Sm2Quality,
                        label: t('study.easy'),
                        keyHint: '4',
                        cls: 'border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-950/30 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-950/60',
                      },
                    ] as const
                  ).map((btn) => {
                    const preview = computeSm2NextState(currentCard, btn.q);
                    return (
                      <button
                        key={btn.q}
                        type="button"
                        disabled={!isFlipped}
                        onClick={() => void handleRateCard(btn.q)}
                        className={`rounded-xl border px-3 py-3 text-left font-mono transition disabled:opacity-45 disabled:cursor-not-allowed ${btn.cls}`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>{btn.label}</span>
                          <span className="opacity-60">[{btn.keyHint}]</span>
                        </div>
                        <div className="text-[11px] opacity-80 mt-0.5 tabular-nums">
                          +{preview.intervalDays}d
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
