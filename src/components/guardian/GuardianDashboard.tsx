import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Download,
  Smartphone,
  Mail,
  Send,
  Lock,
  Save,
  WifiOff,
  TrendingUp,
  User,
  CalendarCheck,
  GraduationCap,
  BellRing,
  AlertCircle,
  RefreshCw,
  Printer,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { auth, getAuthHeaders } from '../../lib/firebase';
import { RoleNavTab, RoleSubNav } from '../common/RoleSubNav';
import { firestoreService, GuardianDossierStudent } from '../../services/firestoreService';
import { evaluateEarlyWarningCandidates, type AlertDispatchRecord } from '../../../shared/phase5';

const GUARDIAN_NAV_TABS: RoleNavTab[] = [
  { view: 'guardian', label: 'Overview', labelFr: 'Vue d’ensemble', icon: ShieldCheck },
  { view: 'guardian_attendance', label: 'Attendance', labelFr: 'Assiduité', icon: CalendarCheck },
  { view: 'guardian_grades', label: 'Grades & Certs', labelFr: 'Notes & Certificats', icon: GraduationCap },
  { view: 'guardian_alerts', label: 'Alert Rules', labelFr: 'Règles d’Alerte', icon: BellRing },
];

interface GuardianDashboardProps {
  activeSubView?: 'overview' | 'attendance' | 'grades' | 'alerts';
}

