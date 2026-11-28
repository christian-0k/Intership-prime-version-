import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Users,
  Plus,
  CheckCircle2,
  Download,
  Search,
  WifiOff,
  TrendingUp,
  Award,
  User,
  BarChart3,
  CreditCard,
  AlertCircle,
  RefreshCw,
  Mail,
  Printer,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { RoleNavTab, RoleSubNav } from '../common/RoleSubNav';
import {
  computeCohortAnalytics,
  formatCohortAnalyticsCsv,
} from '../../../shared/cohortAnalytics';
import {
  CertificateRecordItem,
  CohortRecord,
  firestoreService,
  GradeRecordItem,
  LabSubmissionRecord,
  OrgInviteRecord,
  OrgInvoiceLineItem,
  OrgInvoiceRecord,
  OrgSeatActionRecord,
  OrgTenantRecord,
  QuizAttemptRecord,
  StudentRosterSummary,
} from '../../services/firestoreService';

const ORG_NAV_TABS: RoleNavTab[] = [
  { view: 'org', label: 'Overview', labelFr: 'Vue d’ensemble', icon: Building2 },
  { view: 'org_seats', label: 'Seat Roster', labelFr: 'Licences & Équipe', icon: Users },
  { view: 'org_reports', label: 'Skills & Reports', labelFr: 'Compétences & Rapports', icon: BarChart3 },
  { view: 'org_billing', label: 'Billing & Tenants', labelFr: 'Facturation & Tenants', icon: CreditCard },
];

interface OrgDashboardProps {
  activeSubView?: 'overview' | 'seats' | 'reports' | 'billing';
}

