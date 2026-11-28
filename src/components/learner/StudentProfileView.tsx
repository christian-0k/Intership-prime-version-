import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Printer,
  Building2,
  UserCheck,
  Globe,
  Check,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { ROLE_DEFAULT_VIEW } from '../../routes/routeConfig';
import { auth, getAuthHeaders } from '../../lib/firebase';
import { DiplomaModal, DiplomaCertificateData } from '../common/DiplomaModal';
import {
  AttendanceRecord,
  CertificateRecordItem,
  firestoreService,
  GradeRecordItem,
  GuardianLinkRecord,
  HardwareSimRunRecord,
  LabSubmissionRecord,
  OrgInviteRecord,
  QuizAttemptRecord,
} from '../../services/firestoreService';
import { computeSkillsMatrix } from '../../services/skillsAggregator';
import type { PublicPortfolioRecord } from '../../../shared/phase5';

const ROLE_DISPLAY_TITLE: Record<string, string> = {
  student: 'Enrolled Apprentice',
  instructor: 'SME Instructor',
  lab_tech: 'Lab Technician',
  org_manager: 'Organization Manager',
  manager: 'Institution Manager',
  guardian: 'Authorized Sponsor / Guardian',
  admin: 'Registrar Admin',
  system_admin: 'Root System Admin',
};

