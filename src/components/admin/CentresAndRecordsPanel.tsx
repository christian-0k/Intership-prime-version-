import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  Cpu,
  Download,
  ExternalLink,
  Plus,
  ShieldOff,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { UserProfile } from '../../types/auth';
import {
  AttendanceRecord,
  CertificateRecord,
  EquipmentAssetRecord,
  GradeRecord,
  LabSubmissionRecord,
  MaintenanceLogRecord,
  OrgTenantRecord,
} from '../../types/governance';
import {
  adminGovernanceService,
  exportRowsToCsv,
} from '../../services/adminGovernanceService';
import { useLanguage } from '../../context/LanguageContext';

interface Props {
  currentUser: UserProfile | null;
  tenants: OrgTenantRecord[];
  certificates: CertificateRecord[];
  grades: GradeRecord[];
  submissions: LabSubmissionRecord[];
  attendance: AttendanceRecord[];
  assets: EquipmentAssetRecord[];
  maintenanceLogs: MaintenanceLogRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const CentresAndRecordsPanel: React.FC<Props> = ({
  currentUser,
  tenants,
  certificates,
  grades,
  submissions,
  attendance,
  assets,
  maintenanceLogs,
  onRefresh,
  onNotify,
}) => {
  const { navigateTo } = useAuth();
  const { language } = useLanguage();
  const [busy, setBusy] = useState(false);

  // Tenant CRUD state
  const [tenantName, setTenantName] = useState('');
  const [tenantSeats, setTenantSeats] = useState(100);
  const [tenantRegion, setTenantRegion] = useState('Douala / Yaoundé');
  const [tenantBranchType, setTenantBranchType] =
    useState<NonNullable<OrgTenantRecord['branchType']>>('campus_centre');
  const [tenantTier, setTenantTier] = useState<NonNullable<OrgTenantRecord['tier']>>('bootcamp');

  // Certificate Issue/Revoke state
  const [certStudentId, setCertStudentId] = useState('usr-student-01');
  const [certStudentName, setCertStudentName] = useState('Alexandre Mercer');
  const [certTrackTitle, setCertTrackTitle] = useState('Enterprise Routing & CCNA Track');
  const [revokeTarget, setRevokeTarget] = useState<CertificateRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  // Academic sub-tab: grades | submissions | attendance | lab_ops
  const [recordTab, setRecordTab] = useState<'grades' | 'submissions' | 'attendance' | 'lab_ops'>('grades');
  const [acadStudentId, setAcadStudentId] = useState('usr-student-01');
  const [acadStudentName, setAcadStudentName] = useState('Alexandre Mercer');
  const [acadCourseOrLab, setAcadCourseOrLab] = useState('cisco-ccna-200-301');
  const [acadScore, setAcadScore] = useState(92);
  const [acadReason, setAcadReason] = useState('Official System Admin grade moderation');
  const [attDate, setAttDate] = useState(new Date().toISOString().split('T')[0]);
  const [attStatus, setAttStatus] = useState<AttendanceRecord['status']>('present');

  // Lab Asset Quick Create
  const [assetTag, setAssetTag] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState<EquipmentAssetRecord['category']>('Router');

  const isSysAdmin = currentUser?.role === 'system_admin';

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantName.trim()) return;
    setBusy(true);
    try {
      const created = await adminGovernanceService.createTenant(currentUser, {
        name: tenantName.trim(),
        slug: tenantName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        branchType: tenantBranchType,
        tier: tenantTier,
        seatsAllocated: tenantSeats,
        region: tenantRegion,
        aiEnabled: true,
        status: 'active',
      });
      setTenantName('');
      onNotify(`Created training centre / tenant "${created.name}".`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create tenant', true);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTenant = async (t: OrgTenantRecord, patch: Partial<OrgTenantRecord>) => {
    setBusy(true);
    try {
      await adminGovernanceService.updateTenant(currentUser, t.id, patch);
      onNotify(`Updated centre ${t.name}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update centre', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTenant = async (t: OrgTenantRecord) => {
    setBusy(true);
    try {
      await adminGovernanceService.deleteTenant(currentUser, t.id);
      onNotify(`Deleted centre ${t.name}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete centre', true);
    } finally {
      setBusy(false);
    }
  };

  const handleIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const cert = await adminGovernanceService.issueCertificate(currentUser, {
        studentId: certStudentId.trim(),
        studentName: certStudentName.trim(),
        trackTitle: certTrackTitle.trim(),
        passScore: '94% Verified Lab Mastery',
      });
      onNotify(`Issued signed certificate ${cert.id} (${cert.hash.slice(0, 14)}...).`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Certificate issuance failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeCertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await adminGovernanceService.updateCertificateStatus(
        currentUser,
        revokeTarget,
        'REVOKED',
        revokeReason
      );
      onNotify(`Certificate ${revokeTarget.id} revoked across verification endpoints.`);
      setRevokeTarget(null);
      setRevokeReason('');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Revocation failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleReinstateCert = async (c: CertificateRecord) => {
    setBusy(true);
    try {
      await adminGovernanceService.updateCertificateStatus(currentUser, c, 'AUTHENTIC', '');
      onNotify(`Reinstated certificate ${c.id}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reinstate failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCert = async (c: CertificateRecord) => {
    setBusy(true);
    try {
      await adminGovernanceService.deleteCertificate(currentUser, c.id);
      onNotify(`Deleted certificate ${c.id}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAcademicRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (recordTab === 'grades') {
        await adminGovernanceService.createGrade(currentUser, {
          studentId: acadStudentId.trim(),
          studentName: acadStudentName.trim(),
          courseId: acadCourseOrLab.trim(),
          score: acadScore,
          overrideReason: acadReason.trim() || 'Official System Admin grade entry',
        });
        onNotify('Official grade published and audited.');
      } else if (recordTab === 'submissions') {
        await adminGovernanceService.createLabSubmission(currentUser, {
          studentId: acadStudentId.trim(),
          studentName: acadStudentName.trim(),
          labId: acadCourseOrLab.trim(),
          labTitle: acadCourseOrLab.trim(),
          score: acadScore,
          status: 'graded',
        });
        onNotify('Lab submission created and graded.');
      } else if (recordTab === 'attendance') {
        await adminGovernanceService.createAttendance(currentUser, {
          studentId: acadStudentId.trim(),
          studentName: acadStudentName.trim(),
          cohortId: acadCourseOrLab.trim() || 'cohort-2026',
          date: attDate,
          status: attStatus,
        });
        onNotify('Cohort attendance entry saved.');
      }
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create record', true);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetTag.trim() || !assetName.trim()) return;
    setBusy(true);
    try {
      await adminGovernanceService.createEquipmentAsset(currentUser, {
        assetTag: assetTag.trim(),
        name: assetName.trim(),
        category: assetCategory,
        status: 'online',
      });
      setAssetTag('');
      setAssetName('');
      onNotify('Added hardware lab equipment asset.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add asset', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Training Centres & Enterprise Tenants CRUD */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-cyan-500" />
              <span>
                {language === 'fr'
                  ? `Centres de Formation & Organisations (${tenants.length})`
                  : `Training Centres & Enterprise Tenants (${tenants.length})`}
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {language === 'fr' ? 'Licences Allouées' : 'Total Allocated Seats'}:{' '}
              {tenants.reduce((acc, t) => acc + (t.seatsAllocated || 0), 0)} ·{' '}
              {language === 'fr' ? 'Antennes Actives' : 'Active Branches'}:{' '}
              {tenants.filter((t) => t.status === 'active').length}
            </p>
          </div>
          <button
            onClick={() => exportRowsToCsv('netmentor-centres-tenants.csv', tenants as unknown as Array<Record<string, unknown>>)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{language === 'fr' ? 'Exporter Centres CSV' : 'Export Centres CSV'}</span>
          </button>
        </div>

        {isSysAdmin && (
          <form onSubmit={handleCreateTenant} className="grid grid-cols-1 md:grid-cols-6 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <input
              type="text"
              required
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              placeholder={language === 'fr' ? "Nom du Centre ou de l'Entreprise" : 'Centre or Enterprise Name'}
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <select
              value={tenantBranchType}
              onChange={(e) => setTenantBranchType(e.target.value as NonNullable<OrgTenantRecord['branchType']>)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            >
              <option value="campus_centre">{language === 'fr' ? 'Campus Physique' : 'Campus Centre'}</option>
              <option value="regional_branch">{language === 'fr' ? 'Antenne Régionale' : 'Regional Branch'}</option>
              <option value="enterprise_partner">{language === 'fr' ? 'Partenaire Entreprise' : 'Enterprise Partner'}</option>
            </select>
            <select
              value={tenantTier}
              onChange={(e) => setTenantTier(e.target.value as NonNullable<OrgTenantRecord['tier']>)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            >
              <option value="bootcamp">Bootcamp</option>
              <option value="university">{language === 'fr' ? 'Université' : 'University'}</option>
              <option value="enterprise">{language === 'fr' ? 'Entreprise' : 'Enterprise'}</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={tenantSeats}
                onChange={(e) => setTenantSeats(Number(e.target.value) || 0)}
                placeholder={language === 'fr' ? 'Places' : 'Seats'}
                className="w-24 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
              <input
                type="text"
                value={tenantRegion}
                onChange={(e) => setTenantRegion(e.target.value)}
                placeholder={language === 'fr' ? 'Région' : 'Region'}
                className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Ajouter Centre' : 'Add Centre'}</span>
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'Nom & Région' : 'Name & Region'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Type / Niveau' : 'Type / Tier'}</th>
                <th className="py-2 pr-3 text-right">{language === 'fr' ? 'Licences' : 'Seats'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Quota IA' : 'AI Quota'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {tenants.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-500">
                    {language === 'fr'
                      ? 'Aucun centre de formation ou organisation créé.'
                      : 'No training centres or enterprise tenants created yet.'}
                  </td>
                </tr>
              ) : (
                tenants.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-3 font-sans">
                      <div className="font-semibold text-slate-900 dark:text-white">{t.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {t.region || 'Global'} · {t.slug}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      {t.branchType || 'campus_centre'} · {t.tier || 'bootcamp'}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums font-bold">{t.seatsAllocated}</td>
                    <td className="py-2.5 pr-3">
                      <button
                        disabled={!isSysAdmin || busy}
                        onClick={() => handleToggleTenant(t, { aiEnabled: t.aiEnabled === false })}
                        className={`font-bold ${
                          t.aiEnabled !== false
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {t.aiEnabled !== false
                          ? language === 'fr'
                            ? 'ACTIF'
                            : 'ENABLED'
                          : language === 'fr'
                          ? 'EN PAUSE'
                          : 'PAUSED'}
                      </button>
                    </td>
                    <td className="py-2.5 pr-3 font-bold uppercase">
                      <span
                        className={
                          t.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {t.status}
                      </span>
                    </td>
                    {isSysAdmin && (
                      <td className="py-2.5 text-right space-x-2">
                        <button
                          onClick={() =>
                            handleToggleTenant(t, {
                              status: t.status === 'active' ? 'suspended' : 'active',
                            })
                          }
                          className="text-amber-600 dark:text-amber-400 hover:underline font-bold"
                        >
                          {t.status === 'active'
                            ? language === 'fr'
                              ? 'Suspendre'
                              : 'Suspend'
                            : language === 'fr'
                            ? 'Activer'
                            : 'Activate'}
                        </button>
                        <button
                          onClick={() => handleDeleteTenant(t)}
                          className="text-rose-600 dark:text-rose-400 hover:opacity-75 inline-flex items-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Official Digital Certificates CRUD */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-500" />
              <span>
                {language === 'fr'
                  ? `Registre des Certificats Numériques (${certificates.length})`
                  : `Digital Certificates Registry (${certificates.length})`}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {language === 'fr'
                ? 'Émettez des certificats signés HMAC-SHA256 ou révoquez un titre sur le portail public /verify/:hash.'
                : 'Issue HMAC-SHA256 signed credentials or revoke compromised certificates live across public `/verify/:hash` portals.'}
            </p>
          </div>
        </div>

        {isSysAdmin && (
          <form onSubmit={handleIssueCert} className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <input
              type="text"
              required
              value={certStudentId}
              onChange={(e) => setCertStudentId(e.target.value)}
              placeholder={language === 'fr' ? 'UID Apprenant' : 'Student UID'}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
            <input
              type="text"
              required
              value={certStudentName}
              onChange={(e) => setCertStudentName(e.target.value)}
              placeholder={language === 'fr' ? "Nom Complet de l'Apprenant" : 'Student Full Name'}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              required
              value={certTrackTitle}
              onChange={(e) => setCertTrackTitle(e.target.value)}
              placeholder={language === 'fr' ? 'Parcours / Titre Certification' : 'Track / Certification Title'}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-mono font-bold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Émettre Certificat Signé' : 'Issue Signed Cert'}</span>
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'Titulaire & Parcours' : 'Recipient & Track'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Empreinte SHA-256' : 'SHA-256 Hash'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Émis le' : 'Issued'}</th>
                <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {certificates.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500">
                    {language === 'fr'
                      ? 'Aucun certificat émis dans Firestore pour le moment.'
                      : 'No certificates minted in Firestore yet.'}
                  </td>
                </tr>
              ) : (
                certificates.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3 font-sans">
                      <div className="font-semibold text-slate-900 dark:text-white">{c.studentName}</div>
                      <div className="text-[11px] text-slate-500">{c.trackTitle}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] text-slate-500">{c.hash.slice(0, 22)}...</td>
                    <td className="py-2.5 pr-3 font-bold">
                      <span
                        className={
                          c.status === 'AUTHENTIC'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {c.status}
                      </span>
                      {c.revocationReason && (
                        <div className="text-[10px] font-sans text-rose-500">{c.revocationReason}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-500">{c.issuedDate}</td>
                    <td className="py-2.5 text-right space-x-2">
                      <button
                        onClick={() => navigateTo('verify_cert', { hash: c.hash })}
                        className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-0.5"
                      >
                        {language === 'fr' ? 'Vérifier' : 'Verify'} <ExternalLink className="w-3 h-3" />
                      </button>
                      {isSysAdmin && c.status === 'AUTHENTIC' && (
                        <button
                          onClick={() => {
                            setRevokeTarget(c);
                            setRevokeReason('');
                          }}
                          className="text-amber-600 dark:text-amber-400 hover:underline font-bold"
                        >
                          {language === 'fr' ? 'Révoquer' : 'Revoke'}
                        </button>
                      )}
                      {isSysAdmin && c.status === 'REVOKED' && (
                        <button
                          onClick={() => handleReinstateCert(c)}
                          className="text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                        >
                          {language === 'fr' ? 'Rétablir' : 'Reinstate'}
                        </button>
                      )}
                      {isSysAdmin && (
                        <button
                          onClick={() => handleDeleteCert(c)}
                          className="text-rose-600 dark:text-rose-400 hover:opacity-75 inline-flex items-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Certificate Revocation Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleRevokeCertSubmit}
            className="w-full max-w-md rounded-xl border border-amber-400 dark:border-amber-500/40 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <ShieldOff className="w-5 h-5" />
              <h3 className="text-base font-bold">
                {language === 'fr' ? 'Révoquer Certificat Numérique' : 'Revoke Digital Certificate'}
              </h3>
            </div>
            <p className="text-xs text-slate-500 font-mono">
              {language === 'fr' ? 'Cible' : 'Target'}: {revokeTarget.studentName} ({revokeTarget.id})
            </p>
            <input
              type="text"
              required
              minLength={3}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder={
                language === 'fr'
                  ? 'Motif de révocation (ex. Audit intégrité académique)'
                  : 'Revocation reason (e.g. Academic integrity audit)'
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono"
              >
                {language === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy || revokeReason.trim().length < 3}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-mono font-bold"
              >
                {language === 'fr' ? 'Révoquer en Direct' : 'Revoke Live'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. Academic SMS Records & Physical Lab Ops CRUD */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-cyan-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {language === 'fr'
                ? 'Dossiers Académiques (SMS) & Opérations Labo Physique'
                : 'Academic (SMS) & Physical Lab Operations CRUD'}
            </h2>
          </div>
          <div className="flex flex-wrap gap-1 border border-slate-200 dark:border-slate-800 rounded-lg p-1 text-xs font-mono">
            {(
              [
                {
                  id: 'grades',
                  label:
                    language === 'fr'
                      ? `Notes Officielles (${grades.length})`
                      : `Official Grades (${grades.length})`,
                },
                {
                  id: 'submissions',
                  label:
                    language === 'fr'
                      ? `Soumissions Lab (${submissions.length})`
                      : `Lab Submissions (${submissions.length})`,
                },
                {
                  id: 'attendance',
                  label:
                    language === 'fr'
                      ? `Présences (${attendance.length})`
                      : `Attendance (${attendance.length})`,
                },
                {
                  id: 'lab_ops',
                  label:
                    language === 'fr'
                      ? `Équipements Lab (${assets.length})`
                      : `Lab Assets (${assets.length})`,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setRecordTab(t.id)}
                className={`px-3 py-1 rounded-md font-bold transition whitespace-nowrap shrink-0 ${
                  recordTab === t.id
                    ? 'bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {isSysAdmin && recordTab !== 'lab_ops' && (
          <form onSubmit={handleCreateAcademicRecord} className="grid grid-cols-1 md:grid-cols-6 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <input
              type="text"
              required
              value={acadStudentId}
              onChange={(e) => setAcadStudentId(e.target.value)}
              placeholder={language === 'fr' ? 'UID Apprenant' : 'Student UID'}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
            <input
              type="text"
              required
              value={acadStudentName}
              onChange={(e) => setAcadStudentName(e.target.value)}
              placeholder={language === 'fr' ? 'Nom Apprenant' : 'Student Name'}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              required
              value={acadCourseOrLab}
              onChange={(e) => setAcadCourseOrLab(e.target.value)}
              placeholder={recordTab === 'attendance' ? (language === 'fr' ? 'ID Cohorte' : 'Cohort ID') : (language === 'fr' ? 'ID Cours / Labo' : 'Course / Lab ID')}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
            {recordTab === 'attendance' ? (
              <>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                />
                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as AttendanceRecord['status'])}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                >
                  <option value="present">present</option>
                  <option value="late">late</option>
                  <option value="excused">excused</option>
                  <option value="absent">absent</option>
                </select>
              </>
            ) : (
              <>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={acadScore}
                  onChange={(e) => setAcadScore(Number(e.target.value) || 0)}
                  placeholder={language === 'fr' ? 'Note 0-100' : 'Score 0-100'}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
                <input
                  type="text"
                  value={acadReason}
                  onChange={(e) => setAcadReason(e.target.value)}
                  placeholder={language === 'fr' ? "Motif d'audit" : 'Audit reason'}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </>
            )}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Enregistrer' : 'Save Record'}</span>
            </button>
          </form>
        )}

        {recordTab === 'grades' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Apprenant' : 'Student'}</th>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Cours / Labo' : 'Course'}</th>
                  <th className="py-2 pr-3 text-right">{language === 'fr' ? 'Note' : 'Score'}</th>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Note Audit / Modération' : 'Audit / Override Note'}</th>
                  {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {grades.map((g) => (
                  <tr key={g.id}>
                    <td className="py-2 pr-3">
                      {g.studentName || g.studentId} <span className="text-slate-400">({g.studentId})</span>
                    </td>
                    <td className="py-2 pr-3">{g.courseId}</td>
                    <td className="py-2 pr-3 text-right font-bold tabular-nums">
                      {g.score}% ({g.letterGrade || '—'})
                    </td>
                    <td className="py-2 pr-3 font-sans text-slate-500">{g.overrideReason || '—'}</td>
                    {isSysAdmin && (
                      <td className="py-2 text-right space-x-2">
                        <button
                          onClick={async () => {
                            const nextScore = g.score >= 95 ? 85 : Math.min(100, g.score + 5);
                            await adminGovernanceService.updateGrade(currentUser, g, {
                              score: nextScore,
                              overrideReason: `System Admin grade moderation (${g.score} -> ${nextScore})`,
                            });
                            onNotify(`Updated grade ${g.id} to ${nextScore}%.`);
                            await onRefresh();
                          }}
                          className="text-cyan-600 dark:text-cyan-400 hover:underline font-bold"
                        >
                          {language === 'fr' ? '+5% Modérer' : '+5% Moderate'}
                        </button>
                        <button
                          onClick={async () => {
                            await adminGovernanceService.deleteGrade(currentUser, g.id);
                            onNotify(`Deleted grade ${g.id}.`);
                            await onRefresh();
                          }}
                          className="text-rose-600 dark:text-rose-400 inline-flex items-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {grades.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-500">
                      {language === 'fr' ? 'Aucune note officielle enregistrée.' : 'No official grades stored yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {recordTab === 'submissions' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Apprenant' : 'Student'}</th>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Laboratoire' : 'Lab'}</th>
                  <th className="py-2 pr-3 text-right">{language === 'fr' ? 'Note' : 'Score'}</th>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                  {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {submissions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 pr-3">{s.studentName || s.studentId}</td>
                    <td className="py-2 pr-3">{s.labTitle || s.labId}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{s.score ?? 0}/{s.maxScore ?? 100}</td>
                    <td className="py-2 pr-3 uppercase font-bold">{s.status}</td>
                    {isSysAdmin && (
                      <td className="py-2 text-right space-x-2">
                        <button
                          onClick={async () => {
                            const nextStatus = s.status === 'flagged' ? 'graded' : 'flagged';
                            await adminGovernanceService.updateLabSubmission(currentUser, s.id, { status: nextStatus });
                            onNotify(`Submission ${s.id} marked ${nextStatus}.`);
                            await onRefresh();
                          }}
                          className="text-amber-600 dark:text-amber-400 hover:underline font-bold"
                        >
                          {s.status === 'flagged'
                            ? language === 'fr'
                              ? 'Marquer Noté'
                              : 'Mark Graded'
                            : language === 'fr'
                            ? 'Signaler'
                            : 'Flag'}
                        </button>
                        <button
                          onClick={async () => {
                            await adminGovernanceService.deleteLabSubmission(currentUser, s.id);
                            onNotify(`Deleted submission ${s.id}.`);
                            await onRefresh();
                          }}
                          className="text-rose-600 dark:text-rose-400 inline-flex items-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {submissions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-500">
                      {language === 'fr' ? 'Aucune soumission de labo enregistrée.' : 'No lab submissions stored yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {recordTab === 'attendance' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Apprenant' : 'Student'}</th>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Cohorte' : 'Cohort'}</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                  {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2 pr-3">{a.studentName || a.studentId}</td>
                    <td className="py-2 pr-3">{a.cohortId || 'default'}</td>
                    <td className="py-2 pr-3 tabular-nums">{a.date}</td>
                    <td className="py-2 pr-3 uppercase font-bold">{a.status}</td>
                    {isSysAdmin && (
                      <td className="py-2 text-right space-x-2">
                        <button
                          onClick={async () => {
                            const next: AttendanceRecord['status'] = a.status === 'present' ? 'excused' : 'present';
                            await adminGovernanceService.updateAttendance(currentUser, a.id, next);
                            onNotify(`Attendance ${a.id} updated to ${next}.`);
                            await onRefresh();
                          }}
                          className="text-cyan-600 dark:text-cyan-400 hover:underline font-bold"
                        >
                          {language === 'fr' ? 'Basculer Présent/Excusé' : 'Toggle Present/Excused'}
                        </button>
                        <button
                          onClick={async () => {
                            await adminGovernanceService.deleteAttendance(currentUser, a.id);
                            onNotify(`Deleted attendance record ${a.id}.`);
                            await onRefresh();
                          }}
                          className="text-rose-600 dark:text-rose-400 inline-flex items-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {attendance.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-500">
                      {language === 'fr' ? 'Aucun relevé de présence.' : 'No cohort attendance records yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {recordTab === 'lab_ops' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono text-slate-500 tabular-nums">
                {language === 'fr' ? 'Équipements Labo' : 'Equipment Assets'}: {assets.length} ·{' '}
                {language === 'fr' ? 'Tickets Maintenance Ouverts' : 'Open Maintenance Tickets'}:{' '}
                {maintenanceLogs.filter((l) => l.status !== 'resolved').length}
              </div>
              <button
                onClick={() => navigateTo('lab_ops')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-500" />
                <span>{language === 'fr' ? 'Ouvrir Portail Lab-Ops' : 'Open Full Lab-Ops Portal'}</span>
              </button>
            </div>

            {isSysAdmin && (
              <form onSubmit={handleCreateAsset} className="grid grid-cols-1 md:grid-cols-4 gap-2">
                <input
                  type="text"
                  required
                  value={assetTag}
                  onChange={(e) => setAssetTag(e.target.value)}
                  placeholder={language === 'fr' ? 'Étiquette (ex. RACK1-ISR4331)' : 'Asset Tag (e.g. RACK1-ISR4331)'}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                />
                <input
                  type="text"
                  required
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder={language === 'fr' ? 'Nom Équipement' : 'Equipment Name'}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <select
                  value={assetCategory}
                  onChange={(e) => setAssetCategory(e.target.value as EquipmentAssetRecord['category'])}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                >
                  {['Router', 'Switch', 'Server', 'Workstation', 'Test Equipment', 'Cabling'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold whitespace-nowrap"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{language === 'fr' ? 'Ajouter Équipement' : 'Add Lab Asset'}</span>
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">{language === 'fr' ? 'Étiquette' : 'Tag'}</th>
                    <th className="py-2 pr-3">{language === 'fr' ? 'Nom Matériel' : 'Hardware Name'}</th>
                    <th className="py-2 pr-3">{language === 'fr' ? 'Catégorie' : 'Category'}</th>
                    <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                    {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {assets.map((asset) => (
                    <tr key={asset.id}>
                      <td className="py-2 pr-3 font-bold">{asset.assetTag}</td>
                      <td className="py-2 pr-3 font-sans">{asset.name}</td>
                      <td className="py-2 pr-3">{asset.category}</td>
                      <td className="py-2 pr-3 uppercase font-bold">
                        <span
                          className={
                            asset.status === 'online'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : asset.status === 'faulty'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {asset.status}
                        </span>
                      </td>
                      {isSysAdmin && (
                        <td className="py-2 text-right space-x-2">
                          <button
                            onClick={async () => {
                              const next: EquipmentAssetRecord['status'] =
                                asset.status === 'online' ? 'maintenance' : 'online';
                              await adminGovernanceService.updateEquipmentAssetStatus(currentUser, asset.id, next);
                              onNotify(`Equipment ${asset.assetTag} set to ${next}.`);
                              await onRefresh();
                            }}
                            className="text-cyan-600 dark:text-cyan-400 hover:underline font-bold"
                          >
                            {language === 'fr' ? 'Basculer En Ligne/Maint.' : 'Toggle Online/Maint'}
                          </button>
                          <button
                            onClick={async () => {
                              await adminGovernanceService.deleteEquipmentAsset(currentUser, asset.id);
                              onNotify(`Removed asset ${asset.assetTag}.`);
                              await onRefresh();
                            }}
                            className="text-rose-600 dark:text-rose-400 inline-flex items-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {assets.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-500">
                        {language === 'fr'
                          ? 'Aucun équipement matériel enregistré dans Firestore.'
                          : 'No lab equipment assets stored in Firestore yet.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