export const GuardianDashboard: React.FC<GuardianDashboardProps> = ({
  activeSubView = 'overview',
}) => {
  const { user, navigateTo } = useAuth();
  const { t, language } = useLanguage();
  const { settings } = usePlatformConfig();
  const { isOnline, enqueueGuardianAck } = useOffline();

  const showAttendance = settings.guardianAllowedSections.includes('attendance');
  const showGrades = settings.guardianAllowedSections.includes('grades');
  const showCertificates = settings.guardianAllowedSections.includes('certificates');
  const showFees = settings.guardianAllowedSections.includes('fees');

  const [students, setStudents] = useState<GuardianDossierStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLiveSync, setIsLiveSync] = useState(false);

  const [emailAlerts, setEmailAlerts] = useState(true);
  const [smsAlerts, setSmsAlerts] = useState(true);
  const [webhookAlerts, setWebhookAlerts] = useState(true);

  const [ruleAtt01Active, setRuleAtt01Active] = useState(true);
  const [attFloor, setAttFloor] = useState(70);

  const [ruleAssess02Active, setRuleAssess02Active] = useState(true);
  const [failThreshold, setFailThreshold] = useState(2);

  const [notificationDispatched, setNotificationDispatched] = useState(false);
  const [transcriptNotice, setTranscriptNotice] = useState<string | null>(null);
  const [dispatches, setDispatches] = useState<AlertDispatchRecord[]>([]);
  const [evaluatingAlerts, setEvaluatingAlerts] = useState(false);
  const hasEditedRef = useRef(false);

  const loadGuardianData = useCallback(async () => {
    if (!user?.id || !isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [pref, dossier, dispatchList] = await Promise.all([
        firestoreService.getGuardianPreference(user.id),
        firestoreService.listGuardianDossierData(
          user.id,
          user.linkedStudentIds || [],
          settings.guardianAllowedSections
        ),
        firestoreService.listAlertDispatches(user.id).catch(() => [] as AlertDispatchRecord[]),
      ]);

      if (pref && !hasEditedRef.current) {
        setEmailAlerts(pref.emailAlerts);
        setSmsAlerts(pref.smsAlerts);
        setWebhookAlerts(pref.webhookAlerts);
        setAttFloor(pref.attFloor);
        setFailThreshold(pref.failThreshold);
      }
      setStudents(dossier);
      setDispatches(dispatchList);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch linked learner dossier from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline, settings.guardianAllowedSections, user?.id, user?.linkedStudentIds]);

  useEffect(() => {
    void loadGuardianData();
  }, [loadGuardianData]);

  const linkedStudentKey = students.map((s) => s.id).sort().join(',');

  useEffect(() => {
    if (
      !isOnline ||
      user?.isDemoPersona ||
      !auth.currentUser ||
      !linkedStudentKey ||
      (!showGrades && !showCertificates)
    ) {
      setIsLiveSync(false);
      return;
    }
    const ids = linkedStudentKey.split(',').filter(Boolean);
    setIsLiveSync(true);
    const unsubs: Array<() => void> = [];
    for (const sid of ids) {
      if (showGrades) {
        unsubs.push(
          firestoreService.subscribeUserGrades(
            sid,
            (gradesList) => {
              setStudents((prev) =>
                prev.map((s) => (s.id === sid ? { ...s, grades: gradesList } : s))
              );
            },
            () => {}
          )
        );
      }
      if (showCertificates) {
        unsubs.push(
          firestoreService.subscribeUserCertificates(
            sid,
            (certsList) => {
              setStudents((prev) =>
                prev.map((s) => (s.id === sid ? { ...s, certificates: certsList } : s))
              );
            },
            () => {}
          )
        );
      }
    }
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [isOnline, linkedStudentKey, showCertificates, showGrades, user?.isDemoPersona]);

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    students: GuardianDossierStudent[];
    emailAlerts: boolean;
    smsAlerts: boolean;
    webhookAlerts: boolean;
    attFloor: number;
    failThreshold: number;
    ruleAtt01Active: boolean;
    ruleAssess02Active: boolean;
  }>({
    routeKey: `staff-guardian-${activeSubView}`,
    path: `/guardian${activeSubView === 'overview' ? '' : `/${activeSubView}`}`,
    title: 'Guardian & Sponsor Compliance Portal',
    data: {
      students,
      emailAlerts,
      smsAlerts,
      webhookAlerts,
      attFloor,
      failThreshold,
      ruleAtt01Active,
      ruleAssess02Active,
    },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data && !hasEditedRef.current) {
      const d = cachedSnapshot.data;
      if (Array.isArray(d.students)) setStudents(d.students);
      setEmailAlerts(d.emailAlerts);
      setSmsAlerts(d.smsAlerts);
      setWebhookAlerts(d.webhookAlerts);
      setAttFloor(d.attFloor);
      setFailThreshold(d.failThreshold);
      setRuleAtt01Active(d.ruleAtt01Active);
      setRuleAssess02Active(d.ruleAssess02Active);
      setLoading(false);
    }
  }, [cachedSnapshot, isOnline]);

  const handleSaveRules = async () => {
    hasEditedRef.current = true;
    try {
      if (isOnline && user?.id) {
        await firestoreService.saveGuardianPreference({
          uid: user.id,
          emailAlerts,
          smsAlerts,
          webhookAlerts,
          attFloor,
          failThreshold,
          lastAction: 'update_rules',
          updatedAt: new Date().toISOString(),
        });
      }
      await enqueueGuardianAck({
        action: 'update_rules',
        emailAlerts,
        smsAlerts,
        webhookAlerts,
        attFloor,
        failThreshold,
      });
      setTranscriptNotice(
        `Alert policies saved (Attendance >= ${attFloor}%, Threshold ${failThreshold} quizzes) — ${
          isOnline ? 'synced to Firestore' : 'queued offline'
        }.`
      );
    } catch (err) {
      setTranscriptNotice(
        err instanceof Error ? err.message : 'Unable to save guardian preferences.'
      );
    }
  };

  const handleTestDispatch = async () => {
    hasEditedRef.current = true;
    setNotificationDispatched(true);
    try {
      if (isOnline && user?.id) {
        await firestoreService.saveGuardianPreference({
          uid: user.id,
          emailAlerts,
          smsAlerts,
          webhookAlerts,
          attFloor,
          failThreshold,
          lastAction: 'test_dispatch',
          updatedAt: new Date().toISOString(),
        });
      }
      await enqueueGuardianAck({
        action: 'test_dispatch',
        emailAlerts,
        smsAlerts,
        webhookAlerts,
        attFloor,
        failThreshold,
      });
      setTranscriptNotice(
        `Test sponsor notification logged (${isOnline ? 'synced to Firestore' : 'queued offline'}).`
      );
    } catch (err) {
      setTranscriptNotice(
        err instanceof Error ? err.message : 'Unable to dispatch test notification.'
      );
    }
    setTimeout(() => setNotificationDispatched(false), 3000);
  };

  const handlePrintDigest = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleEvaluateAlerts = async () => {
    if (!user?.id || !isOnline) return;
    setEvaluatingAlerts(true);
    try {
      if (auth.currentUser) {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/guardian/evaluate-alerts', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            guardianId: user.id,
            attFloor,
            failThreshold,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && Array.isArray(data.alerts)) {
          setDispatches((prev) => [...(data.alerts as AlertDispatchRecord[]), ...prev]);
          setTranscriptNotice(
            language === 'fr'
              ? `Évaluation : ${data.evaluatedCount || students.length} dossier(s) analysé(s), ${data.dispatchedCount || 0} alerte(s) émise(s).`
              : `Evaluated ${data.evaluatedCount || students.length} linked dossier(s); dispatched ${data.dispatchedCount || 0} alert(s).`
          );
          return;
        }
        if (data.code && data.code !== 'CLIENT_FIRESTORE_FALLBACK') {
          setTranscriptNotice(data.error || 'Unable to evaluate early-warning alerts.');
          return;
        }
      }

      // Starter Tier / Preview fallback evaluation directly against loaded dossiers
      const preferredChannel: 'portal' | 'email' | 'sms' | 'webhook' = smsAlerts
        ? 'sms'
        : emailAlerts
        ? 'email'
        : webhookAlerts
        ? 'webhook'
        : 'portal';

      const candidates = evaluateEarlyWarningCandidates(
        students.map((st) => ({
          studentId: st.id,
          studentName: st.name,
          consentStatus: st.consentStatus,
          attendanceRate: st.attendanceRate,
          recentScores: st.grades.map((g) => g.score),
        })),
        {
          guardianId: user.id,
          attFloor,
          failThreshold,
          preferredChannel,
          enforceAdultStudentConsent: settings.enforceAdultStudentConsent,
          allowedSections: settings.guardianAllowedSections,
        }
      );

      const nowIso = new Date().toISOString();
      const created: AlertDispatchRecord[] = [];
      for (const c of candidates) {
        const dispatchId = `disp_${c.ruleCode.toLowerCase()}_${c.studentId.slice(0, 10)}_${Date.now().toString(36)}`;
        const record: AlertDispatchRecord = {
          id: dispatchId,
          ...c,
          triggeredByUid: user.id,
          createdAt: nowIso,
        };
        if (auth.currentUser) {
          await firestoreService.createAlertDispatch(record).catch(() => undefined);
          await firestoreService
            .createUserNotification({
              recipientUid: user.id,
              recipientRole: 'guardian',
              category: 'guardian',
              titleEn: `${c.ruleCode}: Early-Warning Alert`,
              titleFr: `${c.ruleCode} : Alerte Précoce`,
              bodyEn: c.summaryEn,
              bodyFr: c.summaryFr,
              targetPath: '/guardian/alerts',
              createdBy: user.id,
            })
            .catch(() => undefined);
        }
        created.push(record);
      }

      if (created.length > 0) {
        setDispatches((prev) => [...created, ...prev]);
      }
      setTranscriptNotice(
        created.length > 0
          ? language === 'fr'
            ? `${created.length} alerte(s) précoce(s) enregistrée(s) et transmise(s).`
            : `Dispatched ${created.length} early-warning alert(s) honoring consent and privacy rules.`
          : language === 'fr'
          ? `Aucune violation détectée sur ${students.length} dossier(s) sous consentement.`
          : `No threshold breaches detected across ${students.length} consented learner dossier(s).`
      );
    } catch (err) {
      setTranscriptNotice(err instanceof Error ? err.message : 'Unable to evaluate early-warning alerts.');
    } finally {
      setEvaluatingAlerts(false);
    }
  };

  const handleDownloadTranscript = (learner: GuardianDossierStudent) => {
    const consentLocked = settings.enforceAdultStudentConsent && learner.consentStatus === 'revoked';
    const payload = {
      generatedAt: new Date().toISOString(),
      guardianEmail: user?.email || '',
      learnerId: learner.id,
      learnerName: learner.name,
      track: learner.track,
      consentStatus: learner.consentStatus,
      allowedSectionsByAdminPolicy: settings.guardianAllowedSections,
      attendanceRate:
        !consentLocked && showAttendance ? learner.attendanceRate : '[REDACTED_BY_POLICY]',
      attendanceRecords:
        !consentLocked && showAttendance ? learner.attendanceRecords : '[REDACTED_BY_POLICY]',
      grades: !consentLocked && showGrades ? learner.grades : '[REDACTED_BY_POLICY]',
      labSubmissions:
        !consentLocked && showGrades ? learner.submissions : '[REDACTED_BY_POLICY]',
      certificates:
        !consentLocked && showCertificates ? learner.certificates : '[REDACTED_BY_POLICY]',
      adultConsentEnforced: settings.enforceAdultStudentConsent,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `transcript-${learner.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setTranscriptNotice(`Exported policy-filtered transcript for ${learner.name}.`);
  };

  const activeNavView =
    activeSubView === 'attendance'
      ? 'guardian_attendance'
      : activeSubView === 'grades'
      ? 'guardian_grades'
      : activeSubView === 'alerts'
      ? 'guardian_alerts'
      : 'guardian';

  const guardianDisplayName = user?.name || user?.email || 'Authorized Guardian';
  const orgLabel = user?.orgName || 'Family / Sponsor Oversight Portal';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Sponsor Context Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4 font-mono text-xs">
          <div className="flex flex-wrap items-center gap-2.5 text-slate-600 dark:text-slate-400">
            <span className="text-slate-900 dark:text-white font-bold inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>{orgLabel}</span>
            </span>
            <span>·</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-bold tabular-nums">
              {students.length}{' '}
              {language === 'fr'
                ? `Apprenant${students.length === 1 ? '' : 's'} Lié${students.length === 1 ? '' : 's'}`
                : `Linked Learner${students.length === 1 ? '' : 's'}`}
            </span>
            {isLiveSync && (
              <>
                <span>·</span>
                <span className="text-emerald-700 dark:text-emerald-300">{t('portal.liveFeed')}</span>
              </>
            )}
            {isUsingCachedSnapshot && cachedSnapshot && (
              <>
                <span>·</span>
                <span className="text-amber-600 dark:text-amber-300 inline-flex items-center gap-1">
                  <WifiOff className="w-3 h-3" />
                  <span>{language === 'fr' ? 'Copie Hors-Ligne' : 'Offline Copy'}</span>
                </span>
              </>
            )}
          </div>

          <div className="text-right">
            <span className="text-slate-900 dark:text-white font-bold block">{guardianDisplayName}</span>
            <span className="text-slate-500 text-[10px]">
              {user?.email || (language === 'fr' ? 'Compte Tuteur Vérifié' : 'Verified Guardian Account')}
            </span>
          </div>
        </div>

        {/* Title Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="text-xs font-mono font-medium text-blue-700 dark:text-blue-400 mb-1.5">
              {language === 'fr'
                ? 'PORTAIL TUTEUR & SPONSOR · ACCÈS SOUS CONSENTEMENT'
                : 'GUARDIAN & SPONSOR OVERSIGHT · CONSENT-SCOPED'}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
              {language === 'fr'
                ? 'Suivi Apprenant & Conformité Alertes'
                : 'Learner Progress & Alert Compliance'}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-1 max-w-2xl font-sans">
              {language === 'fr'
                ? 'Consultez les présences autorisées, les notes officielles, les certificats obtenus et les alertes précoces.'
                : 'Review consented attendance logs, official grades, earned certificates, and automated early-warning dispatches.'}
            </p>
          </div>

          <div className="print:hidden flex flex-wrap items-center gap-2 font-mono text-xs">
            <button
              type="button"
              onClick={handlePrintDigest}
              className="px-3.5 py-2 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25 font-bold transition flex items-center gap-2 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('consent.printDigest')}</span>
            </button>
            <button
              onClick={() => navigateTo('progress')}
              className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 font-bold transition flex items-center gap-2 whitespace-nowrap"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{t('nav.progress')}</span>
            </button>
            <button
              onClick={() => navigateTo('profile')}
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition flex items-center gap-2 whitespace-nowrap"
            >
              <User className="w-3.5 h-3.5 text-cyan-400" />
              <span>{t('nav.profile')}</span>
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {language === 'fr' ? 'Politique :' : 'Policy:'}{' '}
                {settings.guardianAllowedSections.length > 0
                  ? settings.guardianAllowedSections.join(', ')
                  : language === 'fr'
                  ? 'restreint'
                  : 'restricted'}
              </span>
            </span>
          </div>
        </div>

        <RoleSubNav
          tabs={GUARDIAN_NAV_TABS}
          activeView={activeNavView}
          rightSlot={
            <button
              type="button"
              onClick={() => void loadGuardianData()}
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
              onClick={() => void loadGuardianData()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {transcriptNotice && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{transcriptNotice}</span>
            </span>
            <button onClick={() => setTranscriptNotice(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {/* Dedicated Sub-Views */}
        {activeSubView === 'attendance' && (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-lg font-bold text-white">
                {language === 'fr'
                  ? 'Émargements & Assiduité Apprenants Liés'
                  : 'Linked Learner Attendance Checkpoints'}
              </h2>
              <span className="text-slate-400">
                {language === 'fr' ? 'Politique :' : 'Policy:'}{' '}
                {showAttendance
                  ? language === 'fr'
                    ? 'Visible'
                    : 'Visible'
                  : language === 'fr'
                  ? 'Masqué par Admin'
                  : 'Redacted by Admin'}
              </span>
            </div>

            {!showAttendance ? (
              <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-amber-300 flex items-center gap-3">
                <Lock className="w-5 h-5 shrink-0" />
                <span>
                  {language === 'fr'
                    ? 'La télémétrie d’assiduité est masquée par la politique de confidentialité de l’administrateur.'
                    : "Attendance telemetry is currently hidden by the Institution Administrator's Guardian Privacy Policy."}
                </span>
              </div>
            ) : loading ? (
              <div className="h-32 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse" />
            ) : students.length === 0 ? (
              <EmptyLinkedLearnersCard language={language} />
            ) : (
              <div className="space-y-6">
                {students.map((lr) => {
                  const consentLocked =
                    settings.enforceAdultStudentConsent && lr.consentStatus === 'revoked';
                  return (
                  <div
                    key={lr.id}
                    className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-white font-bold text-base">{lr.name}</div>
                        <div className="text-slate-400 text-[11px]">
                          {lr.email} • {language === 'fr' ? 'Parcours' : 'Track'}: {lr.track}
                        </div>
                      </div>
                      <span className="text-emerald-400 font-bold text-lg tabular-nums">
                        {consentLocked
                          ? 'LOCKED'
                          : lr.attendanceRate !== null
                          ? `${lr.attendanceRate}%`
                          : language === 'fr'
                          ? 'Aucune Session'
                          : 'No Sessions'}
                      </span>
                    </div>

                    {consentLocked ? (
                      <div className="p-3 rounded-xl bg-slate-900 border border-rose-500/30 text-rose-300 text-xs font-sans flex items-center gap-2">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>{t('consent.lockedNotice')}</span>
                      </div>
                    ) : lr.attendanceRecords.length === 0 ? (
                      <div className="text-slate-500 text-xs">
                        {language === 'fr'
                          ? 'Aucun pointage de présence enregistré pour cet apprenant.'
                          : 'No attendance checkpoints logged yet for this learner.'}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <thead>
                            <tr className="text-slate-500 border-b border-slate-800 uppercase text-[10px]">
                              <th className="pb-2">Date</th>
                              <th className="pb-2">{language === 'fr' ? 'Cohorte' : 'Cohort'}</th>
                              <th className="pb-2">{language === 'fr' ? 'Statut' : 'Status'}</th>
                              <th className="pb-2">{language === 'fr' ? 'Pointage' : 'Check-In'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-900 text-slate-300 tabular-nums">
                            {lr.attendanceRecords.map((rec) => (
                              <tr key={rec.id}>
                                <td className="py-2">{rec.date}</td>
                                <td className="py-2">{rec.cohortId}</td>
                                <td className="py-2 uppercase font-bold text-emerald-400">
                                  {rec.status}
                                </td>
                                <td className="py-2 text-slate-400">{rec.checkInMethod}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );})}
              </div>
            )}
          </div>
        )}

        {activeSubView === 'grades' && (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-lg font-bold text-white">
                {language === 'fr'
                  ? 'Notes Officielles, Travaux & Certificats'
                  : 'Official Grades, Lab Submissions & Certificates'}
              </h2>
              <span className="text-slate-400">
                {language === 'fr' ? 'Notes :' : 'Grades:'}{' '}
                {showGrades
                  ? language === 'fr'
                    ? 'Visibles'
                    : 'Visible'
                  : language === 'fr'
                  ? 'Restreint'
                  : 'Restricted'}{' '}
                • {language === 'fr' ? 'Certifs :' : 'Certs:'}{' '}
                {showCertificates
                  ? language === 'fr'
                    ? 'Visibles'
                    : 'Visible'
                  : language === 'fr'
                  ? 'Restreint'
                  : 'Restricted'}
              </span>
            </div>

            {!showGrades && !showCertificates ? (
              <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-amber-300 flex items-center gap-3">
                <Lock className="w-5 h-5 shrink-0" />
                <span>
                  {language === 'fr'
                    ? 'Les notes et certificats sont masqués par la politique de confidentialité de l’administrateur.'
                    : "Grades and certificates are hidden by the Institution Administrator's Guardian Privacy Policy."}
                </span>
              </div>
            ) : loading ? (
              <div className="h-32 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse" />
            ) : students.length === 0 ? (
              <EmptyLinkedLearnersCard language={language} />
            ) : (
              <div className="space-y-6">
                {students.map((lr) => {
                  const consentLocked =
                    settings.enforceAdultStudentConsent && lr.consentStatus === 'revoked';
                  return (
                  <div
                    key={lr.id}
                    className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-white font-bold text-base">{lr.name}</div>
                        <div className="text-slate-400 text-[11px]">
                          {consentLocked
                            ? t('consent.revokedBadge')
                            : `${language === 'fr' ? 'Préparation' : 'Readiness'}: ${lr.certReadiness}% • ${
                                language === 'fr' ? 'Labos Validés' : 'Labs Cleared'
                              }: ${lr.completedLabs} / ${lr.totalLabs}`}
                        </div>
                      </div>
                      {!consentLocked && (
                        <button
                          type="button"
                          onClick={() => handleDownloadTranscript(lr)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white border border-slate-800 flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" />
                          <span>
                            {language === 'fr' ? 'Télécharger Relevé' : 'Download Transcript'}
                          </span>
                        </button>
                      )}
                    </div>

                    {consentLocked ? (
                      <div className="p-3 rounded-xl bg-slate-900 border border-rose-500/30 text-rose-300 text-xs font-sans flex items-center gap-2">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>{t('consent.lockedNotice')}</span>
                      </div>
                    ) : (
                      <>
                        {showGrades && (
                          <div className="space-y-2">
                            <div className="text-cyan-400 font-bold uppercase text-[10px]">
                              Official Published Grades ({lr.grades.length})
                            </div>
                            {lr.grades.length === 0 ? (
                              <div className="text-slate-500">No official grades published yet.</div>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 tabular-nums">
                                {lr.grades.map((g) => (
                                  <div
                                    key={g.id}
                                    className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between"
                                  >
                                    <div>
                                      <div className="text-white font-bold">{g.courseId}</div>
                                      <div className="text-[10px] text-slate-500">
                                        {new Date(g.publishedAt).toLocaleDateString()}
                                      </div>
                                    </div>
                                    <span className="text-emerald-400 font-bold text-sm">
                                      {g.score}% {g.letterGrade ? `(${g.letterGrade})` : ''}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {showCertificates && (
                          <div className="space-y-2 pt-2 border-t border-slate-900">
                            <div className="text-emerald-400 font-bold uppercase text-[10px]">
                              Earned Credentials ({lr.certificates.length})
                            </div>
                            {lr.certificates.length === 0 ? (
                              <div className="text-slate-500">
                                No certificates issued to this learner yet.
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {lr.certificates.map((c) => (
                                  <div
                                    key={c.id}
                                    className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between"
                                  >
                                    <div>
                                      <div className="text-white font-bold">{c.trackTitle}</div>
                                      <div className="text-[10px] text-slate-500">
                                        Hash: {c.hash} • Issued: {c.issuedDate}
                                      </div>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        c.status === 'AUTHENTIC'
                                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                                          : 'bg-rose-950 text-rose-400 border border-rose-500/30'
                                      }`}
                                    >
                                      {c.status}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );})}
              </div>
            )}
          </div>
        )}

        {(activeSubView === 'overview' || activeSubView === 'alerts') && (
          <>
            {/* Contact & Transport Channels */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <span className="text-slate-400 uppercase tracking-wider text-[10px]">
                    Guardian / Sponsor Contact
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold">
                    VERIFIED ACCOUNT
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="text-white font-bold text-base">{guardianDisplayName}</div>
                  <div className="text-slate-400 text-xs">{orgLabel}</div>
                  <div className="pt-2 text-slate-300 space-y-1">
                    <div>
                      Direct Email:{' '}
                      <span className="text-cyan-400">{user?.email || 'Not specified'}</span>
                    </div>
                    <div>
                      Phone:{' '}
                      <span className="text-white">
                        {user?.phoneNumber || 'Managed in Profile'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 flex justify-between text-[11px] text-slate-500">
                  <span>
                    Adult Consent Policy:{' '}
                    <span className="text-emerald-400 font-bold">
                      {settings.enforceAdultStudentConsent ? 'Enforced' : 'Waived'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => navigateTo('profile')}
                    className="text-cyan-400 hover:underline"
                  >
                    Edit Contact ↗
                  </button>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <span className="text-slate-400 uppercase tracking-wider text-[10px]">
                    Notification Channels
                  </span>
                  <span className="text-cyan-400 text-[10px] tabular-nums">
                    {[emailAlerts, smsAlerts, webhookAlerts].filter(Boolean).length} Active Routes
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <Mail className="w-4 h-4 text-cyan-400" />
                      <div>
                        <div className="text-white font-bold">Email Notifications</div>
                        <div className="text-[10px] text-slate-500">
                          Urgent dispatches + daily summary digests
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        hasEditedRef.current = true;
                        setEmailAlerts(!emailAlerts);
                      }}
                      className={`w-10 h-6 rounded-full transition relative ${
                        emailAlerts ? 'bg-cyan-500' : 'bg-slate-800'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                          emailAlerts ? 'right-1' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <Smartphone className="w-4 h-4 text-emerald-400" />
                      <div>
                        <div className="text-white font-bold">SMS Priority Alerts</div>
                        <div className="text-[10px] text-slate-500">
                          Immediate ping on attendance or rubric breaches
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        hasEditedRef.current = true;
                        setSmsAlerts(!smsAlerts);
                      }}
                      className={`w-10 h-6 rounded-full transition relative ${
                        smsAlerts ? 'bg-emerald-500' : 'bg-slate-800'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                          smsAlerts ? 'right-1' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <Send className="w-4 h-4 text-purple-400" />
                      <div>
                        <div className="text-white font-bold">Sponsor Webhook Relay</div>
                        <div className="text-[10px] text-slate-500">
                          Automated compliance alerts webhook
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        hasEditedRef.current = true;
                        setWebhookAlerts(!webhookAlerts);
                      }}
                      className={`w-10 h-6 rounded-full transition relative ${
                        webhookAlerts ? 'bg-purple-500' : 'bg-slate-800'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                          webhookAlerts ? 'right-1' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Proactive Alert Policies Grid */}
            <div className="space-y-4 font-mono text-xs">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  Proactive Alert Policies
                </h2>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={evaluatingAlerts || !isOnline}
                    onClick={() => void handleEvaluateAlerts()}
                    className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>{evaluatingAlerts ? (language === 'fr' ? 'Analyse...' : 'Evaluating...') : t('alerts.evaluateBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTestDispatch()}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-cyan-700 dark:text-cyan-400 font-bold flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {notificationDispatched ? 'Dispatched!' : 'Test Notification'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveRules()}
                    className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold flex items-center gap-1.5 transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isOnline ? 'Save Alert Rules' : 'Queue Rules Offline'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-400 border border-rose-500/30 text-[10px] font-bold">
                        ATT-01
                      </span>
                      <span className="text-white font-bold">Attendance Early-Warning</span>
                    </div>
                    {showAttendance ? (
                      <button
                        type="button"
                        onClick={() => setRuleAtt01Active(!ruleAtt01Active)}
                        className={`w-10 h-6 rounded-full transition relative ${
                          ruleAtt01Active ? 'bg-cyan-500' : 'bg-slate-800'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                            ruleAtt01Active ? 'right-1' : 'left-1'
                          }`}
                        />
                      </button>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
                        LOCKED BY ADMIN
                      </span>
                    )}
                  </div>

                  {showAttendance ? (
                    <div className="space-y-3">
                      <div className="flex justify-between items-center text-[11px] tabular-nums">
                        <span className="text-slate-400">Attendance Floor Trigger:</span>
                        <span className="text-cyan-400 font-bold text-sm">{attFloor}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={95}
                        step={5}
                        value={attFloor}
                        onChange={(e) => {
                          hasEditedRef.current = true;
                          setAttFloor(Number(e.target.value));
                        }}
                        className="w-full accent-cyan-400"
                      />
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-[11px] font-sans">
                        Alerts {guardianDisplayName} when a linked learner drops below {attFloor}% live session attendance.
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-amber-300 text-[11px] font-sans flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>
                        Attendance alerts are hidden by System Administrator Guardian Privacy Policy.
                      </span>
                    </div>
                  )}
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-400 border border-amber-500/30 text-[10px] font-bold">
                        ASSESS-02
                      </span>
                      <span className="text-white font-bold">Consecutive Failed Assessments</span>
                    </div>
                    {showGrades ? (
                      <button
                        type="button"
                        onClick={() => setRuleAssess02Active(!ruleAssess02Active)}
                        className={`w-10 h-6 rounded-full transition relative ${
                          ruleAssess02Active ? 'bg-cyan-500' : 'bg-slate-800'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                            ruleAssess02Active ? 'right-1' : 'left-1'
                          }`}
                        />
                      </button>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
                        LOCKED BY ADMIN
                      </span>
                    )}
                  </div>

                  {showGrades ? (
                    <div className="space-y-3">
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400">Failure Threshold:</span>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => {
                                hasEditedRef.current = true;
                                setFailThreshold(n);
                              }}
                              className={`px-2.5 py-1 rounded text-xs transition ${
                                failThreshold === n
                                  ? 'bg-amber-400 text-slate-950 font-bold'
                                  : 'bg-slate-950 border border-slate-800 text-slate-400'
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-[11px] font-sans">
                        Notifies sponsor after {failThreshold} consecutive failing rubric or quiz scores.
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-amber-300 text-[11px] font-sans flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>
                        Assessment triggers and grades are hidden by System Administrator Guardian Privacy Policy.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Automated Early-Warning Dispatch Log */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                    <BellRing className="w-4 h-4 text-amber-500" />
                    <span>{t('alerts.historyTitle')}</span>
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {dispatches.length} {language === 'fr' ? 'événement(s)' : 'dispatch(es)'}
                  </span>
                </div>

                {dispatches.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-sans">
                    {t('alerts.empty')}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {dispatches.slice(0, 8).map((d) => (
                      <div key={d.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={`font-bold ${
                                d.severity === 'high' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-300'
                              }`}
                            >
                              {d.ruleCode}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-bold text-slate-900 dark:text-white">{d.studentName}</span>
                            <span className="text-slate-400">·</span>
                            <span className="uppercase text-[10px] text-cyan-700 dark:text-cyan-400">{d.channel}</span>
                          </div>
                          <p className="font-sans text-xs text-slate-600 dark:text-slate-300">
                            {language === 'fr' ? d.summaryFr : d.summaryEn}
                          </p>
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          {new Date(d.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {activeSubView === 'overview' && (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 font-mono text-xs">
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  {language === 'fr'
                    ? 'Dossier Académique des Apprenants Liés'
                    : 'Linked Learners Academic Dossier'}
                </h2>
                <span className="text-slate-400">
                  {language === 'fr' ? 'Frais :' : 'Fees Section:'}{' '}
                  {showFees
                    ? language === 'fr'
                      ? 'Visible'
                      : 'Visible'
                    : language === 'fr'
                    ? 'Masqué par Admin'
                    : 'Hidden by Admin'}{' '}
                  • {language === 'fr' ? 'Consentement Adulte :' : 'Adult Consent:'}{' '}
                  {settings.enforceAdultStudentConsent
                    ? language === 'fr'
                      ? 'Requis'
                      : 'Required'
                    : language === 'fr'
                    ? 'Non Requis'
                    : 'Not Required'}
                </span>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[1, 2].map((r) => (
                  <div
                    key={r}
                    className="h-44 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : students.length === 0 ? (
              <EmptyLinkedLearnersCard language={language} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs">
                {students.map((lr) => {
                  const latestGrade = lr.grades[0];
                  const consentLocked =
                    settings.enforceAdultStudentConsent && lr.consentStatus === 'revoked';
                  const consentLabel =
                    lr.consentStatus === 'granted'
                      ? t('consent.grantedBadge')
                      : lr.consentStatus === 'revoked'
                      ? t('consent.revokedBadge')
                      : t('consent.pendingBadge');
                  const consentTone =
                    lr.consentStatus === 'granted'
                      ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                      : lr.consentStatus === 'revoked'
                      ? 'bg-rose-950 text-rose-400 border-rose-500/30'
                      : 'bg-amber-950 text-amber-300 border-amber-500/30';

                  return (
                    <div
                      key={lr.id}
                      className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <h3 className="text-white font-bold text-base">{lr.name}</h3>
                          <div className="text-slate-400 text-xs uppercase">{lr.track}</div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={`px-2 py-0.5 rounded border font-bold text-[10px] uppercase ${consentTone}`}
                          >
                            {consentLabel}
                          </span>
                        </div>
                      </div>

                      {consentLocked ? (
                        <div className="p-3 rounded-xl bg-slate-900 border border-rose-500/30 text-rose-300 text-[11px] font-sans flex items-center gap-2">
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>{t('consent.lockedNotice')}</span>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-900 text-[11px] tabular-nums">
                            <div>
                              <span className="text-slate-500 block">Attendance</span>
                              <span
                                className={`font-bold ${
                                  showAttendance ? 'text-emerald-400' : 'text-slate-500'
                                }`}
                              >
                                {showAttendance
                                  ? lr.attendanceRate !== null
                                    ? `${lr.attendanceRate}%`
                                    : 'No Logs'
                                  : 'Restricted'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Latest Grade</span>
                              <span
                                className={`font-bold ${
                                  showGrades ? 'text-cyan-400' : 'text-slate-500'
                                }`}
                              >
                                {showGrades
                                  ? latestGrade
                                    ? `${latestGrade.score}%`
                                    : 'Pending'
                                  : 'Restricted'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Labs Cleared</span>
                              <span
                                className={`font-bold ${
                                  showGrades ? 'text-white' : 'text-slate-500'
                                }`}
                              >
                                {showGrades ? `${lr.completedLabs} / ${lr.totalLabs}` : 'Restricted'}
                              </span>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-900 flex justify-between items-center gap-3 tabular-nums">
                            <span className="text-slate-400 text-[11px]">
                              Readiness:{' '}
                              <span className="text-white font-bold">
                                {showCertificates ? `${lr.certReadiness}%` : 'Hidden by Policy'}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDownloadTranscript(lr)}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] border border-slate-800 flex items-center gap-1.5 shrink-0"
                            >
                              <Download className="w-3 h-3 text-emerald-400" />
                              <span>Transcript JSON</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Printable Progress & Attendance Digest (Light-Paper Print Format) */}
        {students.length > 0 && (
          <div className="hidden print:block bg-white text-slate-900 p-8 border border-slate-300 rounded-xl space-y-6 font-sans">
            <div className="border-b border-slate-300 pb-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-slate-500">
                  NetMentor.AI · Sponsor &amp; Guardian Compliance Digest
                </div>
                <h2 className="text-2xl font-black text-slate-950 mt-1">
                  {guardianDisplayName}
                </h2>
              </div>
              <div className="text-right font-mono text-xs text-slate-600">
                Generated {new Date().toISOString().slice(0, 10)}
              </div>
            </div>

            {students.map((lr) => {
              const consentLocked =
                settings.enforceAdultStudentConsent && lr.consentStatus === 'revoked';
              return (
                <div key={lr.id} className="border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-base">
                      {lr.name} ({lr.track.toUpperCase()})
                    </div>
                    <div className="text-xs font-mono uppercase font-bold">
                      Consent: {lr.consentStatus}
                    </div>
                  </div>
                  {consentLocked ? (
                    <p className="text-xs text-rose-700">{t('consent.lockedNotice')}</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-4 text-xs font-mono pt-2 border-t border-slate-200 tabular-nums">
                      <div>
                        Attendance:{' '}
                        {showAttendance
                          ? lr.attendanceRate !== null
                            ? `${lr.attendanceRate}%`
                            : 'N/A'
                          : 'Restricted'}
                      </div>
                      <div>
                        Published Grades: {showGrades ? lr.grades.length : 'Restricted'}
                      </div>
                      <div>
                        Authentic Certs:{' '}
                        {showCertificates
                          ? lr.certificates.filter((c) => c.status === 'AUTHENTIC').length
                          : 'Restricted'}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const EmptyLinkedLearnersCard: React.FC<{ language: 'en' | 'fr' }> = ({ language }) => (
  <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2 font-mono text-xs">
    <div className="text-white font-bold text-sm">
      {language === 'fr'
        ? 'Aucun Apprenant Lié à Votre Compte Tuteur'
        : 'No Learners Currently Linked to Your Guardian Account'}
    </div>
    <p className="text-slate-400 font-sans max-w-lg mx-auto">
      {language === 'fr'
        ? 'Contactez l’administrateur de votre établissement pour créer un lien tuteur-apprenant et activer le consentement.'
        : 'Contact your Institution Administrator to provision a guardian-student link and consent record for your account.'}
    </p>
  </div>
);
