import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Terminal,
  Cpu,
  Award,
  Play,
  ArrowRight,
  ShieldCheck,
  Bot,
  TrendingUp,
  LayoutDashboard,
  BrainCircuit,
  HardDriveDownload,
  WifiOff,
  Wifi,
  Film,
  User,
  AlertCircle,
  RefreshCw,
  MessageSquarePlus,
  CheckCircle2,
  Compass,
  QrCode,
  Target,
  Calendar,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useStudyGoal } from '../../context/StudyGoalContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { auth } from '../../lib/firebase';
import { AITutorView } from '../learner/AITutorView';
import {
  AiEscalationRecord,
  AttendanceRecord,
  firestoreService,
  GradeRecordItem,
  LabSubmissionRecord,
} from '../../services/firestoreService';

interface StudentDashboardProps {
  initialTab?: 'overview' | 'tutor';
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({ initialTab = 'overview' }) => {
  const { user, navigateTo, setSelectedLabId, currentView } = useAuth();
  const { t, language } = useLanguage();
  const { isOnline, downloadedLabs, queueItems } = useOffline();
  const pendingCount = queueItems.filter(
    (q) => q.status === 'pending_sync' || q.status === 'syncing'
  ).length;
  const [activeTab, setActiveTab] = useState<'overview' | 'tutor'>(
    currentView === 'tutor' ? 'tutor' : initialTab
  );

  const [submissions, setSubmissions] = useState<LabSubmissionRecord[]>([]);
  const [grades, setGrades] = useState<GradeRecordItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [escalations, setEscalations] = useState<AiEscalationRecord[]>([]);
  const [loadingTelemetry, setLoadingTelemetry] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLiveSync, setIsLiveSync] = useState<boolean>(false);

  const { dailyGoal } = useStudyGoal();
  const [showEscalateForm, setShowEscalateForm] = useState(false);
  const [escTopic, setEscTopic] = useState('');
  const [escQuestion, setEscQuestion] = useState('');
  const [submittingEsc, setSubmittingEsc] = useState(false);
  const [escNotice, setEscNotice] = useState<string | null>(null);

