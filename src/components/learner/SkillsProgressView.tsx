import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Compass,
  Cpu,
  RefreshCw,
  Sparkles,
  Terminal,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { ROLE_DEFAULT_VIEW } from '../../routes/routeConfig';
import { auth } from '../../lib/firebase';
import {
  firestoreService,
  GradeRecordItem,
  HardwareSimRunRecord,
  LabSubmissionRecord,
  QuizAttemptRecord,
  StudentRosterSummary,
} from '../../services/firestoreService';
import { computeSkillsMatrix } from '../../services/skillsAggregator';

interface TargetLearnerOption {
  id: string;
  label: string;
  trackLabel: string;
  baselineReadiness: number;
}

function readDemoQuizAttempts(userId: string): QuizAttemptRecord[] {
  try {
    const raw = localStorage.getItem(`netmentor_demo_quiz_attempts_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuizAttemptRecord[]) : [];
  } catch {
    return [];
  }
}

export const SkillsProgressView: React.FC = () => {
  const { navigateTo, user, setSelectedLabId } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline, queueItems } = useOffline();

  const role = user?.role || 'student';
  const returnView = user?.role ? ROLE_DEFAULT_VIEW[user.role] : 'landing';
  const isStaffInspector = [
    'instructor',
    'lab_tech',
    'org_manager',
    'manager',
    'admin',
    'system_admin',
  ].includes(role);
  const isGuardian = role === 'guardian';

  const [learnerOptions, setLearnerOptions] = useState<TargetLearnerOption[]>([]);
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>(user?.id || '');
  const [rosterLoading, setRosterLoading] = useState(false);

  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptRecord[]>([]);
  const [hardwareRuns, setHardwareRuns] = useState<HardwareSimRunRecord[]>([]);
  const [labSubmissions, setLabSubmissions] = useState<LabSubmissionRecord[]>([]);
  const [grades, setGrades] = useState<GradeRecordItem[]>([]);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Build role-scoped target learner options
  useEffect(() => {
    let active = true;
    const initRoster = async () => {
      if (!user) return;
      const isLiveAuth = Boolean(auth.currentUser) && !user.isDemoPersona;

      if (!isStaffInspector && !isGuardian) {
        setLearnerOptions([
          {
            id: user.id,
            label: user.name,
            trackLabel: user.track,
            baselineReadiness: user.certReadiness ?? 0,
          },
        ]);
        setSelectedLearnerId(user.id);
        return;
      }

      setRosterLoading(true);
      try {
        if (isGuardian) {
          const linkedIds = user.linkedStudentIds || [];
          if (linkedIds.length === 0) {
            if (active) {
              setLearnerOptions([]);
              setSelectedLearnerId('');
            }
            return;
          }
          if (isLiveAuth) {
            const profiles = await Promise.all(
              linkedIds.map((sid) => firestoreService.getUserProfile(sid))
            );
            const opts: TargetLearnerOption[] = linkedIds.map((sid, i) => ({
              id: sid,
              label: profiles[i]?.name || `Sponsored Apprentice (${sid.slice(0, 8)})`,
              trackLabel: profiles[i]?.track || 'dual',
              baselineReadiness: profiles[i]?.certReadiness ?? 0,
            }));
            if (active) {
              setLearnerOptions(opts);
              setSelectedLearnerId((prev) =>
                opts.some((o) => o.id === prev) ? prev : opts[0].id
              );
            }
          } else {
            const demoNames: Record<string, string> = {
              'usr-student-01': 'Alexandre Mercer',
              'usr-student-02': 'Maya Lin',
            };
            const opts: TargetLearnerOption[] = linkedIds.map((sid) => ({
              id: sid,
              label: demoNames[sid] || sid,
              trackLabel: 'dual',
              baselineReadiness: sid === 'usr-student-01' ? 76 : 72,
            }));
            if (active) {
              setLearnerOptions(opts);
              setSelectedLearnerId((prev) =>
                opts.some((o) => o.id === prev) ? prev : opts[0].id
              );
            }
          }
          return;
        }

        // Staff / Org / Admin roster
        const selfOption: TargetLearnerOption = {
          id: user.id,
          label: `${user.name} (My Preview Metrics)`,
          trackLabel: user.track,
          baselineReadiness: user.certReadiness ?? 0,
        };

        if (isLiveAuth) {
          const roster: StudentRosterSummary[] = await firestoreService.listStudentRosterForStaff();
          const studentOpts: TargetLearnerOption[] = roster.map((s) => ({
            id: s.id,
            label: `${s.name}${s.email ? ` (${s.email})` : ''}`,
            trackLabel: s.track,
            baselineReadiness: s.certReadiness,
          }));
          const combined = [...studentOpts, selfOption];
          if (active) {
            setLearnerOptions(combined);
            setSelectedLearnerId((prev) =>
              combined.some((o) => o.id === prev) ? prev : combined[0].id
            );
          }
        } else {
          const demoRoster: TargetLearnerOption[] = [
            {
              id: 'usr-student-01',
              label: 'Alexandre Mercer (Cohort Student)',
              trackLabel: 'dual',
              baselineReadiness: 76,
            },
            {
              id: 'usr-student-02',
              label: 'Maya Lin (Cohort Student)',
              trackLabel: 'maintenance',
              baselineReadiness: 72,
            },
            selfOption,
          ];
          if (active) {
            setLearnerOptions(demoRoster);
            setSelectedLearnerId((prev) =>
              demoRoster.some((o) => o.id === prev) ? prev : demoRoster[0].id
            );
          }
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load learner roster');
        }
      } finally {
        if (active) setRosterLoading(false);
      }
    };

    void initRoster();
    return () => {
      active = false;
    };
  }, [isGuardian, isStaffInspector, user]);

  const loadTargetTelemetry = useCallback(async () => {
    if (!selectedLearnerId) {
      setQuizAttempts([]);
      setHardwareRuns([]);
      setLabSubmissions([]);
      setGrades([]);
      setLoadingMetrics(false);
      return;
    }

    setLoadingMetrics(true);
    setLoadError(null);
    const isLiveAuth = Boolean(auth.currentUser) && !user?.isDemoPersona;

    try {
      if (isLiveAuth) {
        const [quizzes, hwRuns, labs, gradeList] = await Promise.all([
          firestoreService.listQuizAttempts(selectedLearnerId),
          firestoreService.listUserHardwareSimRuns(selectedLearnerId),
          firestoreService.getUserLabSubmissions(selectedLearnerId),
          firestoreService.listUserGrades(selectedLearnerId),
        ]);
        setQuizAttempts(quizzes);
        setHardwareRuns(hwRuns);
        setLabSubmissions(labs);
        setGrades(gradeList);
      } else {
        setQuizAttempts(readDemoQuizAttempts(selectedLearnerId));
        setHardwareRuns([]);
        setLabSubmissions([]);
        setGrades([]);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to fetch Firestore skill evidence'
      );
    } finally {
      setLoadingMetrics(false);
    }
  }, [selectedLearnerId, user?.isDemoPersona]);

  useEffect(() => {
    void loadTargetTelemetry();
  }, [loadTargetTelemetry]);

  useEffect(() => {
    if (!selectedLearnerId || !isOnline || !auth.currentUser || user?.isDemoPersona) return;
    const unsubSubs = firestoreService.subscribeUserLabSubmissions(selectedLearnerId, (list) => {
      setLabSubmissions(list);
    });
    const unsubGrades = firestoreService.subscribeUserGrades(selectedLearnerId, (list) => {
      setGrades(list);
    });
    return () => {
      unsubSubs();
      unsubGrades();
    };
  }, [isOnline, selectedLearnerId, user?.isDemoPersona]);

  const selectedOption = learnerOptions.find((o) => o.id === selectedLearnerId);

  const matrix = useMemo(() => {
    const scopedOfflineItems = selectedLearnerId === user?.id ? queueItems : [];
    return computeSkillsMatrix({
      certReadinessBaseline: selectedOption?.baselineReadiness ?? 0,
      quizAttempts,
      hardwareRuns,
      labSubmissions,
      grades,
      offlineQueueItems: scopedOfflineItems,
    });
  }, [
    grades,
    hardwareRuns,
    labSubmissions,
    queueItems,
    quizAttempts,
    selectedLearnerId,
    selectedOption?.baselineReadiness,
    user?.id,
  ]);

  useVisitedPageCache({
    routeKey: 'learner-progress',
    path: '/progress',
    title: 'Skills Radar & Cert Readiness',
    data: { selectedLearnerId, overallReadiness: matrix.overallReadiness },
  });

  const handleLaunchRemediation = () => {
    if (matrix.weakestDomain.remediationTarget === 'hardware_labs') {
      navigateTo('hardware_labs');
    } else {
      setSelectedLabId(matrix.weakestDomain.remediationLabId);
      navigateTo('labs');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => navigateTo(returnView)}
            className="inline-flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Portal</span>
          </button>

          <div className="flex items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400">
            {role !== 'guardian' && (
              <>
                <button
                  onClick={() => navigateTo('study')}
                  className="hover:text-cyan-600 dark:hover:text-cyan-400 transition hover:underline inline-flex items-center gap-1"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>{t('portal.studyPlanner')}</span>
                </button>
                <span>·</span>
                <button
                  onClick={() => navigateTo('quiz')}
                  className="hover:text-cyan-600 dark:hover:text-cyan-400 transition hover:underline"
                >
                  Take Assessment
                </button>
                <span>·</span>
              </>
            )}
            <button
              onClick={() => navigateTo('profile')}
              className="hover:text-cyan-600 dark:hover:text-cyan-400 transition hover:underline"
            >
              Profile &amp; Settings
            </button>
          </div>
        </div>

        {/* Header + Readiness Metric */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div>
            <div className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              {isGuardian
                ? language === 'fr'
                  ? 'Télémétrie Compétences Apprenti (Tuteur)'
                  : 'Sponsor Learner Competency Telemetry'
                : isStaffInspector
                ? language === 'fr'
                  ? 'Inspecteur de Compétences Cohorte'
                  : 'Cohort Competency Inspector'
                : language === 'fr'
                ? 'Moteur Adaptatif de Compétences'
                : 'Adaptive Skill Competency Engine'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight mt-1">
              {language === 'fr'
                ? 'Compétences Techniques & Préparation Certification'
                : 'Engineering Competency & Cert Readiness'}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Agrégé en direct depuis vos quiz, simulations 3D matériel, labos CLI et notes publiées.'
                : 'Aggregated from quiz attempts, 3D hardware runs, CLI lab submissions, and published grades.'}
              {isOnline && auth.currentUser && !user?.isDemoPersona && (
                <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">
                  · {t('portal.liveFeed')}
                </span>
              )}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center gap-4 shrink-0 font-mono">
            <div className="w-14 h-14 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-2xl font-black tabular-nums">
              {matrix.overallReadiness}%
            </div>
            <div>
              <span className="text-[10px] text-slate-500 uppercase block">Overall Readiness</span>
              <span className="text-xs font-bold text-slate-900 dark:text-white uppercase">
                {selectedOption?.trackLabel || user?.track || 'dual'} Track
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block">
                {matrix.overallReadiness >= 80
                  ? 'Exam Ready'
                  : matrix.activitySummary.totalEvidenceEvents === 0
                  ? 'Awaiting First Drill'
                  : 'Practice In Progress'}
              </span>
            </div>
          </div>
        </div>

        {/* Role-Scoped Learner Selector (Staff / Guardian) */}
        {(isStaffInspector || isGuardian) && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-mono text-xs">
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-bold">
              <Users className="w-4 h-4 text-cyan-500 shrink-0" />
              <span>
                {isGuardian ? 'Linked Apprentice Scope:' : 'Inspected Learner:'}
              </span>
            </div>

            {rosterLoading ? (
              <span className="text-slate-500">Loading learner roster...</span>
            ) : learnerOptions.length === 0 ? (
              <span className="text-amber-600 dark:text-amber-400">
                No linked apprentices assigned to this guardian account yet.
              </span>
            ) : (
              <div className="flex items-center gap-2 flex-1 sm:max-w-md justify-end">
                <select
                  value={selectedLearnerId}
                  onChange={(e) => setSelectedLearnerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  {learnerOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void loadTargetTelemetry()}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Refresh learner telemetry"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingMetrics ? 'animate-spin' : ''}`} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Error Recovery */}
        {loadError && (
          <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-mono text-xs flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadTargetTelemetry()}
              className="underline font-bold shrink-0"
            >
              Retry Sync
            </button>
          </div>
        )}

        {/* Activity Evidence Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs tabular-nums">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <span className="text-[10px] text-slate-500 uppercase block">Quizzes Completed</span>
            <span className="text-2xl font-black text-slate-900 dark:text-white mt-1 block">
              {matrix.activitySummary.quizzesCompleted}
            </span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <span className="text-[10px] text-slate-500 uppercase block">Average Quiz Score</span>
            <span className="text-2xl font-black text-cyan-600 dark:text-cyan-400 mt-1 block">
              {matrix.activitySummary.avgQuizScore !== null
                ? `${matrix.activitySummary.avgQuizScore}%`
                : '—'}
            </span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <span className="text-[10px] text-slate-500 uppercase block">3D Hardware Passed</span>
            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 block">
              {matrix.activitySummary.hardwareRunsPassed}
            </span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <span className="text-[10px] text-slate-500 uppercase block">CLI Labs Cleared</span>
            <span className="text-2xl font-black text-slate-900 dark:text-white mt-1 block">
              {matrix.activitySummary.cliLabsCleared}
            </span>
          </div>
        </div>

        {/* Empty State Banner if zero activity recorded */}
        {!loadingMetrics && matrix.activitySummary.totalEvidenceEvents === 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-cyan-700 dark:text-cyan-400">
                <TrendingUp className="w-4 h-4" />
                <span>No Recorded Assessments or Lab Runs Yet</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Domain bars below reflect baseline readiness ({selectedOption?.baselineReadiness ?? 0}%). Run an interactive quiz or 3D Hardware Lab challenge to populate live evidence.
              </p>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs shrink-0">
              {role !== 'guardian' && (
                <button
                  type="button"
                  onClick={() => navigateTo('quiz')}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold whitespace-nowrap"
                >
                  Start Quiz Drill
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateTo('hardware_labs')}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Open 3D Lab
              </button>
            </div>
          </div>
        )}

        {/* Skills Competency Matrix */}
        {loadingMetrics ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {matrix.skills.map((skill) => {
              const barColor =
                skill.status === 'Mastered'
                  ? 'from-emerald-500 to-emerald-400'
                  : skill.status === 'Proficient'
                  ? 'from-cyan-500 to-cyan-400'
                  : 'from-amber-500 to-amber-400';

              return (
                <div
                  key={skill.id}
                  className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 font-mono text-xs"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <div className="text-slate-900 dark:text-white font-bold">{skill.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {skill.trackLabel} · {skill.evidenceCount} evidence{' '}
                        {skill.evidenceCount === 1 ? 'record' : 'records'}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold shrink-0 ${
                        skill.status === 'Mastered'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : skill.status === 'Proficient'
                          ? 'text-cyan-600 dark:text-cyan-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {skill.status}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>Proficiency</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {skill.level}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-950 rounded-full overflow-hidden border border-slate-200 dark:border-slate-800">
                      <div
                        className={`h-full bg-gradient-to-r ${barColor} rounded-full transition-all duration-700`}
                        style={{ width: `${skill.level}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Dynamic Weakest-Domain Remediation Card */}
        <div className="bg-white dark:bg-slate-900 border border-amber-500/30 rounded-3xl p-6 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-mono text-xs font-bold uppercase">
              <AlertCircle className="w-4 h-4" />
              <span>Targeted Remediation Focus · {matrix.weakestDomain.level}%</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Reinforce {matrix.weakestDomain.name}
            </h3>
            <p className="text-slate-600 dark:text-slate-400 text-xs leading-relaxed max-w-xl">
              {matrix.weakestDomain.remediationHint}
            </p>
          </div>

          {role !== 'guardian' && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigateTo('study')}
                className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold font-mono text-xs transition flex items-center gap-2 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>{t('study.generatePlan')}</span>
              </button>
              <button
                type="button"
                onClick={handleLaunchRemediation}
                className="px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold font-mono text-xs transition flex items-center gap-2 whitespace-nowrap"
              >
                {matrix.weakestDomain.remediationTarget === 'hardware_labs' ? (
                  <Cpu className="w-4 h-4" />
                ) : (
                  <Terminal className="w-4 h-4" />
                )}
                <span>
                  {matrix.weakestDomain.remediationTarget === 'hardware_labs'
                    ? 'Launch 3D Hardware Lab'
                    : 'Launch CLI Remediation'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
