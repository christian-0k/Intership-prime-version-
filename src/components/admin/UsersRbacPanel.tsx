import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AccountStatus, UserProfile, UserRole } from '../../types/auth';
import { AdminUserRecord, GuardianLinkRecord } from '../../types/governance';
import { ROLE_PERMITTED_VIEWS } from '../../routes/routeConfig';
import {
  adminGovernanceService,
  downloadTextFile,
  exportRowsToCsv,
} from '../../services/adminGovernanceService';
import { useLanguage } from '../../context/LanguageContext';

interface Props {
  currentUser: UserProfile | null;
  users: AdminUserRecord[];
  guardianLinks: GuardianLinkRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const ALL_ROLES: UserRole[] = [
  'student',
  'instructor',
  'lab_tech',
  'org_manager',
  'manager',
  'guardian',
  'admin',
  'system_admin',
];

function parseStudentCsv(raw: string): Array<{
  email: string;
  displayName: string;
  track?: string;
  preferredLanguage?: string;
  orgName?: string;
}> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const startIdx = lines[0].toLowerCase().includes('email') ? 1 : 0;
  return lines.slice(startIdx).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    return {
      email: cols[0] || '',
      displayName: cols[1] || '',
      track: cols[2] || 'dual',
      preferredLanguage: cols[3] || 'en',
      orgName: cols[4] || '',
    };
  });
}

