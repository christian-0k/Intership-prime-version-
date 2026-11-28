import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Presentation,
  CheckCircle2,
  AlertTriangle,
  Plus,
  QrCode,
  WifiOff,
  Cpu,
  Film,
  TrendingUp,
  Award,
  User,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Flag,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { auth } from '../../lib/firebase';
import { RoleSubNav } from '../common/RoleSubNav';
import { INSTRUCTOR_NAV_TABS } from './instructorNav';
import {
  AiEscalationRecord,
  AttendanceRecord,
  AuthoredLabRecord,
  firestoreService,
  LabSubmissionRecord,
  StudentRosterSummary,
} from '../../services/firestoreService';

export const InstructorDashboard: React.FC = () => {
  const { user, navigateTo, currentView } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline, enqueueInstructorGrade } = useOffline();

  const [selectedQueueTab, setSelectedQueueTab] = useState<'labs' | 'escalations'>('labs');
  const [submissions, setSubmissions] = useState<LabSubmissionRecord[]>([]);
  const [students, setStudents] = useState<StudentRosterSummary[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [authoredLabs, setAuthoredLabs] = useState<AuthoredLabRecord[]>([]);
  const [escalations, setEscalations] = useState<AiEscalationRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [intervenedIds, setIntervenedIds] = useState<string[]>([]);
  const [signedIds, setSignedIds] = useState<string[]>([]);
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [isLiveSync, setIsLiveSync] = useState(false);
  const hasMutatedRef = useRef(false);

  const loadWorkspace = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [subsRes, rosterRes, attRes, labsRes, escRes] = await Promise.all([
        firestoreService.listAllLabSubmissions(),
        firestoreService.listStudentRosterForStaff(),
        firestoreService.listCohortAttendance(),
        firestoreService.listAuthoredLabs(),
        firestoreService.listAiEscalations(),
      ]);
      setSubmissions(subsRes);
      setStudents(rosterRes);
      setAttendance(attRes);
      setAuthoredLabs(labsRes);
      setEscalations(escRes);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : language === 'fr'
          ? 'Échec du chargement de l’espace instructeur depuis Firestore.'
          : 'Failed to load live Instructor workspace telemetry from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline, language]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!isOnline || user?.isDemoPersona || !auth.currentUser) {
      setIsLiveSync(false);
      return;
    }
    setIsLiveSync(true);
    const unsubSubs = firestoreService.subscribeAllLabSubmissions(
      (list) => setSubmissions(list),
      () => {}
    );
    const unsubEsc = firestoreService.subscribeAiEscalations(
      null,
      (list) => setEscalations(list),
      () => {}
    );
    return () => {
      unsubSubs();
      unsubEsc();
    };
  }, [isOnline, user?.isDemoPersona]);

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    submissions: LabSubmissionRecord[];
    students: StudentRosterSummary[];
    authoredLabs: AuthoredLabRecord[];
    escalations: AiEscalationRecord[];
    intervenedIds: string[];
    signedIds: string[];
  }>({
    routeKey: 'staff-instructor-dashboard',
    path: '/teach',
    title: 'Instructor Command Dashboard',
    data: {
      submissions,
      students,
      authoredLabs,
      escalations,
      intervenedIds,
      signedIds,
    },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data && !hasMutatedRef.current) {
      if (Array.isArray(cachedSnapshot.data.submissions)) {
        setSubmissions(cachedSnapshot.data.submissions);
      }
      if (Array.isArray(cachedSnapshot.data.students)) {
        setStudents(cachedSnapshot.data.students);
      }
      if (Array.isArray(cachedSnapshot.data.authoredLabs)) {
        setAuthoredLabs(cachedSnapshot.data.authoredLabs);
      }
      if (Array.isArray(cachedSnapshot.data.escalations)) {
        setEscalations(cachedSnapshot.data.escalations);
      }
      if (Array.isArray(cachedSnapshot.data.intervenedIds)) {
        setIntervenedIds(cachedSnapshot.data.intervenedIds);
      }
      if (Array.isArray(cachedSnapshot.data.signedIds)) {
        setSignedIds(cachedSnapshot.data.signedIds);
      }
      setLoading(false);
    }
  }, [cachedSnapshot, isOnline]);

  const pendingSubmissions = useMemo(
    () =>
      submissions.filter(
        (s) => s.status !== 'graded' && !signedIds.includes(s.id)
      ),
    [submissions, signedIds]
  );

  const openEscalations = useMemo(
    () => escalations.filter((e) => e.status !== 'resolved'),
    [escalations]
  );

  const atRiskLearners = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        issue: string;
        severity: 'CRITICAL' | 'WARNING';
        recommendedAction: string;
      }
    >();

    for (const sub of submissions) {
      const pct = Math.round(((sub.score || 0) / Math.max(1, sub.maxScore || 100)) * 100);
      if (sub.status === 'flagged' || pct < 70) {
        map.set(sub.studentId, {
          id: sub.studentId,
          name: sub.studentName || sub.studentId,
          issue:
            sub.status === 'flagged'
              ? `Flagged submission on ${sub.labTitle || sub.labId} (${pct}%)`
              : `Below passing rubric (${pct}%) on ${sub.labTitle || sub.labId}`,
          severity: pct < 55 || sub.status === 'flagged' ? 'CRITICAL' : 'WARNING',
          recommendedAction: 'Assign Socratic Remediation Drill',
        });
      }
    }

    const absencesByStudent = new Map<string, number>();
    for (const att of attendance) {
      if (att.status === 'absent') {
        absencesByStudent.set(att.studentId, (absencesByStudent.get(att.studentId) || 0) + 1);
      }
    }

    for (const st of students) {
      const absCount = absencesByStudent.get(st.id) || 0;
      if (absCount >= 2 || (st.certReadiness > 0 && st.certReadiness < 60)) {
        if (!map.has(st.id)) {
          map.set(st.id, {
            id: st.id,
            name: st.name,
            issue:
              absCount >= 2
                ? `${absCount} unexcused absences recorded in cohort roll`
                : `Certification readiness dropped to ${st.certReadiness}%`,
            severity: absCount >= 2 ? 'CRITICAL' : 'WARNING',
            recommendedAction: 'Send Cohort Mentor Check-in',
          });
        }
      }
    }

    return Array.from(map.values());
  }, [attendance, students, submissions]);

  const handleFlagSubmission = async (sub: LabSubmissionRecord) => {
    hasMutatedRef.current = true;
    setFlaggedIds((prev) => (prev.includes(sub.id) ? prev : [...prev, sub.id]));
    try {
      await firestoreService.saveInstructorSubmissionReview({
        submissionId: sub.id,
        status: 'flagged',
        reviewerNote: 'Flagged by Instructor for remediation review.',
        reviewedBy: user?.id || 'instructor',
      });
      if (isOnline && auth.currentUser && user?.id && sub.studentId) {
        await firestoreService
          .createUserNotification({
            recipientUid: sub.studentId,
            recipientRole: 'student',
            category: 'grade',
            titleEn: `Lab Flagged for Remediation: ${sub.labTitle || sub.labId}`,
            titleFr: `Labo Signalé pour Remédiation : ${sub.labTitle || sub.labId}`,
            bodyEn: 'Your instructor flagged this submission for follow-up review. Inspect feedback in Progress & Skills.',
            bodyFr: 'Votre instructeur a signalé cette soumission pour révision. Consultez les détails dans Progrès & Compétences.',
            targetPath: '/progress',
            createdBy: user.id,
          })
          .catch(() => {});
      }
      setSubmissions((prev) =>
        prev.map((row) => (row.id === sub.id ? { ...row, status: 'flagged' } : row))
      );
      setStatusBanner(
        language === 'fr'
          ? `Soumission de ${sub.studentName} (${sub.labTitle}) signalée pour remédiation.`
          : `Flagged ${sub.studentName}'s submission (${sub.labTitle}) for remediation.`
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Unable to flag submission.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-medium bg-cyan-950/60 border border-cyan-500/40 text-cyan-400">
                <Presentation className="w-3.5 h-3.5" />
                <span>{t('portal.instructorTitle').toUpperCase()}</span>
              </div>
              {isLiveSync && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-950/50 border border-emerald-500/30 text-emerald-300">
                  <Wifi className="w-3 h-3" />
                  <span>{t('portal.liveFeed')}</span>
                </div>
              )}
              {isUsingCachedSnapshot && cachedSnapshot && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-amber-950/60 border border-amber-500/40 text-amber-300">
                  <WifiOff className="w-3 h-3" />
                  <span>
                    {language === 'fr' ? 'Copie en cache' : 'Cached Snapshot'} (
                    {new Date(cachedSnapshot.cachedAt).toLocaleTimeString()})
                  </span>
                </div>
              )}
            </div>
            <h1 className="text-3xl font-black text-white tracking-tight">
              {language === 'fr' ? 'Tableau de Bord Instructeur' : 'Instructor Command Dashboard'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Évaluez les soumissions de labos en direct, gérez les cohortes, publiez des scénarios YAML et répondez aux escalades IA.'
                : 'Review live student lab submissions, manage cohort attendance, author YAML labs, and resolve Socratic AI escalations.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => navigateTo('progress')}
              className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 font-mono text-xs hover:bg-emerald-950 transition flex items-center gap-2 whitespace-nowrap"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{language === 'fr' ? 'Progrès Cohorte' : 'Cohort Progress'}</span>
            </button>
            <button
              onClick={() => navigateTo('quiz')}
              className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-950/40 text-amber-300 font-mono text-xs hover:bg-amber-950 transition flex items-center gap-2 whitespace-nowrap"
            >
              <Award className="w-4 h-4" />
              <span>{language === 'fr' ? 'Calibrer Quiz' : 'Calibrate Quizzes'}</span>
            </button>
            <button
              onClick={() => navigateTo('studio')}
              className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-950/50 text-emerald-300 font-mono text-xs hover:bg-emerald-950 transition flex items-center gap-2 whitespace-nowrap"
            >
              <Film className="w-4 h-4" />
              <span>{language === 'fr' ? 'Studio Schémas' : 'Diagram Studio'}</span>
            </button>
            <button
              onClick={() => navigateTo('hardware_labs')}
              className="px-3.5 py-2 rounded-xl border border-cyan-500/40 bg-cyan-950/50 text-cyan-300 font-mono text-xs hover:bg-cyan-950 transition flex items-center gap-2 whitespace-nowrap"
            >
              <Cpu className="w-4 h-4" />
              <span>{t('nav.hardware3d')}</span>
            </button>
            <button
              onClick={() => navigateTo('teach_labs')}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold font-mono text-xs hover:from-cyan-400 hover:to-emerald-400 transition flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'fr' ? 'Nouveau Labo YAML' : 'New YAML Lab'}</span>
            </button>
            <button
              onClick={() => navigateTo('teach_cohorts')}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 font-mono text-xs hover:text-white transition flex items-center gap-2 whitespace-nowrap"
            >
              <QrCode className="w-4 h-4 text-emerald-400" />
              <span>{language === 'fr' ? 'Appel Cohorte' : 'Cohort Roll'}</span>
            </button>
            <button
              onClick={() => navigateTo('profile')}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 font-mono text-xs hover:text-white transition flex items-center gap-2 whitespace-nowrap"
            >
              <User className="w-4 h-4 text-cyan-400" />
              <span>{language === 'fr' ? 'Profil' : 'Profile'}</span>
            </button>
          </div>
        </div>

        <RoleSubNav
          tabs={INSTRUCTOR_NAV_TABS}
          activeView={currentView === 'teach' ? 'teach' : currentView}
          rightSlot={
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          }
        />

        {loadError && (
          <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-950/30 text-rose-200 font-mono text-xs flex items-center justify-between gap-4">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{loadError}</span>
            </span>
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30 shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {statusBanner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {statusBanner}
            </span>
            <button onClick={() => setStatusBanner(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs tabular-nums">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'File d’Évaluation' : 'Pending Grading Queue'}
            </span>
            <div className="text-2xl font-bold text-cyan-400">
              {loading
                ? '...'
                : `${pendingSubmissions.length} ${language === 'fr' ? 'Soumissions' : 'Submissions'}`}
            </div>
            <span className="text-[10px] text-slate-400">
              {submissions.length}{' '}
              {language === 'fr' ? 'au total dans le registre' : 'total recorded in ledger'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Apprenants à Risque' : 'At-Risk Learners'}
            </span>
            <div className="text-2xl font-bold text-rose-400">
              {loading
                ? '...'
                : `${Math.max(0, atRiskLearners.length - intervenedIds.length)} ${
                    language === 'fr' ? 'Signalés' : 'Flagged'
                  }`}
            </div>
            <span className="text-[10px] text-slate-400">
              {language === 'fr'
                ? `Sur ${students.length} étudiants inscrits`
                : `Across ${students.length} enrolled students`}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Labos YAML Créés' : 'Authored YAML Labs'}
            </span>
            <div className="text-2xl font-bold text-emerald-400">
              {loading
                ? '...'
                : `${authoredLabs.length} ${language === 'fr' ? 'Topologies' : 'Topologies'}`}
            </div>
            <span className="text-[10px] text-slate-400">
              {authoredLabs.filter((l) => l.status === 'published').length}{' '}
              {language === 'fr' ? 'publiés aux cohortes' : 'published to cohorts'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Escalades IA Ouvertes' : 'Open AI Escalations'}
            </span>
            <div className="text-2xl font-bold text-amber-400">
              {loading ? '...' : `${openEscalations.length} Tickets`}
            </div>
            <span className="text-[10px] text-slate-400">
              {language === 'fr'
                ? 'Questions en attente de réponse'
                : 'Learner questions awaiting SME reply'}
            </span>
          </div>
        </div>

        {/* At-Risk Learner Alerts Banner */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-rose-400 font-mono text-xs font-bold uppercase">
              <AlertTriangle className="w-4 h-4" />
              <span>At-Risk Student Alerts (Rubric &amp; Attendance Tripwires)</span>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('teach_cohorts')}
              className="text-xs font-mono text-cyan-400 hover:underline flex items-center gap-1"
            >
              <span>Manage Cohort Roll</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : atRiskLearners.length === 0 ? (
            <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-400 flex items-center justify-between gap-4">
              <span>All enrolled learners are currently meeting attendance and rubric thresholds.</span>
              <button
                type="button"
                onClick={() => navigateTo('teach_cohorts')}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white hover:bg-slate-800 shrink-0"
              >
                Open Cohort Attendance
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {atRiskLearners.map((st) => (
                <div
                  key={st.id}
                  className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between space-y-3 font-mono text-xs"
                >
                  <div>
                    <div className="flex justify-between items-center">
                      <span className="text-white font-bold">{st.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          st.severity === 'CRITICAL'
                            ? 'bg-rose-950 text-rose-400 border-rose-500/40'
                            : 'bg-amber-950 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {st.severity}
                      </span>
                    </div>
                    <p className="text-slate-400 text-xs font-sans mt-1">{st.issue}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-900 flex justify-between items-center gap-2">
                    <span className="text-cyan-400 text-[11px]">{st.recommendedAction}</span>
                    <button
                      onClick={() => {
                        hasMutatedRef.current = true;
                        if (!intervenedIds.includes(st.id)) {
                          setIntervenedIds((prev) => [...prev, st.id]);
                        }
                        void enqueueInstructorGrade({
                          submissionId: `int-${st.id}`,
                          studentId: st.id,
                          studentName: st.name,
                          labTitle: st.recommendedAction,
                          score: 0,
                          action: 'intervention',
                          note: st.issue,
                        });
                        setStatusBanner(
                          `Intervention dispatched for ${st.name} (${
                            isOnline ? 'synced' : 'queued offline for sync'
                          }).`
                        );
                      }}
                      className={`px-3 py-1 rounded-lg font-bold text-[11px] ${
                        intervenedIds.includes(st.id)
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-rose-500 hover:bg-rose-400 text-slate-950'
                      }`}
                    >
                      {intervenedIds.includes(st.id) ? 'Dispatched ✓' : 'Intervene'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Grading Queue Table / Escalations Preview */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <span className="font-bold text-white text-base">
                Grading &amp; Evaluation Queue
              </span>
              <button
                type="button"
                onClick={() => navigateTo('teach_gradebook')}
                className="text-xs font-mono text-cyan-400 hover:underline"
              >
                Full Gradebook →
              </button>
            </div>

            <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
              <button
                onClick={() => setSelectedQueueTab('labs')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  selectedQueueTab === 'labs'
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Lab Submissions ({pendingSubmissions.length})
              </button>
              <button
                onClick={() => setSelectedQueueTab('escalations')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  selectedQueueTab === 'escalations'
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                AI Escalations ({openEscalations.length})
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="h-12 rounded-xl bg-slate-950 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : selectedQueueTab === 'labs' ? (
            pendingSubmissions.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3 font-mono text-xs">
                <div className="text-white font-bold text-sm">
                  No Pending Submissions in Queue
                </div>
                <p className="text-slate-400 font-sans max-w-md mx-auto">
                  When learners submit interactive lab diagnostics, they appear here for SME sign-off or remediation flagging.
                </p>
                <div className="flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateTo('teach_gradebook')}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold"
                  >
                    Inspect Full Gradebook
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('teach_labs')}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                  >
                    Author YAML Lab
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-800/80 uppercase text-[10px]">
                      <th className="pb-3">Student</th>
                      <th className="pb-3">Lab Title</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3">Score</th>
                      <th className="pb-3">Submitted</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-300">
                    {pendingSubmissions.slice(0, 10).map((sub) => {
                      const pct = Math.round(
                        ((sub.score || 0) / Math.max(1, sub.maxScore || 100)) * 100
                      );
                      const isFlagged =
                        sub.status === 'flagged' || flaggedIds.includes(sub.id);
                      return (
                        <tr key={sub.id} className="hover:bg-slate-950/40 transition">
                          <td className="py-3">
                            <div className="font-bold text-white">
                              {sub.studentName || sub.studentId}
                            </div>
                            <div className="text-[10px] text-slate-500">{sub.studentId}</div>
                          </td>
                          <td className="py-3">{sub.labTitle || sub.labId}</td>
                          <td className="py-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                                isFlagged
                                  ? 'bg-rose-950 text-rose-400 border-rose-500/30'
                                  : 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                              }`}
                            >
                              {isFlagged ? 'flagged' : sub.status}
                            </span>
                          </td>
                          <td className="py-3 tabular-nums">
                            <span
                              className={`px-2 py-0.5 rounded font-bold ${
                                pct >= 80
                                  ? 'text-emerald-400 bg-emerald-950/40'
                                  : 'text-rose-400 bg-rose-950/40'
                              }`}
                            >
                              {pct}%
                            </span>
                          </td>
                          <td className="py-3 text-slate-400 tabular-nums">
                            {sub.completedAt
                              ? new Date(sub.completedAt).toLocaleDateString()
                              : 'Recent'}
                          </td>
                          <td className="py-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => void handleFlagSubmission(sub)}
                              className="px-2.5 py-1 rounded-lg border border-amber-500/30 text-amber-300 hover:bg-amber-950/50 text-[11px] inline-flex items-center gap-1"
                            >
                              <Flag className="w-3 h-3" />
                              <span>Flag</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                hasMutatedRef.current = true;
                                if (!signedIds.includes(sub.id)) {
                                  setSignedIds((prev) => [...prev, sub.id]);
                                }
                                void enqueueInstructorGrade({
                                  submissionId: sub.id,
                                  studentId: sub.studentId,
                                  studentName: sub.studentName || sub.studentId,
                                  labTitle: sub.labTitle || sub.labId,
                                  score: pct,
                                  action: 'grade_sign',
                                  note: sub.faultInjected || 'SME graded via dashboard',
                                });
                                setStatusBanner(
                                  `Signed off submission ${sub.id} (${sub.studentName} · ${pct}%) — ${
                                    isOnline ? 'synced' : 'queued offline for sync'
                                  }.`
                                );
                              }}
                              className={`px-3 py-1 rounded-lg font-bold transition text-xs ${
                                signedIds.includes(sub.id)
                                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-slate-800 hover:bg-slate-700 text-white'
                              }`}
                            >
                              {signedIds.includes(sub.id) ? 'Signed ✓' : 'Grade & Sign'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : openEscalations.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3 font-mono text-xs">
              <div className="text-white font-bold text-sm">No Open AI Escalation Tickets</div>
              <p className="text-slate-400 font-sans max-w-md mx-auto">
                Student questions escalated from the Socratic Tutor or Dashboard appear here for instructor review.
              </p>
              <button
                type="button"
                onClick={() => navigateTo('teach_qa')}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold"
              >
                Open Q&amp;A Escalation Console
              </button>
            </div>
          ) : (
            <div className="space-y-3 font-mono text-xs">
              {openEscalations.slice(0, 6).map((esc) => (
                <div
                  key={esc.id}
                  className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-white font-bold">{esc.topic}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-500/30 text-[10px] uppercase">
                        {esc.status}
                      </span>
                    </div>
                    <p className="text-slate-400 font-sans text-xs">{esc.question}</p>
                    <div className="text-[10px] text-slate-500">
                      Student: {esc.studentName} •{' '}
                      {new Date(esc.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('teach_qa')}
                    className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold shrink-0"
                  >
                    Respond in Q&amp;A →
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