export const OrgDashboard: React.FC<OrgDashboardProps> = ({ activeSubView = 'overview' }) => {
  const { user, navigateTo } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline, enqueueOrgSeatAction } = useOffline();

  const [tenants, setTenants] = useState<OrgTenantRecord[]>([]);
  const [seatActions, setSeatActions] = useState<OrgSeatActionRecord[]>([]);
  const [invites, setInvites] = useState<OrgInviteRecord[]>([]);
  const [invoices, setInvoices] = useState<OrgInvoiceRecord[]>([]);
  const [members, setMembers] = useState<StudentRosterSummary[]>([]);
  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [selectedCohortId, setSelectedCohortId] = useState<string>('all');
  const [grades, setGrades] = useState<GradeRecordItem[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptRecord[]>([]);
  const [submissions, setSubmissions] = useState<LabSubmissionRecord[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecordItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchMember, setSearchMember] = useState('');
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleLabel, setInviteRoleLabel] = useState('IT Support Engineer');
  const [inviteTrack, setInviteTrack] = useState<'dual' | 'networking' | 'maintenance'>('dual');
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [inviteCohortId, setInviteCohortId] = useState('');
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [selectedPrintInvoice, setSelectedPrintInvoice] = useState<OrgInvoiceRecord | null>(null);
  const [exportBanner, setExportBanner] = useState<string | null>(null);
  const hasMutatedRef = useRef(false);

  const loadOrgWorkspace = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [tenantsRes, actionsRes, reportRes, cohortsRes, invitesRes, invoicesRes] =
        await Promise.all([
          firestoreService.listOrgTenants(),
          firestoreService.listOrgSeatActions(),
          firestoreService.listOrgReportData(),
          firestoreService.listCohorts(),
          firestoreService.listOrgInvites().catch(() => [] as OrgInviteRecord[]),
          firestoreService.listOrgInvoices().catch(() => [] as OrgInvoiceRecord[]),
        ]);
      setTenants(tenantsRes);
      setSeatActions(actionsRes);
      setMembers(reportRes.members);
      setGrades(reportRes.grades);
      setQuizAttempts(reportRes.quizAttempts);
      setSubmissions(reportRes.submissions);
      setCertificates(reportRes.certificates);
      setCohorts(cohortsRes);
      setInvites(invitesRes);
      setInvoices(invoicesRes);
      if (tenantsRes.length > 0) {
        setSelectedTenantId((prev) => prev || tenantsRes[0].id);
      }
      if (invoicesRes.length > 0) {
        setSelectedPrintInvoice((prev) => prev || invoicesRes[0]);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load organization workforce telemetry from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadOrgWorkspace();
  }, [loadOrgWorkspace]);

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    tenants: OrgTenantRecord[];
    seatActions: OrgSeatActionRecord[];
    members: StudentRosterSummary[];
    grades: GradeRecordItem[];
    quizAttempts: QuizAttemptRecord[];
  }>({
    routeKey: `staff-org-${activeSubView}`,
    path: `/org${activeSubView === 'overview' ? '' : `/${activeSubView}`}`,
    title: 'Organization Workforce Portal',
    data: { tenants, seatActions, members, grades, quizAttempts },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data && !hasMutatedRef.current) {
      if (Array.isArray(cachedSnapshot.data.tenants)) setTenants(cachedSnapshot.data.tenants);
      if (Array.isArray(cachedSnapshot.data.seatActions)) {
        setSeatActions(cachedSnapshot.data.seatActions);
      }
      if (Array.isArray(cachedSnapshot.data.members)) setMembers(cachedSnapshot.data.members);
      if (Array.isArray(cachedSnapshot.data.grades)) setGrades(cachedSnapshot.data.grades);
      if (Array.isArray(cachedSnapshot.data.quizAttempts)) {
        setQuizAttempts(cachedSnapshot.data.quizAttempts);
      }
      setLoading(false);
    }
  }, [cachedSnapshot, isOnline]);

  const orgDisplayName = user?.orgName || tenants[0]?.name || 'Enterprise Workforce Tenant';

  const revokedIds = useMemo(() => {
    const latestByMember = new Map<string, 'invite' | 'revoke'>();
    // seatActions is sorted newest first
    for (const act of seatActions) {
      if (!latestByMember.has(act.memberId)) {
        latestByMember.set(act.memberId, act.action);
      }
    }
    const revoked = new Set<string>();
    latestByMember.forEach((act, memberId) => {
      if (act === 'revoke') revoked.add(memberId);
    });
    return revoked;
  }, [seatActions]);

  const activeRoster = useMemo(
    () => members.filter((m) => !revokedIds.has(m.id)),
    [members, revokedIds]
  );

  const filteredMembers = useMemo(() => {
    const q = searchMember.trim().toLowerCase();
    return activeRoster.filter(
      (m) =>
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.track.toLowerCase().includes(q)
    );
  }, [activeRoster, searchMember]);

  const kpis = useMemo(() => {
    const totalAllocated = tenants.reduce((acc, t) => acc + (t.seatsAllocated || 0), 0);
    const utilizationPct =
      totalAllocated > 0
        ? Math.min(100, Math.round((activeRoster.length / totalAllocated) * 100))
        : 0;
    const passedQuizzes = quizAttempts.filter((q) => q.passed).length;
    const passRate =
      quizAttempts.length > 0 ? Math.round((passedQuizzes / quizAttempts.length) * 100) : null;
    const avgGrade =
      grades.length > 0
        ? Math.round(grades.reduce((acc, g) => acc + g.score, 0) / grades.length)
        : null;
    const monthlySpend = tenants.reduce(
      (acc, t) => acc + (typeof t.monthlyFeeUsd === 'number' ? t.monthlyFeeUsd : (t.seatsAllocated || 0) * 85),
      0
    );
    return {
      totalAllocated,
      utilizationPct,
      passRate,
      avgGrade,
      monthlySpend,
    };
  }, [activeRoster.length, grades, quizAttempts, tenants]);

  const cohortAnalytics = useMemo(
    () =>
      computeCohortAnalytics({
        cohorts,
        students: activeRoster,
        submissions,
        grades,
        quizAttempts,
        certificates,
        selectedCohortId,
      }),
    [activeRoster, certificates, cohorts, grades, quizAttempts, selectedCohortId, submissions]
  );

  const handleRevoke = async (member: StudentRosterSummary) => {
    hasMutatedRef.current = true;
    try {
      const created = isOnline && user?.id
        ? await firestoreService.createOrgSeatAction({
            orgName: orgDisplayName,
            memberId: member.id,
            memberName: member.name,
            email: member.email || `${member.id}@org.local`,
            action: 'revoke',
            roleLabel: member.role || 'student',
            enrolledTrack: member.track,
            actorUid: user.id,
          })
        : {
            id: `seat-${Date.now()}`,
            orgName: orgDisplayName,
            memberId: member.id,
            memberName: member.name,
            email: member.email || `${member.id}@org.local`,
            action: 'revoke' as const,
            actorUid: user?.id || 'org',
            syncedAt: new Date().toISOString(),
          };
      setSeatActions((prev) => [created, ...prev]);
      await enqueueOrgSeatAction({
        action: 'revoke',
        memberId: member.id,
        email: member.email || member.id,
        roleLabel: member.role || 'student',
      });
      setExportBanner(
        `Recorded seat revocation for ${member.name} (${
          isOnline ? 'synced to Firestore' : 'queued offline'
        }).`
      );
    } catch (err) {
      setExportBanner(err instanceof Error ? err.message : 'Unable to revoke seat.');
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    hasMutatedRef.current = true;
    const trimmedEmail = inviteEmail.trim().toLowerCase();
    const memberId = `seat-${Date.now().toString(36)}`;
    const displayName = inviteName.trim() || trimmedEmail.split('@')[0];
    const targetTenant = tenants.find((item) => item.id === selectedTenantId) || tenants[0];
    const pendingForTenant = invites.filter(
      (i) => i.status === 'pending' && (!targetTenant || !i.tenantId || i.tenantId === targetTenant.id)
    ).length;

    if (
      targetTenant &&
      targetTenant.seatsAllocated > 0 &&
      activeRoster.length + pendingForTenant >= targetTenant.seatsAllocated
    ) {
      setExportBanner(
        `${t('orgInvites.quotaFull')} (${activeRoster.length + pendingForTenant}/${targetTenant.seatsAllocated})`
      );
      return;
    }

    try {
      const created = isOnline && user?.id
        ? await firestoreService.createOrgSeatAction({
            orgName: targetTenant?.name || orgDisplayName,
            memberId,
            memberName: displayName,
            email: trimmedEmail,
            action: 'invite',
            roleLabel: inviteRoleLabel,
            enrolledTrack: inviteTrack,
            actorUid: user.id,
          })
        : {
            id: `act-${Date.now()}`,
            orgName: targetTenant?.name || orgDisplayName,
            memberId,
            memberName: displayName,
            email: trimmedEmail,
            action: 'invite' as const,
            roleLabel: inviteRoleLabel,
            enrolledTrack: inviteTrack,
            actorUid: user?.id || 'org',
            syncedAt: new Date().toISOString(),
          };

      if (isOnline && user?.id) {
        const savedInvite = await firestoreService.saveOrgInvite({
          tenantId: targetTenant?.id,
          orgName: targetTenant?.name || orgDisplayName,
          email: trimmedEmail,
          memberName: displayName,
          roleLabel: inviteRoleLabel,
          enrolledTrack: inviteTrack,
          cohortId: inviteCohortId || undefined,
          invitedByUid: user.id,
          expiresAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        });
        setInvites((prev) => [savedInvite, ...prev]);
      }

      setSeatActions((prev) => [created, ...prev]);
      await enqueueOrgSeatAction({
        action: 'invite',
        memberId,
        email: trimmedEmail,
        roleLabel: inviteRoleLabel,
      });
      setExportBanner(
        `Issued seat invitation for ${trimmedEmail} (${
          isOnline ? 'synced to Firestore' : 'queued offline'
        }).`
      );
      setInviteName('');
      setInviteEmail('');
      setInviteCohortId('');
      setInviteModalOpen(false);
    } catch (err) {
      setExportBanner(err instanceof Error ? err.message : 'Unable to log seat invitation.');
    }
  };

  const handleRevokeInvite = async (invite: OrgInviteRecord) => {
    if (!isOnline) return;
    try {
      const updated = await firestoreService.updateOrgInviteStatus(invite, 'revoked');
      setInvites((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setExportBanner(`Revoked pending seat invite for ${invite.email}.`);
    } catch (err) {
      setExportBanner(err instanceof Error ? err.message : 'Unable to revoke invite.');
    }
  };

  const handleGenerateInvoice = async () => {
    if (!isOnline || !user?.id) return;
    setGeneratingInvoice(true);
    try {
      const targetTenant = tenants.find((item) => item.id === selectedTenantId) || tenants[0];
      const seatsBilled = Math.max(1, targetTenant?.seatsAllocated || activeRoster.length || 1);
      const unitRateUsd =
        targetTenant && typeof targetTenant.monthlyFeeUsd === 'number' && targetTenant.seatsAllocated > 0
          ? Math.round((targetTenant.monthlyFeeUsd / targetTenant.seatsAllocated) * 100) / 100
          : 85;
      const baseTotal = Math.round(seatsBilled * unitRateUsd * 100) / 100;
      const period = new Date().toISOString().slice(0, 7);
      const lineItems: OrgInvoiceLineItem[] = [
        {
          description: `${targetTenant?.planTier || 'Enterprise Standard'} Seat Licenses (${seatsBilled} seats)`,
          qty: seatsBilled,
          unitUsd: unitRateUsd,
          subtotalUsd: baseTotal,
        },
        {
          description: 'Gemini Voice Socratic Coach & 3D Lab Telemetry Access',
          qty: 1,
          unitUsd: 0,
          subtotalUsd: 0,
        },
      ];
      const saved = await firestoreService.saveOrgInvoice({
        invoiceNumber: `NM-${period.replace('-', '')}-${Date.now().toString().slice(-4)}`,
        tenantId: targetTenant?.id,
        orgName: targetTenant?.name || orgDisplayName,
        billingPeriod: period,
        seatsBilled,
        unitRateUsd,
        totalUsd: baseTotal,
        status: 'issued',
        lineItems,
        dueDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
        updatedBy: user.id,
      });
      setInvoices((prev) => [saved, ...prev]);
      setSelectedPrintInvoice(saved);
      setExportBanner(`Generated invoice ${saved.invoiceNumber} ($${saved.totalUsd.toLocaleString()}).`);
    } catch (err) {
      setExportBanner(err instanceof Error ? err.message : 'Failed to generate monthly invoice.');
    } finally {
      setGeneratingInvoice(false);
    }
  };

  const handlePrintInvoice = (invoice: OrgInvoiceRecord) => {
    setSelectedPrintInvoice(invoice);
    window.setTimeout(() => {
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        window.print();
      }
    }, 60);
  };

  const handleExportCsv = () => {
    const header = 'ID,Name,Email,Role,EnrolledTrack,CompletedLabs,TotalLabs,CertReadiness,Status\n';
    const rows = filteredMembers
      .map((m) =>
        [
          m.id,
          m.name,
          m.email,
          m.role || 'student',
          m.track,
          m.completedLabs ?? 0,
          m.totalLabs ?? 28,
          `${m.certReadiness}%`,
          m.status || 'active',
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `org-workforce-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setExportBanner(
      language === 'fr'
        ? `Rapport CSV exporté pour ${filteredMembers.length} licences actives.`
        : `Exported CSV workforce report for ${filteredMembers.length} active seats.`
    );
  };

  const handleExportCohortCsv = () => {
    const csv = formatCohortAnalyticsCsv(cohortAnalytics);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cohort-analytics-${selectedCohortId}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setExportBanner(
      language === 'fr'
        ? `Analytique cohorte CSV exportée (${cohortAnalytics.totalStudents} apprenants).`
        : `Exported cohort analytics CSV (${cohortAnalytics.totalStudents} learners).`
    );
  };

  const handleExportReportJson = () => {
    const blob = new Blob([JSON.stringify(cohortAnalytics, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cohort-analytics-${selectedCohortId}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setExportBanner(
      language === 'fr' ? 'Rapport analytique JSON téléchargé.' : 'Downloaded cohort analytics JSON report.'
    );
  };

  const activeNavView =
    activeSubView === 'seats'
      ? 'org_seats'
      : activeSubView === 'reports'
      ? 'org_reports'
      : activeSubView === 'billing'
      ? 'org_billing'
      : 'org';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-medium bg-purple-950/60 border border-purple-500/40 text-purple-400">
                <Building2 className="w-3.5 h-3.5" />
                <span>
                  {language === 'fr'
                    ? 'PORTAIL ENTREPRISE & ÉQUIPES'
                    : 'ENTERPRISE WORKFORCE PORTAL'}{' '}
                  // {orgDisplayName.toUpperCase()}
                </span>
              </div>
              {isUsingCachedSnapshot && cachedSnapshot && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-amber-950/60 border border-amber-500/40 text-amber-300">
                  <WifiOff className="w-3 h-3" />
                  <span>
                    {language === 'fr' ? 'Instantané en cache' : 'Cached Snapshot'} (
                    {new Date(cachedSnapshot.cachedAt).toLocaleTimeString()})
                  </span>
                </div>
              )}
            </div>
            <h1 className="text-3xl font-black text-white tracking-tight">
              {language === 'fr'
                ? 'Formation Équipe & Gestion des Licences'
                : 'Organization Training & Seat Management'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Suivez la préparation aux certifications des équipes, attribuez des licences et auditez la facturation.'
                : 'Monitor workforce certification readiness, provision or revoke employee seats, and audit tenant billing capacity.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
            <button
              onClick={() => navigateTo('progress')}
              className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{language === 'fr' ? 'Compétences' : 'Team Skills'}</span>
            </button>
            <button
              onClick={() => navigateTo('quiz')}
              className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-950/40 text-amber-300 hover:bg-amber-950 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Award className="w-4 h-4" />
              <span>{language === 'fr' ? 'Évaluations' : 'Assessments'}</span>
            </button>
            <button
              onClick={() => setInviteModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-500 to-cyan-500 text-slate-950 font-bold hover:from-purple-400 hover:to-cyan-400 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'fr' ? 'Attribuer Licence' : 'Assign Seat'}</span>
            </button>
            <button
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>{language === 'fr' ? 'Exporter CSV' : 'Export CSV'}</span>
            </button>
            <button
              onClick={() => navigateTo('profile')}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <User className="w-4 h-4 text-cyan-400" />
              <span>{language === 'fr' ? 'Profil' : 'Profile'}</span>
            </button>
          </div>
        </div>

        <RoleSubNav
          tabs={ORG_NAV_TABS}
          activeView={activeNavView}
          rightSlot={
            <button
              type="button"
              onClick={() => void loadOrgWorkspace()}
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
              onClick={() => void loadOrgWorkspace()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {exportBanner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {exportBanner}
            </span>
            <button onClick={() => setExportBanner(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {/* Executive Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs tabular-nums">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Utilisation Licences' : 'Seat Utilization'}
            </span>
            <div className="text-2xl font-bold text-white">
              {loading
                ? '...'
                : kpis.totalAllocated > 0
                ? `${activeRoster.length} / ${kpis.totalAllocated}`
                : `${activeRoster.length} ${language === 'fr' ? 'Actifs' : 'Active'}`}
            </div>
            <span className="text-[10px] text-emerald-400">
              {kpis.totalAllocated > 0
                ? `${kpis.utilizationPct}% ${
                    language === 'fr' ? 'Capacité Allouée' : 'Capacity Allocated'
                  }`
                : language === 'fr'
                ? 'Effectif actif en direct'
                : 'Live workforce roster count'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Taux Réussite Quiz' : 'Quiz Pass Rate'}
            </span>
            <div className="text-2xl font-bold text-emerald-400">
              {loading
                ? '...'
                : kpis.passRate !== null
                ? `${kpis.passRate}%`
                : language === 'fr'
                ? 'Aucun Quiz'
                : 'No Quizzes Yet'}
            </div>
            <span className="text-[10px] text-slate-400">
              {quizAttempts.length}{' '}
              {language === 'fr' ? 'évaluations enregistrées' : 'recorded quiz assessments'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Moyenne & Certificats' : 'Average Grade & Certs'}
            </span>
            <div className="text-2xl font-bold text-cyan-400">
              {loading ? '...' : kpis.avgGrade !== null ? `${kpis.avgGrade}%` : 'N/A'}
            </div>
            <span className="text-[10px] text-slate-400">
              {certificates.filter((c) => c.status === 'AUTHENTIC').length}{' '}
              {language === 'fr' ? 'certificats authentiques délivrés' : 'authentic credentials issued'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Facturation Mensuelle' : 'Monthly Tenant Billing'}
            </span>
            <div className="text-2xl font-bold text-white">
              {loading ? '...' : `$${kpis.monthlySpend.toLocaleString()}`}
              <span className="text-xs font-normal text-slate-500">
                {' '}
                / {language === 'fr' ? 'mois' : 'mo'}
              </span>
            </div>
            <span className="text-[10px] text-purple-400">
              {tenants.length}{' '}
              {language === 'fr'
                ? `contrat${tenants.length === 1 ? '' : 's'} actif${tenants.length === 1 ? '' : 's'}`
                : `active tenant contract${tenants.length === 1 ? '' : 's'}`}
            </span>
          </div>
        </div>

        {/* Dedicated Sub-View Content */}
        {activeSubView === 'reports' && (
          <div className="space-y-6 font-mono text-xs">
            {/* Cohort Filter & Analytics Exports Bar */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-white font-bold">{t('cohort.analyticsTitle')}</span>
                <select
                  value={selectedCohortId}
                  onChange={(e) => setSelectedCohortId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
                >
                  <option value="all">{t('cohort.filterAll')}</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCohortCsv}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('cohort.exportCsv')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportReportJson}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-cyan-300 font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('cohort.exportJson')}</span>
                </button>
              </div>
            </div>

            {/* 7 Cohort KPI Cards (tabular-nums) */}
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3 tabular-nums">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
                <span className="text-[10px] text-slate-500 uppercase">{t('cohort.activeStudents')}</span>
                <div className="text-xl font-bold text-white">{cohortAnalytics.totalStudents}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
                <span className="text-[10px] text-slate-500 uppercase">{t('cohort.avgReadiness')}</span>
                <div className="text-xl font-bold text-cyan-400">{cohortAnalytics.avgReadiness}%</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
                <span className="text-[10px] text-slate-500 uppercase">{t('cohort.quizPassRate')}</span>
                <div className="text-xl font-bold text-emerald-400">
                  {cohortAnalytics.quizPassRate !== null ? `${cohortAnalytics.quizPassRate}%` : '—'}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
                <span className="text-[10px] text-slate-500 uppercase">{t('cohort.labPassRate')}</span>
                <div className="text-xl font-bold text-emerald-300">
                  {cohortAnalytics.labPassRate !== null ? `${cohortAnalytics.labPassRate}%` : '—'}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
                <span className="text-[10px] text-slate-500 uppercase">{t('cohort.avgGrade')}</span>
                <div className="text-xl font-bold text-white">
                  {cohortAnalytics.avgGrade !== null ? `${cohortAnalytics.avgGrade}%` : '—'}
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
                <span className="text-[10px] text-slate-500 uppercase">{t('cohort.authenticCerts')}</span>
                <div className="text-xl font-bold text-amber-400">{cohortAnalytics.authenticCertsCount}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
                <span className="text-[10px] text-slate-500 uppercase">{t('cohort.atRiskCount')}</span>
                <div className="text-xl font-bold text-rose-400">
                  {cohortAnalytics.atRiskStudents.length}
                </div>
              </div>
            </div>

            {/* Track Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {cohortAnalytics.trackBreakdown.map((bucket) => (
                <div
                  key={bucket.track}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2 tabular-nums"
                >
                  <div className="text-cyan-400 uppercase font-bold text-[11px]">
                    {bucket.track} {language === 'fr' ? 'Préparation Parcours' : 'Track Readiness'}
                  </div>
                  <div className="text-3xl font-black text-white">{bucket.avgReadiness}%</div>
                  <div className="text-slate-400">
                    {bucket.count} {language === 'fr' ? 'apprenants' : 'learners'} · {bucket.certsIssued}{' '}
                    {language === 'fr' ? 'certificats' : 'certs'}
                  </div>
                </div>
              ))}
            </div>

            {/* Per-Cohort Comparison Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="text-white font-bold text-base">
                  {language === 'fr' ? 'Comparatif par Cohorte' : 'Per-Cohort Performance Comparison'}
                </span>
                <span className="text-slate-400 tabular-nums">
                  {cohortAnalytics.perCohortMetrics.length}{' '}
                  {language === 'fr' ? 'cohortes suivies' : 'cohorts tracked'}
                </span>
              </div>
              {cohortAnalytics.perCohortMetrics.length === 0 ? (
                <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center text-slate-400 font-sans">
                  {language === 'fr'
                    ? 'Aucune cohorte définie. Créez des cohortes depuis le portail Instructeur pour segmenter les indicateurs.'
                    : 'No cohorts defined yet. Create cohorts in the Instructor portal to segment readiness metrics.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-800 uppercase text-[10px]">
                        <th className="pb-3">{language === 'fr' ? 'Code' : 'Code'}</th>
                        <th className="pb-3">{language === 'fr' ? 'Cohorte' : 'Cohort'}</th>
                        <th className="pb-3">{language === 'fr' ? 'Parcours' : 'Track'}</th>
                        <th className="pb-3">{language === 'fr' ? 'Effectif' : 'Enrolled'}</th>
                        <th className="pb-3">{t('cohort.avgReadiness')}</th>
                        <th className="pb-3">{t('cohort.quizPassRate')}</th>
                        <th className="pb-3">{t('cohort.labPassRate')}</th>
                        <th className="pb-3">{t('cohort.authenticCerts')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-300 tabular-nums">
                      {cohortAnalytics.perCohortMetrics.map((row) => (
                        <tr key={row.cohortId}>
                          <td className="py-3 text-cyan-400 font-bold">{row.code}</td>
                          <td className="py-3 text-white font-bold">{row.name}</td>
                          <td className="py-3 uppercase">{row.track}</td>
                          <td className="py-3">{row.enrolledCount}</td>
                          <td className="py-3 text-emerald-400">{row.avgReadiness}%</td>
                          <td className="py-3">{row.quizPassRate !== null ? `${row.quizPassRate}%` : '—'}</td>
                          <td className="py-3">{row.labPassRate !== null ? `${row.labPassRate}%` : '—'}</td>
                          <td className="py-3">{row.certsIssued}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Filtered Cohort / Roster Readiness & At-Risk Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="text-white font-bold text-base">
                  {language === 'fr'
                    ? 'Préparation & Suivi des Apprenants à Risque'
                    : 'Workforce Readiness & At-Risk Watchlist'}
                </span>
                <span className="text-slate-400 tabular-nums">
                  {cohortAnalytics.filteredStudents.length}{' '}
                  {language === 'fr' ? 'membres filtrés' : 'filtered members'}
                </span>
              </div>
              {cohortAnalytics.filteredStudents.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
                  <div className="text-white font-bold">
                    {language === 'fr' ? 'Aucun membre trouvé' : 'No Workforce Members Enrolled'}
                  </div>
                  <p className="text-slate-400 font-sans">
                    {language === 'fr'
                      ? 'Attribuez des licences ou sélectionnez une cohorte contenant des apprenants.'
                      : 'Assign employee seats or select a cohort with enrolled members to generate readiness reports.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-800 uppercase text-[10px]">
                        <th className="pb-3">{language === 'fr' ? 'Apprenant' : 'Technician'}</th>
                        <th className="pb-3">{language === 'fr' ? 'Parcours' : 'Track'}</th>
                        <th className="pb-3">{language === 'fr' ? 'Labos Validés' : 'Labs Completed'}</th>
                        <th className="pb-3">{language === 'fr' ? 'Préparation' : 'Readiness'}</th>
                        <th className="pb-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-300 tabular-nums">
                      {cohortAnalytics.filteredStudents.map((m) => (
                        <tr key={m.id}>
                          <td className="py-3 font-bold text-white">{m.name}</td>
                          <td className="py-3 uppercase text-cyan-400">{m.track}</td>
                          <td className="py-3">
                            {m.completedLabs ?? 0} / {m.totalLabs ?? 28}
                          </td>
                          <td className="py-3">{m.certReadiness}%</td>
                          <td className="py-3">
                            <span
                              className={`text-[10px] font-bold uppercase ${
                                m.certReadiness < 60 ? 'text-rose-400' : 'text-emerald-400'
                              }`}
                            >
                              {m.certReadiness < 60
                                ? language === 'fr'
                                  ? 'À RISQUE'
                                  : 'AT RISK'
                                : language === 'fr'
                                ? 'EN BONNE VOIE'
                                : 'ON TRACK'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeSubView === 'billing' && (
          <div className="space-y-6 font-mono text-xs">
            <div className="print:hidden bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    Provisioned Organization Tenants &amp; Seat Licensing
                  </h2>
                  <p className="text-slate-400 font-sans text-xs mt-0.5">
                    Contract seat allocations and AI Tutor permissions managed in Firestore org_tenants.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-emerald-400 font-bold tabular-nums">
                    Estimated Monthly Total: ${kpis.monthlySpend.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    disabled={generatingInvoice || !isOnline}
                    onClick={() => void handleGenerateInvoice()}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('billing.generateInvoice')}</span>
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="space-y-3">
                  {[1, 2].map((r) => (
                    <div
                      key={r}
                      className="h-20 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : tenants.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
                  <div className="text-white font-bold text-sm">
                    No Enterprise Tenants Provisioned Yet
                  </div>
                  <p className="text-slate-400 font-sans text-xs max-w-md mx-auto">
                    Contact your System Administrator to provision an organization tenant record and seat allocation contract.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {tenants.map((tenant) => {
                    const estFee =
                      typeof tenant.monthlyFeeUsd === 'number'
                        ? tenant.monthlyFeeUsd
                        : tenant.seatsAllocated * 85;
                    return (
                      <div
                        key={tenant.id}
                        className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-white font-bold text-sm">{tenant.name}</div>
                            <div className="text-slate-500 text-[10px]">
                              Slug: {tenant.slug} • Plan: {tenant.planTier || 'Enterprise Standard'}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                              tenant.status === 'active'
                                ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                                : 'bg-rose-950 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {tenant.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-900 tabular-nums">
                          <div>
                            <span className="text-slate-500 block text-[10px]">SEATS ALLOCATED</span>
                            <span className="text-white font-bold">{tenant.seatsAllocated}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">AI TUTOR</span>
                            <span className="text-cyan-400 font-bold">
                              {tenant.aiEnabled === false ? 'Disabled' : 'Enabled'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">MONTHLY FEE</span>
                            <span className="text-emerald-400 font-bold">
                              ${estFee.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Itemized Billing Ledger */}
            <div className="print:hidden bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-base font-bold text-white">{t('billing.ledgerTitle')}</h3>
                <span className="text-slate-400 tabular-nums">{invoices.length} invoices</span>
              </div>
              {invoices.length === 0 ? (
                <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center text-slate-400 font-sans">
                  No itemized invoices issued yet. Click "{t('billing.generateInvoice')}" to create a monthly statement.
                </div>
              ) : (
                <div className="space-y-3">
                  {invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-4 tabular-nums"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-white font-bold">{inv.invoiceNumber}</span>
                          <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 text-[10px] uppercase">
                            {inv.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {inv.orgName} • Period {inv.billingPeriod} • {inv.seatsBilled} seats
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-emerald-400 font-bold text-sm">
                          ${inv.totalUsd.toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePrintInvoice(inv)}
                          className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5 text-cyan-400" />
                          <span>{t('billing.printInvoice')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Printable Invoice Sheet (Visible on Print and Light-Paper Preview) */}
            {selectedPrintInvoice && (
              <div className="rounded-2xl border border-slate-300 bg-white text-slate-900 p-6 sm:p-8 space-y-5 shadow-xl">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <div className="text-[11px] uppercase tracking-widest text-slate-500 font-bold">
                      NetMentor.AI · Enterprise Licensing Statement
                    </div>
                    <h3 className="text-2xl font-black text-slate-950 mt-1">
                      Invoice {selectedPrintInvoice.invoiceNumber}
                    </h3>
                    <div className="text-xs text-slate-600 mt-1">
                      Tenant: {selectedPrintInvoice.orgName} · Period: {selectedPrintInvoice.billingPeriod}
                    </div>
                  </div>
                  <div className="text-right tabular-nums text-xs">
                    <div className="text-slate-500">Issued: {selectedPrintInvoice.issuedAt.slice(0, 10)}</div>
                    {selectedPrintInvoice.dueDate && (
                      <div className="text-slate-500">Due: {selectedPrintInvoice.dueDate}</div>
                    )}
                    <div className="mt-1 inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold uppercase text-[10px]">
                      {selectedPrintInvoice.status}
                    </div>
                  </div>
                </div>

                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                      <th className="py-2">Description</th>
                      <th className="py-2 text-right">Qty</th>
                      <th className="py-2 text-right">Unit USD</th>
                      <th className="py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(selectedPrintInvoice.lineItems || [
                      {
                        description: 'Enterprise Seat Allocation',
                        qty: selectedPrintInvoice.seatsBilled,
                        unitUsd: selectedPrintInvoice.unitRateUsd || 85,
                        subtotalUsd: selectedPrintInvoice.totalUsd,
                      },
                    ]).map((line, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 font-sans font-medium text-slate-900">{line.description}</td>
                        <td className="py-2.5 text-right">{line.qty}</td>
                        <td className="py-2.5 text-right">${line.unitUsd.toFixed(2)}</td>
                        <td className="py-2.5 text-right font-bold">${line.subtotalUsd.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end border-t border-slate-200 pt-4 tabular-nums">
                  <div className="text-right">
                    <div className="text-[10px] uppercase text-slate-500">Total Amount Due</div>
                    <div className="text-2xl font-black text-slate-950">
                      ${selectedPrintInvoice.totalUsd.toLocaleString()} USD
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {(activeSubView === 'overview' || activeSubView === 'seats') && (
          <>
            {/* Enrolled Technicians Directory */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 font-mono text-xs">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-cyan-400" />
                  <span className="font-bold text-white text-base">
                    {language === 'fr'
                      ? 'Techniciens & Apprentis Inscrits'
                      : 'Enrolled Technicians & Apprentices'}{' '}
                    ({filteredMembers.length})
                  </span>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={
                      language === 'fr' ? 'Rechercher un membre...' : 'Search team member...'
                    }
                    value={searchMember}
                    onChange={(e) => setSearchMember(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {loading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((r) => (
                    <div
                      key={r}
                      className="h-12 rounded-xl bg-slate-950 border border-slate-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredMembers.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3 font-mono text-xs">
                  <div className="text-white font-bold text-sm">
                    {language === 'fr' ? 'Aucune Licence Active Trouvée' : 'No Enrolled Seats Found'}
                  </div>
                  <p className="text-slate-400 font-sans max-w-md mx-auto">
                    {language === 'fr'
                      ? 'Attribuez une licence pour inviter un technicien ou étudiant dans votre cohorte entreprise.'
                      : 'Assign a seat to invite a technician or student into your organization training cohort.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setInviteModalOpen(true)}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {language === 'fr' ? 'Attribuer Nouvelle Licence' : 'Assign New Team Seat'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto font-mono text-xs">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-800/80 uppercase text-[10px]">
                        <th className="pb-3">Engineer</th>
                        <th className="pb-3">Role</th>
                        <th className="pb-3">Track</th>
                        <th className="pb-3">Labs Completed</th>
                        <th className="pb-3">Readiness</th>
                        <th className="pb-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-300 tabular-nums">
                      {filteredMembers.map((member) => {
                        const completed = member.completedLabs ?? 0;
                        const total = Math.max(1, member.totalLabs ?? 28);
                        const progressPct = Math.min(100, Math.round((completed / total) * 100));
                        return (
                          <tr key={member.id} className="hover:bg-slate-950/40 transition">
                            <td className="py-3">
                              <div className="font-bold text-white">{member.name}</div>
                              <div className="text-[10px] text-slate-500">{member.email}</div>
                            </td>
                            <td className="py-3 uppercase text-[11px]">{member.role || 'student'}</td>
                            <td className="py-3 text-cyan-400 uppercase">{member.track}</td>
                            <td className="py-3">
                              <div className="flex items-center gap-2">
                                <div className="w-24 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-400 rounded-full"
                                    style={{ width: `${progressPct}%` }}
                                  />
                                </div>
                                <span className="text-[10px]">
                                  {completed}/{total}
                                </span>
                              </div>
                            </td>
                            <td className="py-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  member.certReadiness < 60
                                    ? 'bg-rose-950 text-rose-400 border border-rose-500/30'
                                    : 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                                }`}
                              >
                                {member.certReadiness}%
                              </span>
                            </td>
                            <td className="py-3 text-right">
                              <button
                                onClick={() => void handleRevoke(member)}
                                className="px-2.5 py-1 rounded text-rose-400 hover:bg-rose-950/40 border border-rose-500/20 text-[10px] transition"
                              >
                                Revoke Seat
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

            {/* Pending Seat Invitations Ledger */}
            {invites.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-3 font-mono text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <span className="text-white font-bold text-sm flex items-center gap-2">
                    <Mail className="w-4 h-4 text-purple-400" />
                    <span>
                      {t('orgInvites.title')} ({invites.filter((i) => i.status === 'pending').length})
                    </span>
                  </span>
                </div>
                <div className="space-y-2">
                  {invites.slice(0, activeSubView === 'seats' ? 20 : 6).map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-white font-bold">{inv.memberName || inv.email}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                              inv.status === 'accepted'
                                ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                                : inv.status === 'pending'
                                ? 'bg-amber-950 text-amber-300 border-amber-500/30'
                                : 'bg-rose-950 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {inv.email} · {inv.enrolledTrack || 'dual'}
                          {inv.cohortId ? ` · Cohort ${inv.cohortId}` : ''} · Exp{' '}
                          {inv.expiresAt.slice(0, 10)}
                        </div>
                      </div>
                      {inv.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeInvite(inv)}
                          className="px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-950/50 text-[10px] font-bold flex items-center gap-1 whitespace-nowrap"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Seat Action Audit Ledger */}
            {seatActions.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-3 font-mono text-xs">
                <div className="text-white font-bold text-sm">
                  Recent Seat Provisioning &amp; Revocation Actions ({seatActions.length})
                </div>
                <div className="space-y-2">
                  {seatActions.slice(0, activeSubView === 'seats' ? 12 : 4).map((act) => (
                    <div
                      key={act.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold mr-2 ${
                            act.action === 'invite'
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-950 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {act.action}
                        </span>
                        <span className="text-white font-bold">
                          {act.memberName || act.email}
                        </span>
                        <span className="text-slate-400 ml-2">({act.email})</span>
                      </div>
                      <span className="text-slate-500 text-[10px] tabular-nums">
                        {new Date(act.syncedAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Invite Member Modal */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 font-mono text-xs space-y-4">
            <h3 className="text-lg font-bold text-white">Provision Team Member Seat</h3>
            <p className="text-slate-400 font-sans text-xs">
              Issues a quota-enforced organization seat invitation claimable by the learner.
            </p>

            <form onSubmit={handleInvite} className="space-y-3">
              {tenants.length > 0 && (
                <div>
                  <label className="text-slate-400 block mb-1 uppercase text-[10px]">
                    Target Tenant Contract
                  </label>
                  <select
                    value={selectedTenantId}
                    onChange={(e) => setSelectedTenantId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    {tenants.map((ten) => (
                      <option key={ten.id} value={ten.id}>
                        {ten.name} ({ten.seatsAllocated} seats)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="text-slate-400 block mb-1 uppercase text-[10px]">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="Alex Rivera"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1 uppercase text-[10px]">
                  Corporate Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="technician@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1 uppercase text-[10px]">
                    Job Role
                  </label>
                  <input
                    type="text"
                    value={inviteRoleLabel}
                    onChange={(e) => setInviteRoleLabel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1 uppercase text-[10px]">
                    Track
                  </label>
                  <select
                    value={inviteTrack}
                    onChange={(e) =>
                      setInviteTrack(e.target.value as 'dual' | 'networking' | 'maintenance')
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="dual">Dual Track</option>
                    <option value="networking">Networking</option>
                    <option value="maintenance">Hardware Maint</option>
                  </select>
                </div>
              </div>
              {cohorts.length > 0 && (
                <div>
                  <label className="text-slate-400 block mb-1 uppercase text-[10px]">
                    Auto-Enroll Cohort (Optional)
                  </label>
                  <select
                    value={inviteCohortId}
                    onChange={(e) => setInviteCohortId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="">No Cohort Pre-Assignment</option>
                    {cohorts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                >
                  {t('orgInvites.sendBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