export const UsersRbacPanel: React.FC<Props> = ({
  currentUser,
  users,
  guardianLinks,
  onRefresh,
  onNotify,
}) => {
  const { language } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  // Create user state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('student');
  const [newTrack, setNewTrack] = useState<'dual' | 'maintenance' | 'networking' | 'none'>('dual');
  const [newOrg, setNewOrg] = useState('');

  // Bulk CSV import state
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvText, setCsvText] = useState(
    'email,displayName,track,preferredLanguage,orgName\nada.lovelace@cohort26.edu,Ada Lovelace,networking,en,Douala Campus\nalan.turing@cohort26.edu,Alan Turing,dual,fr,Yaounde Campus'
  );

  // Role change / Temp grant modal state
  const [editingRoleUser, setEditingRoleUser] = useState<AdminUserRecord | null>(null);
  const [targetRole, setTargetRole] = useState<UserRole | 'none'>('student');
  const [targetStatus, setTargetStatus] = useState<AccountStatus>('active');
  const [roleReason, setRoleReason] = useState('');
  const [tempGrantHours, setTempGrantHours] = useState<string>('');
  const [fallbackRole, setFallbackRole] = useState<UserRole>('student');

  // Typed-UID permanent delete modal state
  const [deletingUser, setDeletingUser] = useState<AdminUserRecord | null>(null);
  const [confirmUidInput, setConfirmUidInput] = useState('');
  const [deleteReason, setDeleteReason] = useState('');

  // Guardian link form
  const [guardianUid, setGuardianUid] = useState('');
  const [studentUid, setStudentUid] = useState('');
  const [relationship, setRelationship] = useState('Parent / Workforce Sponsor');

  // RBAC Matrix probe
  const [probeRole, setProbeRole] = useState<UserRole>('student');
  const [probeView, setProbeView] = useState<string>('admin_rbac');

  const isSysAdmin = currentUser?.role === 'system_admin';
  const activeSysAdminsCount = useMemo(
    () => users.filter((u) => u.role === 'system_admin' && u.status === 'active').length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.id.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.orgName || '').toLowerCase().includes(q)
      );
    });
  }, [users, search, statusFilter, roleFilter]);

  const guardians = useMemo(() => users.filter((u) => u.role === 'guardian'), [users]);
  const students = useMemo(() => users.filter((u) => u.role === 'student'), [users]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await adminGovernanceService.createUser(currentUser, {
        email: newEmail,
        displayName: newName,
        role: newRole,
        status: 'active',
        enrolledTrack: newTrack,
        orgName: newOrg || undefined,
      });
      setNewEmail('');
      setNewName('');
      setNewOrg('');
      setShowCreateForm(false);
      onNotify(`Provisioned account ${created.email} (${created.role}).`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create user', true);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkImport = async () => {
    const rows = parseStudentCsv(csvText);
    if (!rows.length) {
      onNotify('No valid CSV rows found.', true);
      return;
    }
    setBusy(true);
    try {
      const result = await adminGovernanceService.bulkImportStudents(currentUser, rows);
      onNotify(
        `CSV Import complete: ${result.importedCount} student accounts provisioned (${result.rejected.length} rejected).`
      );
      setShowCsvImport(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'CSV import failed', true);
    } finally {
      setBusy(false);
    }
  };

  const openRoleEditor = (u: AdminUserRecord) => {
    setEditingRoleUser(u);
    setTargetRole(u.role || 'none');
    setTargetStatus(u.status || 'pending');
    setRoleReason('');
    setTempGrantHours('');
    setFallbackRole(u.role && u.role !== 'system_admin' ? u.role : 'student');
  };

  const handleSaveRoleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoleUser) return;
    setBusy(true);
    try {
      const hours = Number(tempGrantHours);
      const roleExpiresAt =
        tempGrantHours && !Number.isNaN(hours) && hours > 0
          ? new Date(Date.now() + hours * 3_600_000).toISOString()
          : null;

      await adminGovernanceService.changeUserRole(currentUser, {
        targetUid: editingRoleUser.id,
        newRole: targetRole === 'none' ? null : targetRole,
        newStatus: targetStatus,
        reason: roleReason,
        roleExpiresAt,
        fallbackRole: roleExpiresAt ? fallbackRole : null,
        allUsers: users,
      });
      onNotify(
        `Updated ${editingRoleUser.email}: role=${targetRole}, status=${targetStatus}${
          roleExpiresAt ? ` (temporary grant ${hours}h)` : ''
        }.`
      );
      setEditingRoleUser(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Role change failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleResetGuardianRecovery = async (u: AdminUserRecord) => {
    setBusy(true);
    try {
      await adminGovernanceService.updateUserProfile(currentUser, u.id, {
        resetGuardianRecovery: true,
        reason: 'Guardian account recovery reset by System Admin',
      });
      onNotify(`Guardian recovery state reset for ${u.email}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reset guardian recovery', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletingUser) return;
    setBusy(true);
    try {
      await adminGovernanceService.permanentDeleteUser(currentUser, {
        targetUid: deletingUser.id,
        confirmUid: confirmUidInput,
        reason: deleteReason,
        targetUser: deletingUser,
      });
      onNotify(`Permanently deleted user ${deletingUser.email} (${deletingUser.id}).`);
      setDeletingUser(null);
      setConfirmUidInput('');
      setDeleteReason('');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Deletion blocked', true);
    } finally {
      setBusy(false);
    }
  };

  const handleLinkGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardianUid || !studentUid) return;
    setBusy(true);
    try {
      const guardian = users.find((u) => u.id === guardianUid);
      await adminGovernanceService.linkGuardian(currentUser, {
        guardianUid,
        studentUid,
        relationship,
        guardianCurrentLinked: guardian?.linkedStudentIds,
      });
      onNotify(`Linked guardian ${guardianUid} -> student ${studentUid}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Guardian link failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleConsent = async (link: GuardianLinkRecord, consentStatus: GuardianLinkRecord['consentStatus']) => {
    setBusy(true);
    try {
      await adminGovernanceService.updateGuardianLink(currentUser, link, { consentStatus });
      onNotify(`Guardian link ${link.id} consent updated to ${consentStatus}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update guardian consent', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLink = async (link: GuardianLinkRecord) => {
    setBusy(true);
    try {
      await adminGovernanceService.deleteGuardianLink(currentUser, link);
      onNotify(`Removed guardian link ${link.id}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove link', true);
    } finally {
      setBusy(false);
    }
  };

  const probePermitted = ROLE_PERMITTED_VIEWS[probeRole]?.includes(probeView as never) ?? false;

  return (
    <div className="space-y-6">
      {/* Directory Controls & Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-500" />
              <span>{language === 'fr' ? 'Annuaire Utilisateurs & Gouvernance RBAC' : 'User Directory & RBAC Governance'}</span>
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              {language === 'fr' ? 'Total' : 'Total'}: {users.length} · {language === 'fr' ? 'En attente' : 'Pending'}:{' '}
              {users.filter((u) => u.status === 'pending').length} ·{' '}
              {language === 'fr' ? 'SysAdmins Actifs' : 'Active SysAdmins'}: {activeSysAdminsCount}{' '}
              ({language === 'fr' ? 'Règle Min-2 Active' : 'Min-2 Invariant Active'})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => exportRowsToCsv('netmentor-users-directory.csv', filteredUsers as unknown as Array<Record<string, unknown>>)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              onClick={() => downloadTextFile('netmentor-users-directory.json', JSON.stringify(filteredUsers, null, 2))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
            <button
              onClick={() => {
                setShowCsvImport(!showCsvImport);
                setShowCreateForm(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-400/50 text-cyan-700 dark:text-cyan-300 text-xs font-mono font-bold hover:bg-cyan-50 dark:hover:bg-cyan-950/30 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Import CSV Étudiants' : 'Bulk CSV Students'}</span>
            </button>
            <button
              onClick={() => {
                setShowCreateForm(!showCreateForm);
                setShowCsvImport(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Créer Compte' : 'Provision User'}</span>
            </button>
          </div>
        </div>

        {/* Single User Provision Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateUser}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 grid grid-cols-1 md:grid-cols-6 gap-3"
          >
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder={language === 'fr' ? 'Adresse e-mail' : 'Email address'}
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={language === 'fr' ? 'Nom complet' : 'Full name'}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
            >
              {(isSysAdmin ? ALL_ROLES : (['student', 'guardian'] as UserRole[])).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={newTrack}
              onChange={(e) => setNewTrack(e.target.value as typeof newTrack)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
            >
              <option value="dual">dual</option>
              <option value="networking">networking</option>
              <option value="maintenance">maintenance</option>
              <option value="none">none</option>
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={newOrg}
                onChange={(e) => setNewOrg(e.target.value)}
                placeholder={language === 'fr' ? 'Centre / Org' : 'Centre / Org'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-mono font-bold shrink-0"
              >
                {language === 'fr' ? 'Créer' : 'Create'}
              </button>
            </div>
          </form>
        )}

        {/* Bulk CSV Student Import Panel */}
        {showCsvImport && (
          <div className="p-4 rounded-xl border border-cyan-300 dark:border-cyan-500/40 bg-slate-50 dark:bg-slate-950 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                {language === 'fr'
                  ? 'Importateur CSV Étudiants (email,displayName,track,preferredLanguage,orgName)'
                  : 'Bulk CSV Student Importer (email,displayName,track,preferredLanguage,orgName)'}
              </div>
              <label className="text-xs font-mono text-cyan-600 dark:text-cyan-400 cursor-pointer underline">
                {language === 'fr' ? 'Charger fichier .csv' : 'Load .csv file'}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setCsvText(await f.text());
                  }}
                />
              </label>
            </div>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCsvImport(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono"
              >
                {language === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleBulkImport}
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-mono font-bold"
              >
                {language === 'fr'
                  ? `Importer ${parseStudentCsv(csvText).length} Étudiants`
                  : `Import ${parseStudentCsv(csvText).length} Students`}
              </button>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                language === 'fr'
                  ? 'Rechercher par UID, nom, e-mail ou centre...'
                  : 'Search by UID, name, email, or centre...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          >
            <option value="all">{language === 'fr' ? 'Statut : Tous' : 'Status: All'}</option>
            <option value="pending">{language === 'fr' ? 'En attente' : 'Pending Approval'}</option>
            <option value="active">{language === 'fr' ? 'Actif' : 'Active'}</option>
            <option value="suspended">{language === 'fr' ? 'Suspendu' : 'Suspended'}</option>
          </select>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          >
            <option value="all">{language === 'fr' ? 'Rôle : Tous' : 'Role: All'}</option>
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {/* Directory Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'Compte' : 'Account'}</th>
                <th className="py-2 pr-3">UID</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Rôle / Attribution' : 'Role / Grant'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Parcours / Centre' : 'Track / Centre'}</th>
                <th className="py-2 text-right">{language === 'fr' ? 'Gouvernance' : 'Governance'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredUsers.map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {u.displayName || (language === 'fr' ? 'Utilisateur sans nom' : 'Unnamed User')}{' '}
                        {isSelf && (language === 'fr' ? '(Vous)' : '(You)')}
                      </div>
                      <div className="text-slate-500 font-mono text-[11px]">{u.email}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">{u.id}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {u.role || (language === 'fr' ? 'non attribué' : 'unassigned')}
                      </div>
                      {u.roleExpiresAt && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400">
                          {language === 'fr' ? 'Expire le' : 'Expires'} {new Date(u.roleExpiresAt).toLocaleString()} -&gt; {u.fallbackRole || 'student'}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold uppercase text-[11px]">
                      <span
                        className={
                          u.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : u.status === 'pending'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                      <div>{u.enrolledTrack || 'dual'}</div>
                      {u.orgName && <div className="text-slate-400">{u.orgName}</div>}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-2 font-mono">
                      {!isSelf ? (
                        <>
                          <button
                            onClick={() => openRoleEditor(u)}
                            className="text-cyan-600 dark:text-cyan-400 hover:underline font-bold"
                          >
                            {language === 'fr' ? 'Rôle/Droits' : 'Role/Grant'}
                          </button>
                          {u.role === 'guardian' && (
                            <button
                              onClick={() => handleResetGuardianRecovery(u)}
                              title={language === 'fr' ? 'Réinitialiser récupération tuteur' : 'Reset Guardian recovery request'}
                              className="text-amber-600 dark:text-amber-400 hover:underline"
                            >
                              <KeyRound className="w-3.5 h-3.5 inline" />
                            </button>
                          )}
                          {isSysAdmin && (
                            <button
                              onClick={() => {
                                setDeletingUser(u);
                                setConfirmUidInput('');
                                setDeleteReason('');
                              }}
                              aria-label="Permanent delete user"
                              className="text-rose-600 dark:text-rose-400 hover:opacity-75 inline-flex items-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Lock className="w-3 h-3" /> {language === 'fr' ? 'Compte Protégé' : 'Protected Self'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role & Temporary Grant Editor Modal */}
      {editingRoleUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRoleChange}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'fr' ? 'Attribuer Rôle / Statut' : 'Assign Role / Status'} — {editingRoleUser.email}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRoleUser(null)}
                className="text-xs font-mono text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {language === 'fr' ? 'Fermer' : 'Close'}
              </button>
            </div>
            <div className="text-xs font-mono text-slate-500">UID: {editingRoleUser.id}</div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                  {language === 'fr' ? 'Rôle' : 'Role'}
                </label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value as UserRole | 'none')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                >
                  <option value="none">{language === 'fr' ? 'aucun (en attente)' : 'none (pending)'}</option>
                  {(isSysAdmin ? ALL_ROLES : (['student', 'guardian'] as UserRole[])).map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                  {language === 'fr' ? 'Statut' : 'Status'}
                </label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as AccountStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                >
                  <option value="active">active</option>
                  <option value="pending">pending</option>
                  <option value="suspended">suspended</option>
                </select>
              </div>
            </div>

            {isSysAdmin && targetRole !== 'system_admin' && targetRole !== 'none' && (
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-amber-300/60 dark:border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/20">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                    {language === 'fr' ? 'Octroi Temporaire (heures)' : 'Temporary Grant Hours (optional)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={tempGrantHours}
                    onChange={(e) => setTempGrantHours(e.target.value)}
                    placeholder={language === 'fr' ? 'Permanent si vide' : 'Permanent if blank'}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                    {language === 'fr' ? 'Rôle de Repli à Expiration' : 'Revert Role On Expiry'}
                  </label>
                  <select
                    value={fallbackRole}
                    onChange={(e) => setFallbackRole(e.target.value as UserRole)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                  >
                    <option value="student">student</option>
                    <option value="instructor">instructor</option>
                    <option value="lab_tech">lab_tech</option>
                    <option value="org_manager">org_manager</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                {language === 'fr' ? "Motif d'Audit Obligatoire (min 3 car.)" : 'Mandatory Audit Reason (min 3 chars)'}
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                placeholder={
                  language === 'fr'
                    ? 'ex. Intégration instructeur cohorte 2026 approuvée'
                    : 'e.g. Approved 2026 cohort instructor onboarding'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRoleUser(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono"
              >
                {language === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy || roleReason.trim().length < 3}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold disabled:opacity-50"
              >
                {language === 'fr' ? 'Appliquer la Gouvernance' : 'Apply Governance Change'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Typed-UID Permanent Delete Confirmation Modal */}
      {deletingUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDeleteUser}
            className="w-full max-w-lg rounded-xl border border-rose-400 dark:border-rose-500/50 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <ShieldAlert className="w-5 h-5" />
              <h3 className="text-base font-bold">
                {language === 'fr'
                  ? 'Suppression Permanente de Compte (Irréversible)'
                  : 'Permanent Account Deletion (Irreversible)'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {language === 'fr'
                ? `Pour confirmer la suppression définitive de ${deletingUser.email}, saisissez l'UID exact ci-dessous et un motif d'audit.`
                : `To confirm permanent deletion of ${deletingUser.email}, type the exact UID below and provide a formal audit reason. Self-deletion and reducing active System Admins below 2 are strictly blocked.`}
            </p>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-950 font-mono text-xs select-all">
              {deletingUser.id}
            </div>
            <input
              type="text"
              required
              value={confirmUidInput}
              onChange={(e) => setConfirmUidInput(e.target.value)}
              placeholder={`${language === 'fr' ? 'Saisir' : 'Type'} ${deletingUser.id}`}
              className="w-full px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-slate-950 font-mono text-xs"
            />
            <input
              type="text"
              required
              minLength={5}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder={language === 'fr' ? "Motif d'audit formel (min 5 car.)" : 'Formal deletion audit reason (min 5 chars)'}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono"
              >
                {language === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy || confirmUidInput.trim() !== deletingUser.id || deleteReason.trim().length < 5}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-mono font-bold disabled:opacity-50"
              >
                {language === 'fr' ? 'Supprimer Définitivement' : 'Permanently Delete User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Guardian-to-Student Links CRUD */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-cyan-500" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {language === 'fr'
              ? 'Gouvernance des Liens Tuteurs & Sponsors'
              : 'Guardian & Sponsor Links Governance'}
          </h2>
        </div>

        <form onSubmit={handleLinkGuardian} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select
            value={guardianUid}
            onChange={(e) => setGuardianUid(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          >
            <option value="">
              {language === 'fr' ? 'Sélectionner un Compte Tuteur...' : 'Select Guardian Account...'}
            </option>
            {guardians.map((g) => (
              <option key={g.id} value={g.id}>
                {g.displayName || g.email} ({g.id})
              </option>
            ))}
          </select>
          <select
            value={studentUid}
            onChange={(e) => setStudentUid(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          >
            <option value="">
              {language === 'fr' ? 'Sélectionner un Apprenant...' : 'Select Student Account...'}
            </option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName || s.email} ({s.id})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            placeholder={language === 'fr' ? 'Lien / Relation' : 'Relationship'}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <button
            type="submit"
            disabled={busy || !guardianUid || !studentUid}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-mono font-bold disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{language === 'fr' ? 'Lier Tuteur' : 'Link Guardian'}</span>
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'UID Tuteur' : 'Guardian UID'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'UID Apprenant' : 'Student UID'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Relation' : 'Relationship'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Consentement' : 'Consent'}</th>
                <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {guardianLinks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500">
                    {language === 'fr'
                      ? 'Aucun lien tuteur-apprenant enregistré.'
                      : 'No guardian-student links registered yet.'}
                  </td>
                </tr>
              ) : (
                guardianLinks.map((link) => (
                  <tr key={link.id}>
                    <td className="py-2 pr-3">{link.guardianId}</td>
                    <td className="py-2 pr-3">{link.studentId}</td>
                    <td className="py-2 pr-3">{link.relationship || 'Parent / Sponsor'}</td>
                    <td className="py-2 pr-3 font-bold uppercase">
                      <span
                        className={
                          link.consentStatus === 'granted'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : link.consentStatus === 'pending'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {link.consentStatus}
                      </span>
                    </td>
                    <td className="py-2 text-right space-x-2">
                      {link.consentStatus !== 'granted' && (
                        <button
                          onClick={() => handleToggleConsent(link, 'granted')}
                          className="text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                        >
                          {language === 'fr' ? 'Accorder' : 'Grant'}
                        </button>
                      )}
                      {link.consentStatus !== 'revoked' && (
                        <button
                          onClick={() => handleToggleConsent(link, 'revoked')}
                          className="text-amber-600 dark:text-amber-400 hover:underline font-bold"
                        >
                          {language === 'fr' ? 'Révoquer' : 'Revoke'}
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteLink(link)}
                        className="text-rose-600 dark:text-rose-400 hover:opacity-75 inline-flex items-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 8-Role RBAC Matrix & Access Probe (FR-13.7) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {language === 'fr'
            ? 'Matrice Moindre Privilège (8 Rôles) & Sonde de Route'
            : '8-Role Least-Privilege Matrix & Route Probe'}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center font-mono text-xs">
          <select
            value={probeRole}
            onChange={(e) => setProbeRole(e.target.value as UserRole)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {language === 'fr' ? 'Rôle' : 'Role'}: {r}
              </option>
            ))}
          </select>
          <select
            value={probeView}
            onChange={(e) => setProbeView(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {['dashboard', 'labs', 'tutor', 'teach', 'lab_ops', 'org', 'guardian', 'admin', 'admin_rbac', 'admin_settings'].map(
              (v) => (
                <option key={v} value={v}>
                  Route: /{v.replace('_', '/')}
                </option>
              )
            )}
          </select>
          <div
            className={`px-3 py-2 rounded-lg border font-bold flex items-center gap-2 ${
              probePermitted
                ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {probePermitted
                ? language === 'fr'
                  ? 'AUTORISÉ par RouteGuard & Politique'
                  : 'ALLOWED by RouteGuard & Policy'
                : language === 'fr'
                ? 'REFUSÉ — Redirigé vers le Portail Accueil'
                : 'DENIED — Redirected to Home Portal'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
