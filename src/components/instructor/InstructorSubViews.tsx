import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Flag,
  MessageSquareWarning,
  RefreshCw,
  Search,
  Send,
  Users,
  Plus,
  Archive,
  UserPlus,
  UserMinus,
  BellRing,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { auth, getAuthHeaders } from '../../lib/firebase';
import { RoleSubNav } from '../common/RoleSubNav';
import { INSTRUCTOR_NAV_TABS } from './instructorNav';
import { LiveQrSessionPanel } from '../attendance/LiveQrSessionPanel';
import { evaluateEarlyWarningCandidates } from '../../../shared/phase5';
import {
  AiEscalationRecord,
  AttendanceRecord,
  CohortRecord,
  firestoreService,
  LabSubmissionRecord,
  StudentRosterSummary,
} from '../../services/firestoreService';

export const InstructorGradebookView: React.FC = () => {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline, enqueueInstructorGrade } = useOffline();

  const [submissions, setSubmissions] = useState<LabSubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'submitted' | 'in_progress' | 'graded' | 'flagged'
  >('all');
  const [selectedSub, setSelectedSub] = useState<LabSubmissionRecord | null>(null);
  const [reviewerNote, setReviewerNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadGradebook = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const list = await firestoreService.listAllLabSubmissions();
      setSubmissions(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load lab submissions gradebook.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadGradebook();
  }, [loadGradebook]);

  useEffect(() => {
    if (!isOnline || user?.isDemoPersona || !auth.currentUser) return;
    const unsub = firestoreService.subscribeAllLabSubmissions(
      (list) => {
        setSubmissions(list);
        setLoading(false);
      },
      () => {}
    );
    return () => unsub();
  }, [isOnline, user?.isDemoPersona]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return submissions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (s.studentName || '').toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        (s.labTitle || s.labId).toLowerCase().includes(q)
      );
    });
  }, [searchTerm, statusFilter, submissions]);

  const handleReviewStatus = async (status: 'flagged' | 'submitted') => {
    if (!selectedSub) return;
    setSavingReview(true);
    try {
      await firestoreService.saveInstructorSubmissionReview({
        submissionId: selectedSub.id,
        status,
        reviewerNote: reviewerNote.trim() || `Marked ${status} by instructor`,
        reviewedBy: user?.id || 'instructor',
      });
      if (status === 'flagged' && isOnline && auth.currentUser && user?.id && selectedSub.studentId) {
        await firestoreService
          .createUserNotification({
            recipientUid: selectedSub.studentId,
            recipientRole: 'student',
            category: 'grade',
            titleEn: `Lab Flagged: ${selectedSub.labTitle || selectedSub.labId}`,
            titleFr: `Labo Signalé : ${selectedSub.labTitle || selectedSub.labId}`,
            bodyEn:
              reviewerNote.trim() ||
              'Your instructor flagged this lab submission for follow-up remediation.',
            bodyFr:
              reviewerNote.trim() ||
              'Votre instructeur a signalé ce labo pour révision et remédiation.',
            targetPath: '/progress',
            createdBy: user.id,
          })
          .catch(() => {});
      }
      setSubmissions((prev) =>
        prev.map((row) =>
          row.id === selectedSub.id
            ? { ...row, status, reviewerNote: reviewerNote.trim() || row.reviewerNote }
            : row
        )
      );
      setBanner(
        language === 'fr'
          ? `Statut de soumission ${selectedSub.id} mis à jour : ${status.toUpperCase()}.`
          : `Updated submission ${selectedSub.id} status to ${status.toUpperCase()}.`
      );
      setSelectedSub(null);
      setReviewerNote('');
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to update submission review.');
    } finally {
      setSavingReview(false);
    }
  };

  const handleGradeAndSign = async (sub: LabSubmissionRecord) => {
    const pct = Math.round(((sub.score || 0) / Math.max(1, sub.maxScore || 100)) * 100);
    await enqueueInstructorGrade({
      submissionId: sub.id,
      studentId: sub.studentId,
      studentName: sub.studentName || sub.studentId,
      labTitle: sub.labTitle || sub.labId,
      score: pct,
      action: 'grade_sign',
      note: reviewerNote.trim() || sub.faultInjected || 'Official SME grade sign-off',
    });
    if (isOnline && auth.currentUser && user?.id && sub.studentId) {
      await firestoreService
        .createUserNotification({
          recipientUid: sub.studentId,
          recipientRole: 'student',
          category: 'grade',
          titleEn: `Official Grade Signed: ${sub.labTitle || sub.labId} (${pct}%)`,
          titleFr: `Note Officielle Validée : ${sub.labTitle || sub.labId} (${pct}%)`,
          bodyEn: `Your instructor signed off your ${sub.labTitle || sub.labId} lab evaluation (${pct}%).`,
          bodyFr: `Votre instructeur a validé votre évaluation pour ${sub.labTitle || sub.labId} (${pct}%).`,
          targetPath: '/progress',
          createdBy: user.id,
        })
        .catch(() => {});
    }
    setSubmissions((prev) =>
      prev.map((row) => (row.id === sub.id ? { ...row, status: 'graded' } : row))
    );
    setBanner(
      language === 'fr'
        ? `Note officielle validée pour ${sub.studentName || sub.studentId} (${pct}%) — ${
            isOnline ? 'synchronisée' : 'en file hors-ligne'
          }.`
        : `Signed official grade for ${sub.studentName || sub.studentId} (${pct}%) — ${
            isOnline ? 'synced to gradebook' : 'queued offline'
          }.`
    );
    setSelectedSub(null);
  };

  const handleExportCsv = () => {
    const header = 'SubmissionID,StudentID,StudentName,LabID,LabTitle,Score,MaxScore,Status,CompletedAt\n';
    const rows = filtered
      .map((s) =>
        [
          s.id,
          s.studentId,
          s.studentName || '',
          s.labId,
          s.labTitle || '',
          s.score,
          s.maxScore || 100,
          s.status,
          s.completedAt || '',
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `instructor-gradebook-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setBanner(`Exported ${filtered.length} gradebook records.`);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-medium bg-cyan-950/60 border border-cyan-500/40 text-cyan-400 mb-2">
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>{t('portal.gradebook').toUpperCase()}</span>
            </div>
            <h1 className="text-3xl font-black text-white tracking-tight">
              {language === 'fr'
                ? 'Registre des Soumissions & Émargement'
                : 'Submissions Ledger & Sign-Off'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Inspectez les labos soumis, ajoutez des notes de remédiation ou validez les notes officielles.'
                : 'Inspect submitted labs, record SME remediation notes, flag anomalies, or sign official grades.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-200 font-mono text-xs flex items-center gap-2 self-start"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>{language === 'fr' ? 'Exporter CSV' : 'Export CSV'}</span>
          </button>
        </div>

        <RoleSubNav
          tabs={INSTRUCTOR_NAV_TABS}
          activeView="teach_gradebook"
          rightSlot={
            <button
              type="button"
              onClick={() => void loadGradebook()}
              className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono text-xs flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{language === 'fr' ? 'Actualiser' : 'Refresh'}</span>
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
              onClick={() => void loadGradebook()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              {language === 'fr' ? 'Réessayer' : 'Retry'}
            </button>
          </div>
        )}

        {banner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {banner}
            </span>
            <button onClick={() => setBanner(null)} className="underline text-[11px]">
              {language === 'fr' ? 'Fermer' : 'Dismiss'}
            </button>
          </div>
        )}

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 font-mono text-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'submitted', 'flagged', 'graded', 'in_progress'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg border uppercase text-[10px] font-bold transition whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={language === 'fr' ? 'Filtrer par apprenant ou labo...' : 'Filter by student or lab...'}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((r) => (
                <div
                  key={r}
                  className="h-12 rounded-xl bg-slate-950 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
              <div className="text-white font-bold text-sm">
                {language === 'fr' ? 'Aucune Soumission Trouvée' : 'No Matching Lab Submissions'}
              </div>
              <p className="text-slate-400 font-sans text-xs">
                {language === 'fr'
                  ? 'Ajustez votre filtre de statut ou attendez les soumissions des apprenants.'
                  : 'Adjust your status filter or wait for cohort learners to submit lab runs.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-800 uppercase text-[10px]">
                    <th className="pb-3">{language === 'fr' ? 'Apprenant' : 'Student'}</th>
                    <th className="pb-3">{language === 'fr' ? 'Scénario Labo' : 'Lab Scenario'}</th>
                    <th className="pb-3">{language === 'fr' ? 'Note' : 'Score'}</th>
                    <th className="pb-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                    <th className="pb-3">{language === 'fr' ? 'Remarque' : 'Note'}</th>
                    <th className="pb-3 text-right">{language === 'fr' ? 'Inspecter' : 'Inspect'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {filtered.map((sub) => {
                    const pct = Math.round(
                      ((sub.score || 0) / Math.max(1, sub.maxScore || 100)) * 100
                    );
                    return (
                      <tr key={sub.id} className="hover:bg-slate-950/40 transition">
                        <td className="py-3">
                          <div className="text-white font-bold">
                            {sub.studentName || sub.studentId}
                          </div>
                          <div className="text-[10px] text-slate-500">{sub.studentId}</div>
                        </td>
                        <td className="py-3">{sub.labTitle || sub.labId}</td>
                        <td className="py-3 tabular-nums font-bold text-white">{pct}%</td>
                        <td className="py-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                              sub.status === 'graded'
                                ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                                : sub.status === 'flagged'
                                ? 'bg-rose-950 text-rose-400 border-rose-500/30'
                                : 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        <td className="py-3 text-slate-400 max-w-xs truncate font-sans">
                          {sub.reviewerNote || '—'}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSub(sub);
                              setReviewerNote(sub.reviewerNote || '');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold"
                          >
                            {language === 'fr' ? 'Évaluer' : 'Review'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="text-cyan-400 font-bold uppercase text-[10px]">
                  {language === 'fr' ? 'Inspection Soumission' : 'Submission Inspection'}
                </div>
                <h3 className="text-lg font-bold text-white">
                  {selectedSub.studentName || selectedSub.studentId}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSub(null)}
                className="text-slate-400 hover:text-white underline"
              >
                {language === 'fr' ? 'Fermer' : 'Close'}
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="text-white font-bold">
                {selectedSub.labTitle || selectedSub.labId}
              </div>
              <div className="text-slate-400 tabular-nums">
                {language === 'fr' ? 'Note' : 'Score'}: {selectedSub.score} / {selectedSub.maxScore || 100} ·{' '}
                {language === 'fr' ? 'Statut' : 'Status'}:{' '}
                <span className="uppercase text-cyan-300">{selectedSub.status}</span>
              </div>
              {selectedSub.faultInjected && (
                <div className="text-amber-300">
                  {language === 'fr' ? 'Panne' : 'Fault'}: {selectedSub.faultInjected}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-slate-400 uppercase text-[10px] block">
                {language === 'fr' ? 'Note de Révision Instructeur' : 'Instructor Review Note'}
              </label>
              <textarea
                rows={3}
                value={reviewerNote}
                onChange={(e) => setReviewerNote(e.target.value)}
                placeholder={
                  language === 'fr'
                    ? 'Documenter le retour technique ou la remédiation requise...'
                    : 'Document troubleshooting feedback or remediation requirement...'
                }
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-slate-200 font-sans focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={savingReview || selectedSub.status === 'graded'}
                onClick={() => void handleReviewStatus('flagged')}
                className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-950 text-rose-300 border border-rose-500/40 font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{language === 'fr' ? 'Signaler Remédiation' : 'Flag Remediation'}</span>
              </button>
              <button
                type="button"
                disabled={savingReview || selectedSub.status === 'graded'}
                onClick={() => void handleReviewStatus('submitted')}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold disabled:opacity-40"
              >
                {language === 'fr' ? 'Sauver Note Seule' : 'Save Note Only'}
              </button>
              <button
                type="button"
                onClick={() => void handleGradeAndSign(selectedSub)}
                className="ml-auto px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
              >
                {language === 'fr' ? 'Noter & Signer Officiel ✓' : 'Grade & Sign Official ✓'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const InstructorCohortsView: React.FC = () => {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline, enqueueInstructorAttendance } = useOffline();

  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [students, setStudents] = useState<StudentRosterSummary[]>([]);
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [cohortId, setCohortId] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [searchStudent, setSearchStudent] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Cohort Create / Edit Modal State
  const [cohortModalOpen, setCohortModalOpen] = useState(false);
  const [editingCohortId, setEditingCohortId] = useState<string | null>(null);
  const [cohortNameDraft, setCohortNameDraft] = useState('');
  const [cohortCodeDraft, setCohortCodeDraft] = useState('');
  const [cohortTrackDraft, setCohortTrackDraft] = useState<'networking' | 'maintenance' | 'dual'>('dual');
  const [cohortTargetCertDraft, setCohortTargetCertDraft] = useState('Cisco CCNA 200-301');
  const [savingCohort, setSavingCohort] = useState(false);
  const [evaluatingAlerts, setEvaluatingAlerts] = useState(false);

  const loadCohorts = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [rosterRes, attRes, cohortsRes] = await Promise.all([
        firestoreService.listStudentRosterForStaff(),
        firestoreService.listCohortAttendance(),
        firestoreService.listCohorts(),
      ]);
      setStudents(rosterRes);
      setAttendanceList(attRes);
      setCohorts(cohortsRes);
      setCohortId((prev) =>
        prev === 'ALL' || cohortsRes.some((c) => c.id === prev)
          ? prev
          : cohortsRes[0]?.id || 'ALL'
      );
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load cohort roster & attendance.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadCohorts();
  }, [loadCohorts]);

  useEffect(() => {
    if (!isOnline || user?.isDemoPersona || !auth.currentUser) return;
    const unsub = firestoreService.subscribeCohorts(
      (list) => {
        setCohorts(list);
      },
      () => {}
    );
    return () => unsub();
  }, [isOnline, user?.isDemoPersona]);

  const activeCohort = useMemo(
    () => cohorts.find((c) => c.id === cohortId) || null,
    [cohortId, cohorts]
  );

  const attendanceScopeId = activeCohort?.code || (cohortId === 'ALL' ? 'CCNA-2026-ALPHA' : cohortId);

  const statusByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord['status']>();
    for (const rec of attendanceList) {
      if (rec.date === selectedDate && rec.cohortId === attendanceScopeId) {
        map.set(rec.studentId, rec.status);
      }
    }
    return map;
  }, [attendanceList, attendanceScopeId, selectedDate]);

  const filteredStudents = useMemo(() => {
    const q = searchStudent.trim().toLowerCase();
    const memberSet = activeCohort ? new Set(activeCohort.studentIds || []) : null;
    return students.filter((s) => {
      if (memberSet && !memberSet.has(s.id)) return false;
      return (
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
      );
    });
  }, [activeCohort, searchStudent, students]);

  const cohortStats = useMemo(() => {
    const count = filteredStudents.length;
    const avgReadiness =
      count > 0
        ? Math.round(
            filteredStudents.reduce((acc, s) => acc + (s.certReadiness || 0), 0) / count
          )
        : 0;
    const presentCount = filteredStudents.filter((s) => {
      const st = statusByStudent.get(s.id);
      return st === 'present' || st === 'excused';
    }).length;
    return { count, avgReadiness, presentCount };
  }, [filteredStudents, statusByStudent]);

  const openNewCohortModal = () => {
    setEditingCohortId(null);
    setCohortNameDraft('');
    setCohortCodeDraft(`COH-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`);
    setCohortTrackDraft('dual');
    setCohortTargetCertDraft('Cisco CCNA 200-301 + CompTIA A+');
    setCohortModalOpen(true);
  };

  const openEditCohortModal = (c: CohortRecord) => {
    setEditingCohortId(c.id);
    setCohortNameDraft(c.name);
    setCohortCodeDraft(c.code);
    setCohortTrackDraft(c.track);
    setCohortTargetCertDraft(c.targetCert || '');
    setCohortModalOpen(true);
  };

  const handleSaveCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cohortNameDraft.trim() || !cohortCodeDraft.trim()) return;
    setSavingCohort(true);
    try {
      const existing = editingCohortId ? cohorts.find((c) => c.id === editingCohortId) : null;
      const saved = await firestoreService.saveCohort({
        ...(editingCohortId ? { id: editingCohortId } : {}),
        name: cohortNameDraft.trim(),
        code: cohortCodeDraft.trim().toUpperCase(),
        track: cohortTrackDraft,
        instructorId: user?.id || 'instructor',
        instructorName: user?.name || 'Instructor',
        studentIds: existing?.studentIds || [],
        targetCert: cohortTargetCertDraft.trim() || undefined,
        status: existing?.status || 'active',
        createdAt: existing?.createdAt,
      });
      setCohorts((prev) => {
        const rest = prev.filter((c) => c.id !== saved.id);
        return [saved, ...rest];
      });
      setCohortId(saved.id);
      setCohortModalOpen(false);
      setBanner(
        language === 'fr'
          ? `Cohorte "${saved.name}" enregistrée dans Firestore.`
          : `Saved cohort "${saved.name}" (${saved.code}) to Firestore.`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to save cohort.');
    } finally {
      setSavingCohort(false);
    }
  };

  const handleArchiveCohort = async (c: CohortRecord) => {
    try {
      const nextStatus = c.status === 'archived' ? 'active' : 'archived';
      const updated = await firestoreService.saveCohort({ ...c, status: nextStatus });
      setCohorts((prev) => prev.map((row) => (row.id === c.id ? updated : row)));
      setBanner(
        language === 'fr'
          ? `Statut cohorte mis à jour : ${nextStatus.toUpperCase()}.`
          : `Updated cohort "${c.name}" to ${nextStatus.toUpperCase()}.`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to update cohort status.');
    }
  };

  const handleToggleStudentCohort = async (student: StudentRosterSummary, add: boolean) => {
    if (!activeCohort) return;
    try {
      await firestoreService.assignStudentCohort(student.id, activeCohort.id, add);
      setCohorts((prev) =>
        prev.map((c) => {
          if (c.id !== activeCohort.id) return c;
          const nextIds = add
            ? Array.from(new Set([...(c.studentIds || []), student.id]))
            : (c.studentIds || []).filter((id) => id !== student.id);
          return { ...c, studentIds: nextIds };
        })
      );
      setBanner(
        language === 'fr'
          ? `${student.name} ${add ? 'ajouté(e) à' : 'retiré(e) de'} ${activeCohort.code}.`
          : `${add ? 'Assigned' : 'Removed'} ${student.name} ${add ? 'to' : 'from'} ${activeCohort.code}.`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to update student cohort assignment.');
    }
  };

  const handleMarkAttendance = async (
    student: StudentRosterSummary,
    status: AttendanceRecord['status']
  ) => {
    const recordId = `${attendanceScopeId}_${student.id}_${selectedDate}`;
    const optimistic: AttendanceRecord = {
      id: recordId,
      studentId: student.id,
      studentName: student.name,
      cohortId: attendanceScopeId,
      date: selectedDate,
      status,
      checkInMethod: 'manual_override',
    };

    setAttendanceList((prev) => {
      const rest = prev.filter((r) => r.id !== recordId);
      return [optimistic, ...rest];
    });

    try {
      if (isOnline) {
        await firestoreService.upsertAttendanceRecord(optimistic);
        if ((status === 'absent' || status === 'late') && auth.currentUser && user?.id) {
          await firestoreService
            .createUserNotification({
              recipientUid: student.id,
              recipientRole: 'student',
              category: 'attendance',
              titleEn: `Cohort Attendance Logged: ${status.toUpperCase()}`,
              titleFr: `Présence Cohorte Enregistrée : ${status.toUpperCase()}`,
              bodyEn: `Your attendance for ${attendanceScopeId} on ${selectedDate} was marked ${status}.`,
              bodyFr: `Votre présence pour ${attendanceScopeId} le ${selectedDate} a été enregistrée comme : ${status}.`,
              targetPath: '/dashboard',
              createdBy: user.id,
            })
            .catch(() => {});
        }
      }
      await enqueueInstructorAttendance({
        cohortId: attendanceScopeId,
        studentId: student.id,
        studentName: student.name,
        date: selectedDate,
        status,
      });
      setBanner(
        language === 'fr'
          ? `Présence enregistrée pour ${student.name} : ${status.toUpperCase()} (${attendanceScopeId} · ${selectedDate}).`
          : `Recorded ${student.name} as ${status.toUpperCase()} for ${attendanceScopeId} (${selectedDate}).`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to save attendance record.');
    }
  };

  const handleEvaluateCohortAlerts = async () => {
    setEvaluatingAlerts(true);
    try {
      if (auth.currentUser && isOnline) {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/guardian/evaluate-alerts', {
          method: 'POST',
          headers,
          body: JSON.stringify({ attFloor: 85, failThreshold: 2 }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok) {
          setBanner(
            language === 'fr'
              ? `Évaluation terminée : ${data.evaluatedCount || 0} apprenants analysés, ${data.dispatchedCount || 0} alerte(s) envoyée(s).`
              : `Evaluated ${data.evaluatedCount || 0} linked learner(s); dispatched ${data.dispatchedCount || 0} early-warning alert(s).`
          );
          return;
        }
        if (data.code && data.code !== 'CLIENT_FIRESTORE_FALLBACK') {
          setBanner(data.error || 'Unable to evaluate early-warning alerts.');
          return;
        }
      }

      // Starter Tier / local client evaluation over loaded attendance roster
      const attByStudent = new Map<string, { present: number; total: number }>();
      for (const rec of attendanceList) {
        const prev = attByStudent.get(rec.studentId) || { present: 0, total: 0 };
        attByStudent.set(rec.studentId, {
          present: prev.present + (rec.status === 'present' || rec.status === 'excused' ? 1 : 0),
          total: prev.total + 1,
        });
      }
      const candidates = evaluateEarlyWarningCandidates(
        filteredStudents.map((st) => {
          const agg = attByStudent.get(st.id);
          return {
            studentId: st.id,
            studentName: st.name,
            consentStatus: 'granted',
            attendanceRate: agg && agg.total > 0 ? Math.round((agg.present / agg.total) * 100) : null,
            recentScores: [],
          };
        }),
        {
          guardianId: user?.id || 'instructor',
          attFloor: 85,
          failThreshold: 2,
          preferredChannel: 'portal',
          enforceAdultStudentConsent: false,
          allowedSections: ['attendance', 'grades'],
        }
      );
      setBanner(
        candidates.length > 0
          ? language === 'fr'
            ? `${candidates.length} apprenant(s) sous le seuil de 85 % d’assiduité dans cette cohorte.`
            : `Flagged ${candidates.length} learner(s) below 85% cohort attendance floor: ${candidates
                .map((c) => c.studentName)
                .join(', ')}.`
          : language === 'fr'
          ? `Aucun décrochage d’assiduité (<85 %) détecté sur ${filteredStudents.length} apprenants.`
          : `All ${filteredStudents.length} learners in scope meet >= 85% attendance standing.`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to evaluate early-warning alerts.');
    } finally {
      setEvaluatingAlerts(false);
    }
  };

  const unassignedStudents = useMemo(() => {
    if (!activeCohort) return [];
    const currentSet = new Set(activeCohort.studentIds || []);
    return students.filter((s) => !currentSet.has(s.id));
  }, [activeCohort, students]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono font-medium text-emerald-700 dark:text-emerald-400 mb-1">
              <Users className="w-3.5 h-3.5" />
              <span>{t('portal.attendance').toUpperCase()}</span>
            </div>
            <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              {t('cohort.title')}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Créez vos cohortes, affectez les apprenants et suivez l’assiduité quotidienne ou par QR code.'
                : 'Create and manage training cohorts, host live QR check-in sessions, and mark daily lab attendance.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            <button
              type="button"
              disabled={evaluatingAlerts}
              onClick={() => void handleEvaluateCohortAlerts()}
              className="px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 font-mono text-xs font-bold flex items-center gap-1.5 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition disabled:opacity-50"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>{evaluatingAlerts ? (language === 'fr' ? 'Analyse...' : 'Evaluating...') : t('alerts.evaluateBtn')}</span>
            </button>
            <button
              type="button"
              onClick={openNewCohortModal}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{t('cohort.createNew')}</span>
            </button>
          </div>
        </div>

        <RoleSubNav
          tabs={INSTRUCTOR_NAV_TABS}
          activeView="teach_cohorts"
          rightSlot={
            <button
              type="button"
              onClick={() => void loadCohorts()}
              className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{language === 'fr' ? 'Actualiser' : 'Refresh'}</span>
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
              onClick={() => void loadCohorts()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              {language === 'fr' ? 'Réessayer' : 'Retry'}
            </button>
          </div>
        )}

        {banner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {banner}
            </span>
            <button onClick={() => setBanner(null)} className="underline text-[11px]">
              {language === 'fr' ? 'Fermer' : 'Dismiss'}
            </button>
          </div>
        )}

        {/* Cohort Readiness Summary Strip (tabular-nums) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs tabular-nums">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
            <span className="text-slate-500 uppercase text-[10px] block">
              {language === 'fr' ? 'Cohortes Configurées' : 'Active Cohorts'}
            </span>
            <div className="text-2xl font-bold text-slate-900 dark:text-white">
              {cohorts.filter((c) => c.status !== 'archived').length}
            </div>
            <span className="text-[11px] text-cyan-700 dark:text-cyan-400">
              {activeCohort ? `${activeCohort.code} · ${activeCohort.track}` : t('cohort.filterAll')}
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
            <span className="text-slate-500 uppercase text-[10px] block">
              {t('cohort.avgReadiness')}
            </span>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {cohortStats.avgReadiness}%
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {cohortStats.count} {language === 'fr' ? 'apprenants filtrés' : 'learners in scope'}
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1">
            <span className="text-slate-500 uppercase text-[10px] block">
              {language === 'fr' ? 'Émargements du Jour' : "Today's Roll Sign-offs"}
            </span>
            <div className="text-2xl font-bold text-slate-900 dark:text-white">
              {cohortStats.presentCount} / {cohortStats.count}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{selectedDate}</span>
          </div>
        </div>

        {/* Live QR Cohort Check-In Host Panel */}
        <LiveQrSessionPanel
          defaultCohortId={attendanceScopeId}
          cohortOptions={
            cohorts.length > 0
              ? cohorts.map((c) => ({ id: c.code || c.id, label: `${c.code} · ${c.name}` }))
              : undefined
          }
        />

        {/* Active Cohort Roster & Assignment */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 font-mono text-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={cohortId}
                onChange={(e) => setCohortId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              >
                <option value="ALL">{t('cohort.filterAll')}</option>
                {cohorts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name} ({c.studentIds.length}) [{c.status}]
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
              {activeCohort && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditCohortModal(activeCohort)}
                    className="px-3 py-2 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 text-cyan-300 font-bold"
                  >
                    {language === 'fr' ? 'Modifier' : 'Edit Cohort'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleArchiveCohort(activeCohort)}
                    className="px-3 py-2 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 text-amber-300 flex items-center gap-1"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>
                      {activeCohort.status === 'archived'
                        ? language === 'fr'
                          ? 'Réactiver'
                          : 'Restore'
                        : language === 'fr'
                        ? 'Archiver'
                        : 'Archive'}
                    </span>
                  </button>
                </>
              )}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchStudent}
                onChange={(e) => setSearchStudent(e.target.value)}
                placeholder={
                  language === 'fr' ? 'Rechercher un apprenant...' : 'Search student roster...'
                }
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Quick Learner Assignment Bar when a specific cohort is selected */}
          {activeCohort && unassignedStudents.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center gap-2">
              <span className="text-slate-400 flex items-center gap-1.5 mr-1">
                <UserPlus className="w-3.5 h-3.5 text-cyan-400" />
                <span>{t('cohort.assignStudent')}:</span>
              </span>
              {unassignedStudents.slice(0, 6).map((stu) => (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() => void handleToggleStudentCohort(stu, true)}
                  className="px-2.5 py-1 rounded-lg border border-slate-800 bg-slate-900 hover:border-cyan-500 text-slate-200 text-[11px]"
                >
                  + {stu.name}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((r) => (
                <div
                  key={r}
                  className="h-28 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
              <div className="text-white font-bold text-sm">
                {language === 'fr' ? 'Aucun Apprenant Dans Cette Vue' : 'No Enrolled Students Found'}
              </div>
              <p className="text-slate-400 font-sans text-xs max-w-md mx-auto">
                {activeCohort
                  ? language === 'fr'
                    ? 'Utilisez la barre d’affectation ci-dessus pour ajouter des apprenants à cette cohorte.'
                    : 'Use the quick assignment bar above to enroll learners into this cohort.'
                  : language === 'fr'
                  ? 'Les apprenants actifs apparaîtront ici automatiquement pour les émargements.'
                  : 'Active student accounts provisioned by the System Administrator appear here automatically for cohort roll check-ins.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredStudents.map((st) => {
                const current = statusByStudent.get(st.id);
                return (
                  <div
                    key={st.id}
                    className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-white font-bold truncate">{st.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{st.email}</div>
                        <div className="text-[10px] text-cyan-400 uppercase mt-0.5 tabular-nums">
                          {st.track} · {st.certReadiness}%{' '}
                          {language === 'fr' ? 'préparation' : 'readiness'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {current && (
                          <span className="text-emerald-400 uppercase text-[10px] font-bold">
                            {current}
                          </span>
                        )}
                        {activeCohort && (
                          <button
                            type="button"
                            onClick={() => void handleToggleStudentCohort(st, false)}
                            title={
                              language === 'fr' ? 'Retirer de la cohorte' : 'Remove from cohort'
                            }
                            className="p-1 rounded text-slate-500 hover:text-rose-400"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {(['present', 'late', 'excused', 'absent'] as const).map((statusOption) => (
                        <button
                          key={statusOption}
                          type="button"
                          onClick={() => void handleMarkAttendance(st, statusOption)}
                          className={`py-1.5 rounded-lg border text-[10px] capitalize transition ${
                            current === statusOption
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                          }`}
                        >
                          {statusOption}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Cohort Modal */}
      {cohortModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 font-mono text-xs space-y-4">
            <h3 className="text-base font-bold text-white">
              {editingCohortId
                ? language === 'fr'
                  ? 'Modifier la Cohorte'
                  : 'Edit Cohort'
                : t('cohort.createNew')}
            </h3>
            <form onSubmit={handleSaveCohort} className="space-y-3">
              <div>
                <label className="block text-slate-400 mb-1">
                  {language === 'fr' ? 'Nom de Cohorte' : 'Cohort Name'}
                </label>
                <input
                  type="text"
                  required
                  value={cohortNameDraft}
                  onChange={(e) => setCohortNameDraft(e.target.value)}
                  placeholder="CCNA Enterprise Fall Cohort"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">
                    {language === 'fr' ? 'Code Cohorte' : 'Cohort Code'}
                  </label>
                  <input
                    type="text"
                    required
                    value={cohortCodeDraft}
                    onChange={(e) => setCohortCodeDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white uppercase"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">
                    {language === 'fr' ? 'Parcours' : 'Track'}
                  </label>
                  <select
                    value={cohortTrackDraft}
                    onChange={(e) =>
                      setCohortTrackDraft(
                        e.target.value as 'networking' | 'maintenance' | 'dual'
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="dual">Dual Track</option>
                    <option value="networking">Networking / CCNA</option>
                    <option value="maintenance">Hardware / A+</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  {language === 'fr' ? 'Certification Visée' : 'Target Certification'}
                </label>
                <input
                  type="text"
                  value={cohortTargetCertDraft}
                  onChange={(e) => setCohortTargetCertDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCohortModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                >
                  {language === 'fr' ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingCohort}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50"
                >
                  {savingCohort
                    ? language === 'fr'
                      ? 'Enregistrement...'
                      : 'Saving...'
                    : language === 'fr'
                    ? 'Enregistrer Cohorte'
                    : 'Save Cohort'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const InstructorQaView: React.FC = () => {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline } = useOffline();

  const [escalations, setEscalations] = useState<AiEscalationRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_review' | 'resolved'>(
    'all'
  );
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadQa = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const list = await firestoreService.listAiEscalations();
      setEscalations(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load AI Q&A escalation tickets.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadQa();
  }, [loadQa]);

  useEffect(() => {
    if (!isOnline || user?.isDemoPersona || !auth.currentUser) return;
    const unsub = firestoreService.subscribeAiEscalations(
      null,
      (list) => {
        setEscalations(list);
        setLoading(false);
      },
      () => {}
    );
    return () => unsub();
  }, [isOnline, user?.isDemoPersona]);

  const filtered = useMemo(
    () =>
      escalations.filter((e) => statusFilter === 'all' || e.status === statusFilter),
    [escalations, statusFilter]
  );

  const handleRespond = async (
    esc: AiEscalationRecord,
    nextStatus: 'in_review' | 'resolved'
  ) => {
    const responseText = (replyDrafts[esc.id] ?? esc.instructorResponse ?? '').trim();
    if (!responseText) return;
    setSavingId(esc.id);
    try {
      await firestoreService.respondToAiEscalation({
        escalationId: esc.id,
        status: nextStatus,
        instructorResponse: responseText,
        respondedBy: user?.id || 'instructor',
      });
      if (isOnline && auth.currentUser && user?.id && esc.studentId) {
        await firestoreService
          .createUserNotification({
            recipientUid: esc.studentId,
            recipientRole: 'student',
            category: 'escalation',
            titleEn: `Instructor Replied: ${esc.topic}`,
            titleFr: `Réponse Instructeur : ${esc.topic}`,
            bodyEn: responseText.slice(0, 220),
            bodyFr: responseText.slice(0, 220),
            targetPath: '/tutor',
            createdBy: user.id,
          })
          .catch(() => {});
      }
      setEscalations((prev) =>
        prev.map((row) =>
          row.id === esc.id
            ? {
                ...row,
                status: nextStatus,
                instructorResponse: responseText,
                respondedBy: user?.id || 'instructor',
                updatedAt: new Date().toISOString(),
              }
            : row
        )
      );
      setBanner(
        language === 'fr'
          ? `Réponse envoyée à ${esc.studentName} (${nextStatus.toUpperCase()}).`
          : `Sent response to ${esc.studentName} (${nextStatus.toUpperCase()}).`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to save Q&A response.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-medium bg-amber-950/60 border border-amber-500/40 text-amber-300 mb-2">
            <MessageSquareWarning className="w-3.5 h-3.5" />
            <span>{t('portal.escalations').toUpperCase()}</span>
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">
            {language === 'fr'
              ? 'Escalades Apprenants & Mentorat Expert'
              : 'Learner Escalations & SME Mentoring'}
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            {language === 'fr'
              ? 'Répondez directement aux questions réseau et matérielles escaladées depuis le Tuteur IA Socratique.'
              : 'Respond directly to complex networking and hardware diagnostics escalated by learners from the Socratic AI Tutor.'}
          </p>
        </div>

        <RoleSubNav
          tabs={INSTRUCTOR_NAV_TABS}
          activeView="teach_qa"
          rightSlot={
            <button
              type="button"
              onClick={() => void loadQa()}
              className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono text-xs flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{language === 'fr' ? 'Actualiser' : 'Refresh'}</span>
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
              onClick={() => void loadQa()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              {language === 'fr' ? 'Réessayer' : 'Retry'}
            </button>
          </div>
        )}

        {banner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {banner}
            </span>
            <button onClick={() => setBanner(null)} className="underline text-[11px]">
              {language === 'fr' ? 'Fermer' : 'Dismiss'}
            </button>
          </div>
        )}

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 font-mono text-xs">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-4">
            {(['all', 'open', 'in_review', 'resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg border uppercase text-[10px] font-bold transition whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((r) => (
                <div
                  key={r}
                  className="h-28 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
              <div className="text-white font-bold text-sm">
                {language === 'fr' ? 'Aucun Ticket Q&A En Attente' : 'No Q&A Escalation Tickets'}
              </div>
              <p className="text-slate-400 font-sans text-xs max-w-md mx-auto">
                {language === 'fr'
                  ? 'Toutes les questions des apprenants dans ce statut ont été traitées. Les nouvelles escalades apparaîtront ici en direct.'
                  : 'All learner questions in this status bucket have been answered. New tickets filed by students appear here immediately.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((esc) => {
                const draftVal = replyDrafts[esc.id] ?? esc.instructorResponse ?? '';
                return (
                  <div
                    key={esc.id}
                    className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-white font-bold text-sm">{esc.topic}</span>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {language === 'fr' ? 'De' : 'From'}: <span className="text-cyan-400">{esc.studentName}</span> ·{' '}
                          {language === 'fr' ? 'Parcours' : 'Track'}: {(esc.track || 'dual').toUpperCase()} ·{' '}
                          {new Date(esc.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                          esc.status === 'resolved'
                            ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                            : esc.status === 'in_review'
                            ? 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                            : 'bg-amber-950 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {esc.status}
                      </span>
                    </div>

                    <p className="text-slate-200 font-sans text-sm leading-relaxed">
                      {esc.question}
                    </p>

                    <div className="pt-2 border-t border-slate-900 space-y-2">
                      <textarea
                        rows={2}
                        value={draftVal}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [esc.id]: e.target.value }))
                        }
                        placeholder={
                          language === 'fr'
                            ? 'Rédigez une explication technique ou une étape de dépannage...'
                            : 'Write SME explanation or troubleshooting step...'
                        }
                        className="w-full rounded-xl bg-slate-900 border border-slate-800 p-3 text-slate-200 font-sans text-xs focus:outline-none focus:border-cyan-500"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={savingId === esc.id || !draftVal.trim()}
                          onClick={() => void handleRespond(esc, 'in_review')}
                          className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 font-bold disabled:opacity-40 whitespace-nowrap"
                        >
                          {language === 'fr' ? 'En Cours de Revue' : 'Save In Review'}
                        </button>
                        <button
                          type="button"
                          disabled={savingId === esc.id || !draftVal.trim()}
                          onClick={() => void handleRespond(esc, 'resolved')}
                          className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{language === 'fr' ? 'Résoudre & Notifier' : 'Resolve & Notify'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