export const StudentProfileView: React.FC = () => {
  const navigate = useNavigate();
  const { navigateTo, user, updateLocalProfile } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { isOnline, enqueueProfileUpdate } = useOffline();

  const [twoFactorEnabled, setTwoFactorEnabled] = useState<boolean>(
    user?.twoFactorPreference ?? true
  );
  const [smsNotifications, setSmsNotifications] = useState<boolean>(
    user?.smsAlertsEnabled ?? true
  );
  const [displayNameDraft, setDisplayNameDraft] = useState(user?.name || '');
  const [trackDraft, setTrackDraft] = useState<'networking' | 'maintenance' | 'dual' | 'none'>(
    user?.track || 'dual'
  );
  const [langDraft, setLangDraft] = useState<'en' | 'fr'>(user?.preferredLanguage || language);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [certificates, setCertificates] = useState<CertificateRecordItem[]>([]);
  const [grades, setGrades] = useState<GradeRecordItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptRecord[]>([]);
  const [hardwareRuns, setHardwareRuns] = useState<HardwareSimRunRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [recordsError, setRecordsError] = useState<string | null>(null);

  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [checkingCerts, setCheckingCerts] = useState(false);
  const [certClaimNotice, setCertClaimNotice] = useState<string | null>(null);
  const [selectedDiplomaCert, setSelectedDiplomaCert] = useState<DiplomaCertificateData | null>(null);
  const [pendingInvites, setPendingInvites] = useState<OrgInviteRecord[]>([]);
  const [guardianLinks, setGuardianLinks] = useState<GuardianLinkRecord[]>([]);
  const [claimingInviteId, setClaimingInviteId] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [updatingLinkId, setUpdatingLinkId] = useState<string | null>(null);
  const [consentNotice, setConsentNotice] = useState<string | null>(null);

  // Phase 5: Public Competency Portfolio controls
  const [labSubmissions, setLabSubmissions] = useState<LabSubmissionRecord[]>([]);
  const [portfolioEnabled, setPortfolioEnabled] = useState(false);
  const [headlineEn, setHeadlineEn] = useState('');
  const [headlineFr, setHeadlineFr] = useState('');
  const [savingPortfolio, setSavingPortfolio] = useState(false);
  const [portfolioNotice, setPortfolioNotice] = useState<string | null>(null);
  const [copiedPortfolioUrl, setCopiedPortfolioUrl] = useState(false);

  const returnView = user?.role ? ROLE_DEFAULT_VIEW[user.role] : 'landing';

  // Keep local form synchronized if AuthContext updates user profile
  useEffect(() => {
    if (!user) return;
    setDisplayNameDraft(user.name || '');
    setTrackDraft(user.track || 'dual');
    setLangDraft(user.preferredLanguage || language);
    if (typeof user.twoFactorPreference === 'boolean') {
      setTwoFactorEnabled(user.twoFactorPreference);
    }
    if (typeof user.smsAlertsEnabled === 'boolean') {
      setSmsNotifications(user.smsAlertsEnabled);
    }
  }, [user, language]);

  const loadAcademicRecords = useCallback(async () => {
    if (!user) return;
    setRecordsLoading(true);
    setRecordsError(null);
    const isLiveAuth = Boolean(auth.currentUser) && !user.isDemoPersona;

    try {
      if (isLiveAuth) {
        const [certs, gradeList, attList, quizzes, hwRuns, labSubs, inviteList, gLinks, existingPortfolio] = await Promise.all([
          firestoreService.listUserCertificates(user.id),
          firestoreService.listUserGrades(user.id),
          firestoreService.fetchUserCohortAttendance(user.id),
          firestoreService.listQuizAttempts(user.id),
          firestoreService.listUserHardwareSimRuns(user.id),
          firestoreService.getUserLabSubmissions(user.id).catch(() => [] as LabSubmissionRecord[]),
          user.email
            ? firestoreService.listPendingInvitesForEmail(user.email).catch(() => [] as OrgInviteRecord[])
            : Promise.resolve([] as OrgInviteRecord[]),
          firestoreService.listStudentGuardianLinks(user.id).catch(() => [] as GuardianLinkRecord[]),
          firestoreService.getPublicPortfolio(user.id).catch(() => ({ portfolio: null, certificates: [] })),
        ]);
        setCertificates(certs);
        setGrades(gradeList);
        setAttendance(attList);
        setQuizAttempts(quizzes);
        setHardwareRuns(hwRuns);
        setLabSubmissions(labSubs);
        setPendingInvites(inviteList);
        setGuardianLinks(gLinks);
        if (existingPortfolio.portfolio) {
          setPortfolioEnabled(Boolean(existingPortfolio.portfolio.enabled));
          setHeadlineEn(existingPortfolio.portfolio.headlineEn || '');
          setHeadlineFr(existingPortfolio.portfolio.headlineFr || '');
        }
      } else {
        setCertificates([]);
        setGrades([]);
        setAttendance([]);
        setPendingInvites([]);
        setGuardianLinks([]);
        try {
          const raw = localStorage.getItem(`netmentor_demo_quiz_attempts_${user.id}`);
          setQuizAttempts(raw ? (JSON.parse(raw) as QuizAttemptRecord[]) : []);
        } catch {
          setQuizAttempts([]);
        }
        setHardwareRuns([]);
      }
    } catch (err) {
      setRecordsError(
        err instanceof Error ? err.message : 'Unable to query profile records from Firestore'
      );
    } finally {
      setRecordsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAcademicRecords();
  }, [loadAcademicRecords]);

  useEffect(() => {
    if (!user || user.isDemoPersona || !auth.currentUser || !isOnline) return;
    const unsubCerts = firestoreService.subscribeUserCertificates(user.id, (list) => {
      setCertificates(list);
    });
    const unsubGrades = firestoreService.subscribeUserGrades(user.id, (list) => {
      setGrades(list);
    });
    return () => {
      unsubCerts();
      unsubGrades();
    };
  }, [isOnline, user]);

  const handleEvaluateCertificates = async () => {
    if (!user || user.isDemoPersona || !auth.currentUser || !isOnline) return;
    setCheckingCerts(true);
    setCertClaimNotice(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/certificates/evaluate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ studentId: user.id }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        issued?: Array<{ certHash: string; title: string }>;
        error?: string;
      };
      if (!resp.ok) {
        setCertClaimNotice(body.error || 'Certificate evaluation failed.');
        return;
      }
      if (body.issued && body.issued.length > 0) {
        setCertClaimNotice(`${t('cert.earnedBannerTitle')} (${body.issued.map((c) => c.title).join(', ')})`);
        await loadAcademicRecords();
      } else {
        setCertClaimNotice(t('cert.noneEligibleYet'));
      }
    } catch (err) {
      setCertClaimNotice(err instanceof Error ? err.message : 'Unable to check certificate eligibility.');
    } finally {
      setCheckingCerts(false);
    }
  };

  const handleClaimOrgInvite = async (invite: OrgInviteRecord) => {
    if (!auth.currentUser || !isOnline) return;
    setClaimingInviteId(invite.id);
    setInviteNotice(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/org/claim-invite', {
        method: 'POST',
        headers,
        body: JSON.stringify({ inviteId: invite.id }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        orgName?: string;
        enrolledTrack?: 'networking' | 'maintenance' | 'dual' | null;
        error?: string;
      };
      if (!resp.ok) {
        setInviteNotice(body.error || 'Unable to claim organization seat.');
        return;
      }
      setPendingInvites((prev) => prev.filter((item) => item.id !== invite.id));
      await updateLocalProfile({
        orgName: body.orgName || invite.orgName,
        ...(body.enrolledTrack ? { track: body.enrolledTrack } : {}),
      });
      setInviteNotice(`Seat activated for ${body.orgName || invite.orgName}.`);
    } catch (err) {
      setInviteNotice(err instanceof Error ? err.message : 'Unable to claim seat invitation.');
    } finally {
      setClaimingInviteId(null);
    }
  };

  const handleUpdateConsent = async (
    link: GuardianLinkRecord,
    consentStatus: 'granted' | 'revoked'
  ) => {
    if (!auth.currentUser || !isOnline) return;
    setUpdatingLinkId(link.id);
    setConsentNotice(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/guardian/consent', {
        method: 'POST',
        headers,
        body: JSON.stringify({ linkId: link.id, consentStatus }),
      });
      const body = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) {
        setConsentNotice(body.error || 'Failed to update guardian consent.');
        return;
      }
      setGuardianLinks((prev) =>
        prev.map((row) =>
          row.id === link.id
            ? { ...row, consentStatus, updatedAt: new Date().toISOString() }
            : row
        )
      );
      setConsentNotice(
        consentStatus === 'granted'
          ? `Granted sponsor access for ${link.guardianId}.`
          : `Revoked sponsor access for ${link.guardianId}.`
      );
    } catch (err) {
      setConsentNotice(err instanceof Error ? err.message : 'Failed to update guardian consent.');
    } finally {
      setUpdatingLinkId(null);
    }
  };

  const publicPortfolioUrl = useMemo(() => {
    if (!user?.id) return '';
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://netmentor.ai';
    return `${origin}/portfolio/${user.id}`;
  }, [user?.id]);

  const handleSavePublicPortfolio = async (nextEnabledOverride?: boolean) => {
    if (!user?.id) return;
    setSavingPortfolio(true);
    setPortfolioNotice(null);
    const enabledValue =
      typeof nextEnabledOverride === 'boolean' ? nextEnabledOverride : portfolioEnabled;

    try {
      const matrix = computeSkillsMatrix({
        certReadinessBaseline: user.certReadiness ?? 0,
        quizAttempts,
        hardwareRuns,
        labSubmissions,
        grades,
      });

      const clearedLabs = Array.from(
        new Set([
          ...labSubmissions.filter((s) => s.score >= 70).map((s) => s.labTitle),
          ...hardwareRuns.filter((r) => r.passed).map((r) => r.scenarioId),
        ])
      ).slice(0, 20);

      const payload: PublicPortfolioRecord = {
        uid: user.id,
        enabled: enabledValue,
        displayName: displayNameDraft.trim() || user.name || 'Certified Candidate',
        headlineEn:
          headlineEn.trim() ||
          `NetMentor.AI ${trackDraft.toUpperCase()} Technical Apprentice`,
        headlineFr:
          headlineFr.trim() ||
          `Apprenti Technique NetMentor.AI (${trackDraft.toUpperCase()})`,
        track: trackDraft,
        certReadiness: matrix.overallReadiness,
        completedLabs: passedHandsOnCount,
        domainScores: matrix.skills.map((s) => ({
          domain: s.name,
          masteryPercent: s.level,
          evidenceCount: s.evidenceCount,
        })),
        verifiedCertIds: certificates
          .filter((c) => c.status === 'AUTHENTIC')
          .map((c) => c.id),
        clearedLabTitles: clearedLabs,
        updatedAt: new Date().toISOString(),
      };

      await firestoreService.savePublicPortfolio(payload);
      setPortfolioEnabled(enabledValue);
      setPortfolioNotice(
        enabledValue
          ? language === 'fr'
            ? 'Portfolio public synchronisé et publié (sans PII).'
            : 'Public competency portfolio published & synced (Zero PII).'
          : language === 'fr'
          ? 'Portfolio passé en mode privé.'
          : 'Portfolio visibility set to private.'
      );
    } catch (err) {
      setPortfolioNotice(
        err instanceof Error ? err.message : 'Unable to save public portfolio settings.'
      );
    } finally {
      setSavingPortfolio(false);
    }
  };

  const handleCopyPortfolioUrl = async () => {
    if (!publicPortfolioUrl) return;
    try {
      await navigator.clipboard.writeText(publicPortfolioUrl);
      setCopiedPortfolioUrl(true);
      setTimeout(() => setCopiedPortfolioUrl(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  useVisitedPageCache({
    routeKey: 'learner-profile',
    path: '/profile',
    title: 'Profile, Credentials & Settings',
    data: { name: displayNameDraft, track: trackDraft, language: langDraft },
  });

  const persistPreferences = async (overrides?: {
    twoFactorPreference?: boolean;
    smsAlertsEnabled?: boolean;
  }) => {
    if (!user) return;
    setSavingPrefs(true);
    setProfileNotice(null);
    setProfileError(null);

    const nextTwoFactor = overrides?.twoFactorPreference ?? twoFactorEnabled;
    const nextSms = overrides?.smsAlertsEnabled ?? smsNotifications;
    const trimmedName = displayNameDraft.trim() || user.name;

    try {
      setLanguage(langDraft);
      await updateLocalProfile({
        name: trimmedName,
        track: trackDraft,
        preferredLanguage: langDraft,
        smsAlertsEnabled: nextSms,
        twoFactorPreference: nextTwoFactor,
      });

      await enqueueProfileUpdate({
        displayName: trimmedName,
        enrolledTrack: trackDraft,
        preferredLanguage: langDraft,
      });

      if (auth.currentUser && !user.isDemoPersona && isOnline) {
        await firestoreService.updateUserPreferences(user.id, {
          displayName: trimmedName,
          enrolledTrack: trackDraft,
          preferredLanguage: langDraft,
          smsAlertsEnabled: nextSms,
          twoFactorPreference: nextTwoFactor,
        });
        setProfileNotice('Preferences saved and synchronized to your Firestore profile.');
      } else {
        setProfileNotice(
          !isOnline
            ? 'Preferences saved locally and queued for automatic Firestore sync.'
            : 'Preferences updated for current session.'
        );
      }
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Failed to persist profile preferences'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSaveProfilePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistPreferences();
  };

  const handleToggle2FA = async () => {
    const next = !twoFactorEnabled;
    setTwoFactorEnabled(next);
    await persistPreferences({ twoFactorPreference: next });
  };

  const handleToggleSms = async () => {
    const next = !smsNotifications;
    setSmsNotifications(next);
    await persistPreferences({ smsAlertsEnabled: next });
  };

  const attendanceStanding = useMemo(() => {
    if (attendance.length === 0) return null;
    const attended = attendance.filter(
      (a) => a.status === 'present' || a.status === 'late' || a.status === 'excused'
    ).length;
    return {
      pct: Math.round((attended / attendance.length) * 100),
      attended,
      total: attendance.length,
    };
  }, [attendance]);

  const gradeSummary = useMemo(() => {
    if (grades.length > 0) {
      const avg = Math.round(grades.reduce((sum, g) => sum + g.score, 0) / grades.length);
      return { value: `${avg}%`, label: `${grades.length} Official Grades` };
    }
    if (quizAttempts.length > 0) {
      const avg = Math.round(
        quizAttempts.reduce((sum, q) => sum + q.percentage, 0) / quizAttempts.length
      );
      return { value: `${avg}%`, label: `${quizAttempts.length} Quiz Drills` };
    }
    return null;
  }, [grades, quizAttempts]);

  const passedHandsOnCount = useMemo(() => {
    const hwPassed = hardwareRuns.filter((r) => r.passed).length;
    return (user?.completedLabs ?? 0) + hwPassed;
  }, [hardwareRuns, user?.completedLabs]);

  const handleCopyHash = (cert: CertificateRecordItem) => {
    navigator.clipboard.writeText(cert.hash);
    setCopiedHashId(cert.id);
    window.setTimeout(() => setCopiedHashId(null), 2000);
  };

  const handleDownloadTranscript = (cert?: CertificateRecordItem) => {
    if (!user) return;
    const payload = {
      schema: 'netmentor-academic-transcript-v2',
      exportedAt: new Date().toISOString(),
      accountId: user.id,
      displayName: user.name,
      email: user.email,
      role: user.role,
      enrolledTrack: user.track,
      organization: user.orgName || null,
      selectedCertificate: cert || null,
      certificates,
      publishedGrades: grades,
      quizAttemptsCount: quizAttempts.length,
      hardwareRunsPassed: hardwareRuns.filter((r) => r.passed).length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `netmentor-transcript-${user.id.toLowerCase()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setDownloadNotice(
      cert
        ? `Transcript exported with credential seal ${cert.hash.slice(0, 14)}...`
        : 'Account academic transcript JSON exported.'
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-6">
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
            <button
              onClick={() => navigateTo('progress')}
              className="hover:text-cyan-600 dark:hover:text-cyan-400 transition hover:underline"
            >
              Progress &amp; Skills
            </button>
            {user?.role !== 'guardian' && (
              <>
                <span>·</span>
                <button
                  onClick={() => navigateTo('quiz')}
                  className="hover:text-cyan-600 dark:hover:text-cyan-400 transition hover:underline"
                >
                  Quiz Engine
                </button>
              </>
            )}
          </div>
        </div>

        {/* Profile Dossier Header */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-500 to-cyan-500 flex items-center justify-center text-slate-950 font-black text-2xl font-mono shadow-md shrink-0">
              {user?.name ? user.name.slice(0, 2).toUpperCase() : 'NM'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {user?.name || 'Authorized User'}
                </h1>
                <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                  · {ROLE_DISPLAY_TITLE[user?.role || 'student'] || 'Active Member'}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 text-xs font-mono mt-1">
                {user?.email || 'No email on file'}
                {user?.orgName ? ` · Org: ${user.orgName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto pt-4 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
            <span className="text-slate-500">Account ID</span>
            <span className="text-cyan-700 dark:text-cyan-400 font-bold truncate max-w-[180px]">
              {user?.id || '—'}
            </span>
            <span className="text-[10px] text-slate-500 mt-1">
              Joined {user?.joinedDate || '—'}
            </span>
          </div>
        </div>

        {/* Pending Organization Seat Invitation Banner */}
        {(pendingInvites.length > 0 || inviteNotice) && (
          <div className="bg-purple-50 dark:bg-purple-950/30 border border-purple-300 dark:border-purple-500/40 rounded-3xl p-5 space-y-3 font-mono text-xs">
            <div className="flex items-center gap-2 text-purple-900 dark:text-purple-300 font-bold text-sm">
              <Building2 className="w-4 h-4 shrink-0" />
              <span>{t('orgInvites.claimBannerTitle')}</span>
            </div>
            {inviteNotice && (
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-400/30 text-emerald-700 dark:text-emerald-300">
                {inviteNotice}
              </div>
            )}
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-purple-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-slate-900 dark:text-white font-bold text-sm">{inv.orgName}</div>
                  <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                    Track: {inv.enrolledTrack || 'dual'} · Role: {inv.roleLabel || 'Apprentice'} · Expires{' '}
                    {inv.expiresAt.slice(0, 10)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={claimingInviteId === inv.id || !isOnline}
                  onClick={() => void handleClaimOrgInvite(inv)}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold whitespace-nowrap shrink-0"
                >
                  {claimingInviteId === inv.id ? t('orgInvites.claiming') : t('orgInvites.claimBtn')}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Live Standing Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs tabular-nums">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 block uppercase text-[10px]">
              Cohort Attendance Standing
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {attendanceStanding ? `${attendanceStanding.pct}%` : '—'}
              </span>
              <span className="text-[10px] text-slate-500">
                {attendanceStanding
                  ? `${attendanceStanding.attended}/${attendanceStanding.total} Sessions`
                  : 'No cohort sessions logged'}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 block uppercase text-[10px]">
              Assessment &amp; Grade Average
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-cyan-600 dark:text-cyan-400">
                {gradeSummary ? gradeSummary.value : '—'}
              </span>
              <span className="text-[10px] text-slate-500">
                {gradeSummary ? gradeSummary.label : 'No graded items yet'}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 block uppercase text-[10px]">
              Hands-On Labs &amp; 3D Runs
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">
                {passedHandsOnCount}
              </span>
              <span className="text-[10px] text-slate-500">
                Cleared ({hardwareRuns.filter((r) => r.passed).length} 3D Sims)
              </span>
            </div>
          </div>
        </div>

        {/* Earned Certificates Dossier */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <Award className="w-6 h-6 text-emerald-500 shrink-0" />
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Earned Digital Credentials &amp; Transcripts
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-xs font-mono">
                  Verified SHA-256 credentials issued to your account ID.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 font-mono text-xs">
              {isOnline && auth.currentUser && !user?.isDemoPersona && (
                <button
                  type="button"
                  disabled={checkingCerts}
                  onClick={() => void handleEvaluateCertificates()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition disabled:opacity-50"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>{checkingCerts ? t('cert.checkingClaim') : t('cert.checkClaim')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadAcademicRecords()}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Refresh certificates"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recordsLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTranscript()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <Download className="w-3.5 h-3.5 text-emerald-500" />
                <span>{language === 'fr' ? 'Exporter Relevé' : 'Export Transcript'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('verify_cert')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-cyan-700 dark:text-cyan-400 hover:opacity-80 transition"
              >
                <span>{t('nav.verify')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {certClaimNotice && (
            <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 font-mono text-xs flex items-center justify-between gap-2">
              <span>{certClaimNotice}</span>
              <button
                type="button"
                onClick={() => setCertClaimNotice(null)}
                className="underline text-[11px] shrink-0"
              >
                {language === 'fr' ? 'Fermer' : 'Dismiss'}
              </button>
            </div>
          )}

          {recordsError && (
            <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-mono text-xs flex items-center justify-between">
              <span>{recordsError}</span>
              <button
                type="button"
                onClick={() => void loadAcademicRecords()}
                className="underline font-bold"
              >
                Retry
              </button>
            </div>
          )}

          {recordsLoading ? (
            <div className="h-20 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
          ) : certificates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 p-6 text-center space-y-2">
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {language === 'fr' ? 'Aucun certificat officiel délivré' : 'No Official Certificates Issued Yet'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {language === 'fr'
                  ? 'Validez vos quiz, défis matériels 3D et labos évalués pour obtenir votre certificat cryptographique.'
                  : 'Complete your track quizzes, 3D hardware maintenance challenges, and instructor-reviewed labs to qualify for Registrar certificate issuance.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {certificates.map((cert) => {
                const enriched = cert as CertificateRecordItem & {
                  merkleRoot?: string;
                  skillsVerified?: string[];
                };
                const isAuthentic = cert.status === 'AUTHENTIC';
                return (
                  <div
                    key={cert.id}
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 font-mono text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-900 dark:text-white font-bold text-sm">
                          {cert.trackTitle}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            isAuthentic
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          · {cert.status} {cert.passScore ? `(${cert.passScore})` : ''}
                        </span>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 text-xs font-sans">
                        {language === 'fr' ? 'Délivré le' : 'Issued'} {cert.issuedDate} ·{' '}
                        {cert.certAuthority || 'NetMentor Academic Board'}
                      </p>
                      <div className="flex items-center gap-2 text-slate-500 text-[11px] pt-1">
                        <span>Hash: {cert.hash.slice(0, 24)}...</span>
                        <button
                          type="button"
                          onClick={() => handleCopyHash(cert)}
                          className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          <span>
                            {copiedHashId === cert.id
                              ? language === 'fr'
                                ? 'Copié'
                                : 'Copied'
                              : language === 'fr'
                              ? 'Copier Hash'
                              : 'Copy Full Hash'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!isAuthentic}
                        onClick={() =>
                          setSelectedDiplomaCert({
                            studentName: cert.studentName || user?.name || 'Candidate',
                            studentId: cert.studentId || user?.id || 'STU-NET',
                            trackTitle: cert.trackTitle,
                            certAuthority: cert.certAuthority || 'NetMentor Academic Board',
                            issuedDate: cert.issuedDate,
                            passScore: cert.passScore || 'Verified',
                            hash: cert.hash,
                            merkleRoot: enriched.merkleRoot || '0x0000',
                            skillsVerified: enriched.skillsVerified || [],
                            status: cert.status,
                            revocationReason: cert.revocationReason,
                          })
                        }
                        title={!isAuthentic ? t('diploma.revokedWarnTitle') : t('diploma.openBtn')}
                        className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{t('diploma.openBtn')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/verify/${encodeURIComponent(cert.hash)}`)}
                        className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{t('cert.verifyNow')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadTranscript(cert)}
                        className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:opacity-90 text-white font-bold flex items-center gap-2 transition shrink-0 whitespace-nowrap"
                      >
                        <Download className="w-4 h-4 text-emerald-400" />
                        <span>{language === 'fr' ? 'Télécharger Relevé' : 'Download Transcript'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {downloadNotice && (
            <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {downloadNotice}
              </span>
              <button
                type="button"
                onClick={() => setDownloadNotice(null)}
                className="underline text-[11px]"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>

        {/* Phase 5: Opt-In Public Competency Portfolio (Zero PII) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-5 font-mono text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
                <span>{t('portfolio.settingsTitle')}</span>
              </h2>
              <p className="text-slate-500 dark:text-slate-400 font-sans text-xs">
                {t('portfolio.privacyNote')}
              </p>
            </div>

            <button
              type="button"
              disabled={savingPortfolio}
              onClick={() => void handleSavePublicPortfolio(!portfolioEnabled)}
              className={`px-4 py-2 rounded-xl font-bold transition whitespace-nowrap shrink-0 border ${
                portfolioEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {portfolioEnabled
                ? language === 'fr'
                  ? 'PUBLIC : ACTIF'
                  : 'PUBLIC: ENABLED'
                : language === 'fr'
                ? 'MODE PRIVÉ'
                : 'PRIVATE (OPT-IN)'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                {language === 'fr' ? 'Titre Public (EN)' : 'Public Headline (EN)'}
              </label>
              <input
                type="text"
                value={headlineEn}
                onChange={(e) => setHeadlineEn(e.target.value)}
                placeholder="CCNA Routing & CompTIA A+ Hardware Specialist"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-sans text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                {language === 'fr' ? 'Titre Public (FR)' : 'Public Headline (FR)'}
              </label>
              <input
                type="text"
                value={headlineFr}
                onChange={(e) => setHeadlineFr(e.target.value)}
                placeholder="Spécialiste Réseaux CCNA & Maintenance Matérielle A+"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-sans text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingPortfolio}
                onClick={() => void handleSavePublicPortfolio()}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold disabled:opacity-50"
              >
                {savingPortfolio
                  ? language === 'fr'
                    ? 'Enregistrement...'
                    : 'Syncing...'
                  : language === 'fr'
                  ? 'Enregistrer & Synchroniser'
                  : 'Save & Sync Portfolio'}
              </button>
              <button
                type="button"
                onClick={handleCopyPortfolioUrl}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-cyan-500"
              >
                {copiedPortfolioUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{t('portfolio.copyUrl')}</span>
              </button>
              {user?.id && (
                <button
                  type="button"
                  onClick={() => navigate(`/portfolio/${encodeURIComponent(user.id)}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-400 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-bold"
                >
                  <span>{t('portfolio.previewBtn')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {portfolioNotice && (
              <span className="text-emerald-600 dark:text-emerald-400 text-[11px]">
                {portfolioNotice}
              </span>
            )}
          </div>
        </div>

        {/* Sponsor & Guardian Consent Governance */}
        {auth.currentUser && !user?.isDemoPersona && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-4 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-emerald-500" />
                  <span>{t('consent.title')}</span>
                </h2>
                <p className="text-slate-500 dark:text-slate-400 font-sans text-xs mt-0.5">
                  {t('consent.subtitle')}
                </p>
              </div>
            </div>

            {consentNotice && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                {consentNotice}
              </div>
            )}

            {guardianLinks.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-500">
                No guardian or workforce sponsor accounts are currently linked to your profile.
              </div>
            ) : (
              <div className="space-y-3">
                {guardianLinks.map((link) => (
                  <div
                    key={link.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-900 dark:text-white font-bold">
                          Sponsor ID: {link.guardianId}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                            link.consentStatus === 'granted'
                              ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                              : link.consentStatus === 'revoked'
                              ? 'bg-rose-950 text-rose-400 border-rose-500/30'
                              : 'bg-amber-950 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {link.consentStatus === 'granted'
                            ? t('consent.grantedBadge')
                            : link.consentStatus === 'revoked'
                            ? t('consent.revokedBadge')
                            : t('consent.pendingBadge')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Relationship: {link.relationship || 'Parent / Sponsor'} · Link {link.id}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={updatingLinkId === link.id || link.consentStatus === 'granted' || !isOnline}
                        onClick={() => void handleUpdateConsent(link, 'granted')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold whitespace-nowrap"
                      >
                        {t('consent.grantBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={updatingLinkId === link.id || link.consentStatus === 'revoked' || !isOnline}
                        onClick={() => void handleUpdateConsent(link, 'revoked')}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold whitespace-nowrap"
                      >
                        {t('consent.revokeBtn')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Security & Editable Account Preferences */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 font-mono text-xs">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-cyan-500" />
            <span>Security &amp; Notification Preferences</span>
          </h2>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="space-y-0.5">
                <div className="text-slate-900 dark:text-white font-bold">
                  Two-Factor Authentication Preference (2FA)
                </div>
                <div className="text-slate-500 text-[11px]">
                  Hardware security key or TOTP verification on sensitive account actions
                </div>
              </div>
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleToggle2FA()}
                className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap shrink-0 ${
                  twoFactorEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {twoFactorEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="space-y-0.5">
                <div className="text-slate-900 dark:text-white font-bold">
                  SMS Incident Alerts &amp; Schedule Reminders
                </div>
                <div className="text-slate-500 text-[11px]">
                  {user?.phoneNumber
                    ? `Dispatch channel: ${user.phoneNumber}`
                    : 'Notify via registered phone or portal inbox'}
                </div>
              </div>
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleToggleSms()}
                className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap shrink-0 ${
                  smsNotifications
                    ? 'bg-cyan-50 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-400 border border-cyan-500/30'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {smsNotifications ? 'Active' : 'Muted'}
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSaveProfilePrefs}
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="text-slate-700 dark:text-slate-300 font-bold">
              Profile Identity, Track &amp; Language
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={displayNameDraft}
                  onChange={(e) => setDisplayNameDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Enrolled Track</label>
                <select
                  value={trackDraft}
                  onChange={(e) =>
                    setTrackDraft(
                      e.target.value as 'networking' | 'maintenance' | 'dual' | 'none'
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="dual">Dual Track (CCNA + CompTIA A+)</option>
                  <option value="networking">Cisco CCNA / Networking</option>
                  <option value="maintenance">Hardware Maintenance &amp; Repair</option>
                  <option value="none">General / Staff Oversight</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Interface Language</label>
                <select
                  value={langDraft}
                  onChange={(e) => setLangDraft(e.target.value as 'en' | 'fr')}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="en">English (EN)</option>
                  <option value="fr">Français (FR)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={savingPrefs}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold disabled:opacity-50"
              >
                {savingPrefs
                  ? 'Saving...'
                  : `Save Preferences (${isOnline ? 'Sync Firestore' : 'Queue Offline'})`}
              </button>
              {profileNotice && (
                <span className="text-emerald-600 dark:text-emerald-400 text-[11px]">
                  {profileNotice}
                </span>
              )}
              {profileError && (
                <span className="text-rose-600 dark:text-rose-400 text-[11px]">
                  {profileError}
                </span>
              )}
            </div>
          </form>
        </div>
      </div>

      <DiplomaModal
        cert={selectedDiplomaCert}
        isOpen={Boolean(selectedDiplomaCert)}
        onClose={() => setSelectedDiplomaCert(null)}
      />
    </div>
  );
};
