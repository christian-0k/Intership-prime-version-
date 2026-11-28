import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Building2,
  CheckCircle2,
  Database,
  DatabaseBackup,
  FileText,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Users,
  WifiOff,
  Award,
  TrendingUp,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { adminGovernanceService } from '../../services/adminGovernanceService';
import {
  AdminTabId,
  AdminUserRecord,
  AiUsageLogRecord,
  AttendanceRecord,
  AuditLogRecord,
  BackupSnapshotRecord,
  CertificateRecord,
  DataRequestRecord,
  EquipmentAssetRecord,
  GradeRecord,
  GuardianLinkRecord,
  LabSubmissionRecord,
  MaintenanceLogRecord,
  MonitoringSummary,
  OrgTenantRecord,
  SystemAlertRecord,
} from '../../types/governance';
import { MonitoringAlertsPanel } from './MonitoringAlertsPanel';
import { BackupsRecoveryPanel } from './BackupsRecoveryPanel';
import { UsersRbacPanel } from './UsersRbacPanel';
import { CentresAndRecordsPanel } from './CentresAndRecordsPanel';
import { SecurityAndPrivacyPanel } from './SecurityAndPrivacyPanel';
import { AuditAndCmsPanel } from './AuditAndCmsPanel';

interface AdminDashboardProps {
  initialTab?: AdminTabId | 'rbac';
}