  const loadStudentTelemetry = useCallback(async () => {
    if (!user?.id || !isOnline) {
      setLoadingTelemetry(false);
      return;
    }
    setLoadingTelemetry(true);
    setLoadError(null);
    try {
      const [subsRes, gradesRes, attRes, escRes] = await Promise.all([
        firestoreService.getUserLabSubmissions(user.id),
        firestoreService.listUserGrades(user.id),
        firestoreService.fetchUserCohortAttendance(user.id),
        firestoreService.listAiEscalations(user.id),
      ]);
      setSubmissions(subsRes);
      setGrades(gradesRes);
      setAttendance(attRes);
      setEscalations(escRes);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : language === 'fr'
          ? 'Impossible de charger la télémétrie en direct depuis Firestore.'
          : 'Unable to load live learner telemetry from Firestore.'
      );
    } finally {
      setLoadingTelemetry(false);
    }
  }, [isOnline, language, user?.id]);

  useEffect(() => {
    void loadStudentTelemetry();
  }, [loadStudentTelemetry]);

  useEffect(() => {
    if (!isOnline || !user?.id || user.isDemoPersona || !auth.currentUser) {
      setIsLiveSync(false);
      return;
    }
    setIsLiveSync(true);
    const unsubSubs = firestoreService.subscribeUserLabSubmissions(
      user.id,
      (list) => {
        setSubmissions(list);
        setLoadingTelemetry(false);
      },
      () => {}
    );
    const unsubGrades = firestoreService.subscribeUserGrades(
      user.id,
      (list) => setGrades(list),
      () => {}
    );
    const unsubEsc = firestoreService.subscribeAiEscalations(
      user.id,
      (list) => setEscalations(list),
      () => {}
    );
    return () => {
      unsubSubs();
      unsubGrades();
      unsubEsc();
    };
  }, [isOnline, user?.id, user?.isDemoPersona]);

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    submissions: LabSubmissionRecord[];
    grades: GradeRecordItem[];
    attendance: AttendanceRecord[];
    escalations: AiEscalationRecord[];
  }>({
    routeKey: 'learner-dashboard',
    path: '/dashboard',
    title: 'Learner Dashboard Overview',
    data: {
      submissions,
      grades,
      attendance,
      escalations,
    },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data) {
      if (Array.isArray(cachedSnapshot.data.submissions)) {
        setSubmissions(cachedSnapshot.data.submissions);
      }
      if (Array.isArray(cachedSnapshot.data.grades)) {
        setGrades(cachedSnapshot.data.grades);
      }
      if (Array.isArray(cachedSnapshot.data.attendance)) {
        setAttendance(cachedSnapshot.data.attendance);
      }
      if (Array.isArray(cachedSnapshot.data.escalations)) {
        setEscalations(cachedSnapshot.data.escalations);
      }
      setLoadingTelemetry(false);
    }
  }, [cachedSnapshot, isOnline]);

  useEffect(() => {
    if (currentView === 'tutor') {
      setActiveTab('tutor');
    }
  }, [currentView]);

  const dynamicLabItems = useMemo(() => {
    const labMap = new Map<
      string,
      {
        labId: string;
        title: string;
        status: string;
        date: string;
        score: number;
      }
    >();

    for (const sub of submissions) {
      const pct = Math.round(
        ((sub.score || 0) / Math.max(1, sub.maxScore || 100)) * 100
      );
      const label =
        sub.status === 'graded'
          ? `GRADED (${pct}%)`
          : sub.status === 'flagged'
          ? `FLAGGED (${pct}%)`
          : sub.status === 'submitted'
          ? `SUBMITTED (${pct}%)`
          : `IN PROGRESS (${pct}%)`;
      labMap.set(sub.labId, {
        labId: sub.labId,
        title: sub.labTitle || sub.labId,
        status: label,
        date: sub.completedAt
          ? new Date(sub.completedAt).toLocaleDateString()
          : 'Recent',
        score: pct,
      });
    }

    for (const q of queueItems) {
      if (q.type === 'lab_attempt') {
        const score = q.officialScore ?? q.localScore ?? 0;
        const label =
          q.status === 'synced'
            ? `${q.passed ? 'PASSED' : 'REVIEW'} (${score}%)`
            : `${q.status === 'conflict' ? 'CONFLICT' : 'PENDING SYNC'} (${score}%)`;
        labMap.set(q.targetId, {
          labId: q.targetId,
          title: q.title,
          status: label,
          date: new Date(q.createdAt).toLocaleTimeString(),
          score,
        });
      }
    }

    return Array.from(labMap.values()).slice(0, 6);
  }, [submissions, queueItems]);

  const attendanceSummary = useMemo(() => {
    if (attendance.length === 0) {
      return { rate: null as number | null, presentCount: 0, total: 0 };
    }
    const presentCount = attendance.filter(
      (r) => r.status === 'present' || r.status === 'excused'
    ).length;
    return {
      rate: Math.round((presentCount / attendance.length) * 100),
      presentCount,
      total: attendance.length,
    };
  }, [attendance]);

  const effectiveReadiness = useMemo(() => {
    const base = user?.certReadiness ?? 0;
    const passedQueued = queueItems.filter(
      (q) => (q.type === 'lab_attempt' || q.type === 'quiz_attempt') && q.passed
    ).length;
    if (base > 0) {
      return Math.min(100, base + passedQueued * 2);
    }
    if (grades.length > 0) {
      const avg = Math.round(grades.reduce((acc, g) => acc + g.score, 0) / grades.length);
      return Math.min(100, avg + passedQueued * 2);
    }
    if (submissions.length > 0) {
      const avg = Math.round(
        submissions.reduce((acc, s) => acc + (s.score || 0), 0) / submissions.length
      );
      return Math.min(100, avg + passedQueued * 2);
    }
    return Math.min(100, passedQueued * 10);
  }, [grades, queueItems, submissions, user?.certReadiness]);

  const handleSubmitEscalation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !escTopic.trim() || !escQuestion.trim()) return;
    setSubmittingEsc(true);
    setEscNotice(null);
    try {
      const created = await firestoreService.createAiEscalation({
        studentId: user.id,
        studentName: user.name || user.email || 'Learner',
        topic: escTopic.trim(),
        question: escQuestion.trim(),
        track: user.track === 'networking' || user.track === 'maintenance' ? user.track : 'dual',
      });
      setEscalations((prev) => [created, ...prev]);
      setEscTopic('');
      setEscQuestion('');
      setShowEscalateForm(false);
      setEscNotice('Escalation ticket sent to SME Instructor Q&A queue.');
    } catch (err) {
      setEscNotice(err instanceof Error ? err.message : 'Failed to submit instructor question.');
    } finally {
      setSubmittingEsc(false);
    }
  };

  const lastLabId = dynamicLabItems[0]?.labId || 'lab-vlan-trunking-01';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Welcome Banner & Next Best Action */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-2 text-xs font-mono">
              <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {t('portal.studentTitle')} ·{' '}
                  {language === 'fr' ? 'SESSION ACTIVE' : 'ACTIVE SESSION'}
                </span>
              </div>
              {isLiveSync && (
                <div className="inline-flex items-center gap-1.5 text-[11px] text-cyan-700 dark:text-cyan-300">
                  <Wifi className="w-3 h-3" />
                  <span>{t('portal.liveFeed')}</span>
                </div>
              )}
              {isUsingCachedSnapshot && cachedSnapshot && (
                <div className="inline-flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  <WifiOff className="w-3 h-3" />
                  <span>
                    {language === 'fr' ? 'Copie en cache' : 'Cached Snapshot'} (
                    {new Date(cachedSnapshot.cachedAt).toLocaleTimeString()})
                  </span>
                </div>
              )}
            </div>
            <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              {language === 'fr' ? 'Bon retour,' : 'Welcome Back,'}{' '}
              {user?.name || user?.email || (language === 'fr' ? 'Apprenant' : 'Learner')}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-1 font-mono">
              {language === 'fr' ? 'Parcours Inscrit :' : 'Enrolled Track:'}{' '}
              <span className="text-cyan-700 dark:text-cyan-400 font-bold uppercase">
                {user?.track || 'DUAL'}
              </span>{' '}
              ·{' '}
              {user?.orgName
                ? `${language === 'fr' ? 'Organisation :' : 'Sponsor:'} ${user.orgName}`
                : language === 'fr'
                ? 'Parcours Apprenti Individuel'
                : 'Individual Apprentice Pathway'}
            </p>
          </div>

          <div className="flex items-center gap-3 font-mono text-xs flex-wrap">
            <button
              onClick={() => {
                setSelectedLabId(lastLabId);
                navigateTo('labs');
              }}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold hover:from-emerald-400 hover:to-cyan-400 transition flex items-center gap-2"
            >
              <Terminal className="w-4 h-4" />
              <span>
                {dynamicLabItems.length > 0
                  ? language === 'fr'
                    ? 'Reprendre Dernier Labo'
                    : 'Resume Latest Lab'
                  : language === 'fr'
                  ? 'Lancer Premier Labo'
                  : 'Launch First Lab'}
              </span>
            </button>
            <button
              onClick={() => navigateTo('learn')}
              className="px-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition flex items-center gap-2"
            >
              <Play className="w-3.5 h-3.5 text-cyan-400" />
              <span>{language === 'fr' ? 'Lecteur de Cours' : 'Course Player'}</span>
            </button>
            <button
              onClick={() => navigateTo('hardware_labs')}
              className="px-4 py-2.5 rounded-xl border border-cyan-500/40 bg-cyan-950/50 text-cyan-300 hover:bg-cyan-950 transition flex items-center gap-2"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{t('nav.hardware3d')}</span>
            </button>
            <button
              onClick={() => navigateTo('studio')}
              className="px-4 py-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 text-emerald-300 hover:bg-emerald-950 transition flex items-center gap-2"
            >
              <Film className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Studio Schémas' : 'Diagram Studio'}</span>
            </button>
            <button
              onClick={() => navigateTo('downloads')}
              className="px-4 py-2.5 rounded-xl border border-cyan-500/40 bg-cyan-950/50 text-cyan-300 hover:bg-cyan-950 transition flex items-center gap-2 tabular-nums whitespace-nowrap"
            >
              <HardDriveDownload className="w-3.5 h-3.5" />
              <span>
                {t('offline.openManager')} ({downloadedLabs.length}/8)
              </span>
            </button>
            <button
              onClick={() => navigateTo('profile')}
              className="px-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition flex items-center gap-2 whitespace-nowrap"
            >
              <User className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t('nav.profile')}</span>
            </button>
          </div>
        </div>

        {/* Embedded Portal Tabs Switcher */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 pb-2 flex-wrap gap-3">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-5 py-2.5 rounded-xl font-mono text-xs font-bold transition flex items-center gap-2 ${
                activeTab === 'overview'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>{t('portal.overview')}</span>
            </button>

            <button
              onClick={() => setActiveTab('tutor')}
              className={`px-5 py-2.5 rounded-xl font-mono text-xs font-bold transition flex items-center gap-2 ${
                activeTab === 'tutor'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              <BrainCircuit className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              <span>{language === 'fr' ? 'Tuteur IA Socratique' : 'Socratic AI Tutor'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs">
            <button
              type="button"
              onClick={() => setShowEscalateForm((prev) => !prev)}
              className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-950/30 text-amber-300 hover:bg-amber-950/60 transition flex items-center gap-1.5"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Question au Formateur' : 'Ask SME Instructor'}</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-950/30 text-rose-200 font-mono text-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadStudentTelemetry()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30 flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {escNotice && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {escNotice}
            </span>
            <button onClick={() => setEscNotice(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {showEscalateForm && (
          <form
            onSubmit={handleSubmitEscalation}
            className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 space-y-4 font-mono text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-amber-300 font-bold uppercase">
                Escalate Technical Question to Instructor Q&amp;A Queue
              </span>
              <button
                type="button"
                onClick={() => setShowEscalateForm(false)}
                className="text-slate-400 hover:text-white underline"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={escTopic}
                onChange={(e) => setEscTopic(e.target.value)}
                placeholder="Topic (e.g., OSPF EXSTART MTU)"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <input
                type="text"
                required
                value={escQuestion}
                onChange={(e) => setEscQuestion(e.target.value)}
                placeholder="Describe the fault or question for your instructor..."
                className="md:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingEsc}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold transition"
              >
                {submittingEsc ? 'Dispatching...' : 'Submit Ticket to Instructor'}
              </button>
            </div>
          </form>
        )}

        {activeTab === 'tutor' ? (
          <AITutorView />
        ) : (
          <div className="space-y-8">
            {/* Next Best Action Recommendation Card */}
            <div className="bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-500/30 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-sm dark:shadow-none">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2 text-cyan-700 dark:text-cyan-400 font-mono text-xs font-bold uppercase tracking-wider">
                  <Bot className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  <span>
                    {language === 'fr'
                      ? 'Copilote IA Socratique • Prochaine Étape'
                      : 'Socratic AI Copilot • Next Recommended Milestone'}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {dynamicLabItems.length > 0
                    ? language === 'fr'
                      ? `Continuer les Diagnostics Pratiques (${dynamicLabItems.length} Enregistrés)`
                      : `Continue Practical Lab Diagnostics (${dynamicLabItems.length} Recorded)`
                    : language === 'fr'
                    ? 'Lancez Votre Premier Labo Trunking VLAN 802.1Q'
                    : 'Start Your First 802.1Q VLAN Trunking Diagnostic Lab'}
                </h2>
                <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm leading-relaxed font-sans">
                  {dynamicLabItems.length > 0
                    ? language === 'fr'
                      ? `Votre préparation à la certification est de ${effectiveReadiness}% sur ${submissions.length} labos soumis et ${grades.length} notes officielles.`
                      : `Current certification readiness stands at ${effectiveReadiness}% across ${submissions.length} submitted lab records and ${grades.length} official grades.`
                    : language === 'fr'
                    ? 'Exécutez votre premier diagnostic Cisco IOS-XE ou banc matériel ATX 3D pour initialiser votre profil de compétences vérifié.'
                    : 'Run your first Cisco IOS-XE terminal diagnostic or 3D ATX hardware bench simulation to initialize your verified competency profile.'}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0 flex-wrap">
                <button
                  onClick={() => setActiveTab('tutor')}
                  className="px-5 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold font-mono text-xs transition flex items-center gap-2"
                >
                  <BrainCircuit className="w-4 h-4 text-emerald-300 dark:text-emerald-400" />
                  <span>{language === 'fr' ? 'Consulter Tuteur IA' : 'Ask AI Tutor'}</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedLabId(lastLabId);
                    navigateTo('labs');
                  }}
                  className="px-5 py-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold font-mono text-xs transition flex items-center gap-2"
                >
                  <span>{t('catalog.launchLab')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Today's Daily Goal & Milestone Countdown Widget */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <Target className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    <span className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      {t('study.dailyGoal')}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-bold ${
                        dailyGoal.pacingStatus === 'ahead'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : dailyGoal.pacingStatus === 'catch_up'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-cyan-600 dark:text-cyan-400'
                      }`}
                    >
                      {dailyGoal.pacingStatus === 'ahead'
                        ? t('study.ahead')
                        : dailyGoal.pacingStatus === 'catch_up'
                        ? t('study.catchUp')
                        : t('study.onTrack')}
                    </span>
                    {dailyGoal.nextMilestone && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-emerald-500" />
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

                  <div className="flex flex-wrap items-baseline gap-3 tabular-nums">
                    <span className="text-2xl font-extrabold text-slate-900 dark:text-white">
                      {dailyGoal.completedMinutesToday} / {dailyGoal.dailyMinutesTarget} min
                    </span>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {dailyGoal.nextActionableStep
                        ? `${language === 'fr' ? 'Suivant :' : 'Next:'} ${
                            language === 'fr'
                              ? dailyGoal.nextActionableStep.titleFr
                              : dailyGoal.nextActionableStep.titleEn
                          }`
                        : language === 'fr'
                        ? `${dailyGoal.dueFlashcardsCount} cartes SM-2 à réviser`
                        : `${dailyGoal.dueFlashcardsCount} SM-2 flashcards queued`}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigateTo('study')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-mono text-xs font-bold transition shrink-0 self-start md:self-center"
                >
                  <span>{t('study.openPlanner')}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
                </button>
              </div>

              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${dailyGoal.progressPercent}%` }}
                  transition={{ duration: 0.18 }}
                  className={`h-full ${
                    dailyGoal.pacingStatus === 'ahead'
                      ? 'bg-emerald-500'
                      : dailyGoal.pacingStatus === 'catch_up'
                      ? 'bg-amber-500'
                      : 'bg-cyan-500'
                  }`}
                />
              </div>
            </div>

            {/* Quick Portal Jump Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs">
              <button
                onClick={() => setActiveTab('tutor')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/40 hover:border-blue-500 dark:hover:border-blue-400 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/80 border border-blue-200 dark:border-blue-400/50 text-blue-600 dark:text-blue-300 flex items-center justify-center">
                  <BrainCircuit className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-blue-600 dark:group-hover:text-blue-300 transition-colors flex items-center justify-between gap-1">
                    <span>AI Tutor</span>
                    <span
                      className={`text-[10px] font-mono inline-flex items-center gap-1 ${
                        isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                      {isOnline ? 'ONLINE' : 'CACHED'}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    Socratic network &amp; HW mentor
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('learn')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-cyan-400 dark:hover:border-slate-700 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-cyan-50 dark:bg-cyan-950 border border-cyan-200 dark:border-cyan-500/30 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <Play className="w-5 h-5 ml-0.5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-cyan-600 dark:group-hover:text-cyan-300 transition-colors">
                    Course Player
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    Video lessons &amp; synced notes
                  </div>
                </div>
              </button>

              <button
                onClick={() => {
                  setSelectedLabId(lastLabId);
                  navigateTo('labs');
                }}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-slate-700 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Terminal className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-emerald-600 dark:group-hover:text-emerald-300 transition-colors">
                    Interactive CLI Labs
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5 tabular-nums">
                    {submissions.length} submissions recorded
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('downloads')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-500/30 hover:border-cyan-500 dark:hover:border-cyan-400 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-cyan-50 dark:bg-cyan-950 border border-cyan-200 dark:border-cyan-500/40 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <HardDriveDownload className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-cyan-600 dark:group-hover:text-cyan-300 transition-colors">
                    {t('offline.openManager')}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5 tabular-nums">
                    {downloadedLabs.length}/8 {language === 'fr' ? 'en cache' : 'cached'} ·{' '}
                    {pendingCount} {t('offline.pendingSync')}
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('hardware_labs')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-500/30 hover:border-cyan-500 dark:hover:border-cyan-400 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-cyan-50 dark:bg-cyan-950 border border-cyan-200 dark:border-cyan-500/40 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <Cpu className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-cyan-600 dark:group-hover:text-cyan-300 transition-colors">
                    3D Hardware Lab
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    ATX, Switch &amp; Rack 3D bench
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('studio')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 hover:border-emerald-500 dark:hover:border-emerald-400 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-500/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Film className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-emerald-600 dark:group-hover:text-emerald-300 transition-colors">
                    Diagram Studio
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    Export animated .webm clips
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('quiz')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 hover:border-amber-500 dark:hover:border-amber-400 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-500/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors">
                    Interactive Quiz
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    Timed &amp; practice track drills
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('progress')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 hover:border-emerald-500 dark:hover:border-emerald-400 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-500/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-emerald-600 dark:group-hover:text-emerald-300 transition-colors flex items-center justify-between gap-1">
                    <span>Progress &amp; Skills</span>
                    <span className="text-emerald-600 dark:text-emerald-400 text-[11px] tabular-nums">
                      {effectiveReadiness}%
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    Competency radar &amp; remediation
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('study')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-cyan-300 dark:border-cyan-500/30 hover:border-cyan-500 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-cyan-50 dark:bg-cyan-950 border border-cyan-200 dark:border-cyan-500/40 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-cyan-600 dark:group-hover:text-cyan-300 transition-colors flex items-center justify-between gap-1">
                    <span>{t('portal.studyPlanner')}</span>
                    <span className="text-cyan-600 dark:text-cyan-400 text-[11px] tabular-nums">
                      {dailyGoal.completedMinutesToday}/{dailyGoal.dailyMinutesTarget}m ·{' '}
                      {dailyGoal.dueFlashcardsCount} due
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    {language === 'fr' ? 'Plan IA & répétition espacée SM-2' : 'AI roadmap & SM-2 flashcards'}
                  </div>
                </div>
              </button>

              <button
                onClick={() => navigateTo('checkin')}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/30 hover:border-emerald-500 text-left transition space-y-3 group"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-500/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-slate-900 dark:text-white font-bold text-sm group-hover:text-emerald-600 dark:group-hover:text-emerald-300 transition-colors">
                    {t('portal.checkIn')}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 text-[11px] font-sans mt-0.5">
                    {language === 'fr' ? 'Pointage QR cohorte & banc labo' : 'Live cohort & lab-bay QR check-in'}
                  </div>
                </div>
              </button>
            </div>

            {/* Academic Standing & Live Lab Progress */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 font-mono text-xs">
              <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="font-bold text-slate-900 dark:text-white text-sm">
                    {language === 'fr'
                      ? 'Soumissions de Labos & File de Synchronisation'
                      : 'Recorded Lab Submissions & Sync Queue'}
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {downloadedLabs.length}/8 {language === 'fr' ? 'Prêts Hors-Ligne' : 'Offline Ready'}
                  </span>
                </div>

                {loadingTelemetry ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((row) => (
                      <div
                        key={row}
                        className="h-14 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 animate-pulse"
                      />
                    ))}
                  </div>
                ) : dynamicLabItems.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-3">
                    <div className="text-slate-900 dark:text-white font-bold text-sm">
                      {language === 'fr'
                        ? 'Aucune Tentative Enregistrée'
                        : 'No Lab Attempts Recorded Yet'}
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 font-sans text-xs max-w-md mx-auto">
                      {language === 'fr'
                        ? 'Lancez un laboratoire CLI interactif ou matériel 3D pour enregistrer votre télémétrie vérifiée.'
                        : 'Launch any interactive CLI or hardware diagnostic lab to record verified lab telemetry and build your competency ledger.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLabId('lab-vlan-trunking-01');
                        navigateTo('labs');
                      }}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>{language === 'fr' ? 'Lancer Premier Labo' : 'Launch First Lab'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {dynamicLabItems.map((item) => (
                      <button
                        key={item.labId}
                        onClick={() => {
                          setSelectedLabId(item.labId);
                          navigateTo('labs');
                        }}
                        className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 flex items-center justify-between transition"
                      >
                        <div className="space-y-1">
                          <div className="text-slate-900 dark:text-white font-medium">{item.title}</div>
                          <div className="text-[10px] text-slate-500 tabular-nums">{item.date}</div>
                        </div>
                        <div className="text-right">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                              item.status.includes('PASSED') || item.status.includes('GRADED')
                                ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                                : item.status.includes('FLAGGED') || item.status.includes('CONFLICT')
                                ? 'bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30'
                                : 'bg-cyan-50 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-500/30'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {escalations.length > 0 && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-[11px] text-amber-700 dark:text-amber-300 uppercase font-bold">
                      {language === 'fr'
                        ? `Vos Questions Escaladées (${escalations.length})`
                        : `Your Instructor Q&A Escalations (${escalations.length})`}
                    </div>
                    {escalations.slice(0, 3).map((esc) => (
                      <div
                        key={esc.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-slate-900 dark:text-white font-semibold">{esc.topic}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${
                              esc.status === 'resolved'
                                ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                                : 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                            }`}
                          >
                            {esc.status}
                          </span>
                        </div>
                        {esc.instructorResponse && (
                          <p className="text-cyan-700 dark:text-cyan-300 font-sans text-xs">
                            {language === 'fr' ? 'Instructeur :' : 'Instructor:'}{' '}
                            {esc.instructorResponse}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Attendance & Profile Standing Capsule */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4 flex flex-col justify-between">
                <div className="space-y-3">
                  <span className="text-slate-500 dark:text-slate-400 uppercase text-[10px] block">
                    {language === 'fr'
                      ? 'Assiduité Cohorte en Direct'
                      : 'Live Cohort Attendance Standing'}
                  </span>
                  {loadingTelemetry ? (
                    <div className="h-10 w-24 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 animate-pulse" />
                  ) : attendanceSummary.rate !== null ? (
                    <>
                      <div className="text-3xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {attendanceSummary.rate}%
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 font-sans text-xs leading-relaxed tabular-nums">
                        {language === 'fr'
                          ? `Présent ou excusé pour ${attendanceSummary.presentCount} sur ${attendanceSummary.total} séances`
                          : `Attended or excused for ${attendanceSummary.presentCount} of ${attendanceSummary.total} recorded cohort checkpoints`}
                        {user?.orgName ? ` (${user.orgName})` : ''}.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="text-xl font-bold text-slate-700 dark:text-slate-300">
                        {language === 'fr' ? 'Aucun Pointage' : 'No Checkpoints Yet'}
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 font-sans text-xs leading-relaxed">
                        {language === 'fr'
                          ? 'Les taux de présence s’actualisent dès que votre instructeur enregistre les appels.'
                          : 'Attendance percentages update automatically once your instructor logs cohort roll checkpoints.'}
                      </p>
                    </>
                  )}

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-slate-600 dark:text-slate-400">
                      {language === 'fr' ? 'Notes Publiées :' : 'Published Grades:'}
                    </span>
                    <span className="text-slate-900 dark:text-white font-bold">{grades.length}</span>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <button
                    onClick={() => navigateTo('checkin')}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition text-center flex items-center justify-center gap-2"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>{t('qr.submitBtn')}</span>
                  </button>
                  <button
                    onClick={() => navigateTo('profile')}
                    className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-cyan-700 dark:text-cyan-400 font-bold transition text-center"
                  >
                    {language === 'fr'
                      ? 'Profil Complet & Certificats →'
                      : 'View Full Apprentice Profile & Transcripts →'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