const TAB_TO_PATH: Record<AdminTabId, string> = {
  monitoring: '/admin',
  backups: '/admin',
  users: '/admin/users',
  tenants: '/admin/tenants',
  security: '/admin/settings',
  audit: '/admin/audit',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ initialTab = 'monitoring' }) => {
  const navigate = useNavigate();
  const { user, navigateTo } = useAuth();
  const { language, t } = useLanguage();
  const { settings, refreshPlatformConfig } = usePlatformConfig();

  const normalizeTab = (tab: AdminTabId | 'rbac'): AdminTabId =>
    tab === 'rbac' ? 'users' : tab;

  const [activeTab, setActiveTab] = useState<AdminTabId>(normalizeTab(initialTab));
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [banner, setBanner] = useState<{ text: string; isError: boolean } | null>(null);

  // Governance datasets
  const [summary, setSummary] = useState<MonitoringSummary | null>(null);
  const [alerts, setAlerts] = useState<SystemAlertRecord[]>([]);
  const [aiLogs, setAiLogs] = useState<AiUsageLogRecord[]>([]);
  const [snapshots, setSnapshots] = useState<BackupSnapshotRecord[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [guardianLinks, setGuardianLinks] = useState<GuardianLinkRecord[]>([]);
  const [tenants, setTenants] = useState<OrgTenantRecord[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [submissions, setSubmissions] = useState<LabSubmissionRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [assets, setAssets] = useState<EquipmentAssetRecord[]>([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState<MaintenanceLogRecord[]>([]);
  const [dataRequests, setDataRequests] = useState<DataRequestRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  useEffect(() => {
    setActiveTab(normalizeTab(initialTab));
  }, [initialTab]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const notify = useCallback((text: string, isError = false) => {
    setBanner({ text, isError });
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        adminGovernanceService.fetchMonitoringSummary(user),
        adminGovernanceService.listAlerts(user),
        adminGovernanceService.listAiUsageLogs(user),
        adminGovernanceService.listBackups(user),
        adminGovernanceService.listUsers(user),
        adminGovernanceService.listGuardianLinks(user),
        adminGovernanceService.listTenants(user),
        adminGovernanceService.listCertificates(user),
        adminGovernanceService.listAcademicRecords(user),
        adminGovernanceService.listLabOps(user),
        adminGovernanceService.listDataRequests(user),
        adminGovernanceService.listAuditLogs(user),
      ]);

      if (results[0].status === 'fulfilled') setSummary(results[0].value);
      if (results[1].status === 'fulfilled') setAlerts(results[1].value);
      if (results[2].status === 'fulfilled') setAiLogs(results[2].value);
      if (results[3].status === 'fulfilled') setSnapshots(results[3].value);
      if (results[4].status === 'fulfilled') setUsers(results[4].value);
      if (results[5].status === 'fulfilled') setGuardianLinks(results[5].value);
      if (results[6].status === 'fulfilled') setTenants(results[6].value);
      if (results[7].status === 'fulfilled') setCertificates(results[7].value);
      if (results[8].status === 'fulfilled') {
        setGrades(results[8].value.grades);
        setSubmissions(results[8].value.submissions);
        setAttendance(results[8].value.attendance);
      }
      if (results[9].status === 'fulfilled') {
        setAssets(results[9].value.assets);
        setMaintenanceLogs(results[9].value.logs);
      }
      if (results[10].status === 'fulfilled') setDataRequests(results[10].value);
      if (results[11].status === 'fulfilled') setAuditLogs(results[11].value);
      await refreshPlatformConfig();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to synchronize console data', true);
    } finally {
      setLoading(false);
    }
  }, [notify, refreshPlatformConfig, user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSelectTab = (tab: AdminTabId) => {
    setActiveTab(tab);
    const targetPath = TAB_TO_PATH[tab];
    if (window.location.pathname !== targetPath) {
      navigate(targetPath);
    }
  };

  const handleSeedStarter = async () => {
    setSeeding(true);
    try {
      const result = await adminGovernanceService.seedStarterData(user);
      notify(
        `Starter data synchronized (${result.totalCreated} created, ${result.totalSkipped} existing preserved).`
      );
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Starter data seeding failed', true);
    } finally {
      setSeeding(false);
    }
  };

  const tabs: Array<{ id: AdminTabId; label: string; icon: React.ReactNode }> = [
    { id: 'monitoring', label: t('sysadmin.tabMonitoring'), icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'backups', label: t('sysadmin.tabBackups'), icon: <DatabaseBackup className="w-3.5 h-3.5" /> },
    { id: 'users', label: t('sysadmin.tabUsers'), icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'tenants', label: t('sysadmin.tabCentres'), icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'security', label: t('sysadmin.tabSecurity'), icon: <Lock className="w-3.5 h-3.5" /> },
    { id: 'audit', label: t('sysadmin.tabAudit'), icon: <FileText className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Console Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">
            <Terminal className="w-4 h-4" />
            <span>
              {user?.role === 'system_admin'
                ? language === 'fr'
                  ? 'Autorité Administrateur Système'
                  : 'System Administrator Authority'
                : language === 'fr'
                ? 'Console de Gouvernance Registraire'
                : 'Registrar Governance Console'}
            </span>
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('sysadmin.consoleTitle')}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {t('sysadmin.consoleSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-mono flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>{user?.email || user?.id}</span>
          </div>
          <button
            onClick={() => navigateTo('progress')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-mono font-bold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            <span>{language === 'fr' ? 'Radar Compétences' : 'Skills Radar'}</span>
          </button>
          <button
            onClick={() => navigateTo('quiz')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-mono font-bold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Award className="w-3.5 h-3.5 text-amber-500" />
            <span>{language === 'fr' ? 'Banque de Quiz' : 'Quiz Bank'}</span>
          </button>
          <button
            onClick={() => navigateTo('profile')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-mono font-bold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <User className="w-3.5 h-3.5 text-cyan-500" />
            <span>{language === 'fr' ? 'Profil' : 'Profile'}</span>
          </button>
          {user?.role === 'system_admin' && (
            <button
              onClick={handleSeedStarter}
              disabled={seeding || loading || !isOnline}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-mono font-bold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-cyan-500" />
              <span>{seeding ? t('sysadmin.seeding') : t('sysadmin.seedStarter')}</span>
            </button>
          )}
          <button
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('sysadmin.refreshAll')}</span>
          </button>
        </div>
      </div>

      {/* Offline Lock Warning */}
      {!isOnline && (
        <div className="p-3 rounded-xl border border-amber-400 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs font-mono flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            {language === 'fr'
              ? 'Mode Hors-Ligne Détecté : Les mutations RBAC, imports CSV, restaurations et suppressions de comptes nécessitent une connexion en ligne.'
              : 'Offline Mode Detected: Privileged RBAC role mutations, bulk CSV imports, backup restores, and permanent user deletions require online connectivity.'}
          </span>
        </div>
      )}

      {/* Action Feedback Banner */}
      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between gap-2 ${
            banner.isError
              ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
              : 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.isError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button onClick={() => setBanner(null)} className="underline font-bold">
            {language === 'fr' ? 'Fermer' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* Pillar Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleSelectTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition ${
                active
                  ? 'bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Pillar Workspace */}
      {activeTab === 'monitoring' && (
        <MonitoringAlertsPanel
          currentUser={user}
          summary={summary}
          alerts={alerts}
          aiLogs={aiLogs}
          onRefresh={loadAll}
          onNotify={notify}
        />
      )}

      {activeTab === 'backups' && (
        <BackupsRecoveryPanel
          currentUser={user}
          settings={settings}
          snapshots={snapshots}
          onRefresh={loadAll}
          onNotify={notify}
        />
      )}

      {activeTab === 'users' && (
        <UsersRbacPanel
          currentUser={user}
          users={users}
          guardianLinks={guardianLinks}
          onRefresh={loadAll}
          onNotify={notify}
        />
      )}

      {activeTab === 'tenants' && (
        <CentresAndRecordsPanel
          currentUser={user}
          tenants={tenants}
          certificates={certificates}
          grades={grades}
          submissions={submissions}
          attendance={attendance}
          assets={assets}
          maintenanceLogs={maintenanceLogs}
          onRefresh={loadAll}
          onNotify={notify}
        />
      )}

      {activeTab === 'security' && (
        <SecurityAndPrivacyPanel
          currentUser={user}
          dataRequests={dataRequests}
          onRefresh={loadAll}
          onNotify={notify}
        />
      )}

      {activeTab === 'audit' && (
        <AuditAndCmsPanel
          currentUser={user}
          auditLogs={auditLogs}
          onRefresh={loadAll}
          onNotify={notify}
        />
      )}
    </div>
  );
};
