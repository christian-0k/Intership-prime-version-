import React, { useEffect, useState } from 'react';
import {
  Download,
  FileWarning,
  Lock,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { UserProfile } from '../../types/auth';
import {
  DataRequestRecord,
  GuardianVisibleSection,
  PlatformSettings,
} from '../../types/governance';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import {
  adminGovernanceService,
  downloadTextFile,
} from '../../services/adminGovernanceService';
import { useLanguage } from '../../context/LanguageContext';

interface Props {
  currentUser: UserProfile | null;
  dataRequests: DataRequestRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const GUARDIAN_SECTIONS: Array<{ id: GuardianVisibleSection; labelEn: string; labelFr: string }> = [
  { id: 'attendance', labelEn: 'Attendance Ledger', labelFr: 'Registre des Présences' },
  { id: 'grades', labelEn: 'Academic Grades', labelFr: 'Notes Académiques' },
  { id: 'certificates', labelEn: 'Certificates', labelFr: 'Certificats' },
  { id: 'fees', labelEn: 'Sponsor Fees & Invoices', labelFr: 'Frais & Factures Sponsor' },
];

export const SecurityAndPrivacyPanel: React.FC<Props> = ({
  currentUser,
  dataRequests,
  onRefresh,
  onNotify,
}) => {
  const { language } = useLanguage();
  const { settings, applySettingsUpdate } = usePlatformConfig();
  const [draft, setDraft] = useState<PlatformSettings>(settings);
  const [busy, setBusy] = useState(false);

  // Data Subject Request form state
  const [dsrUid, setDsrUid] = useState('usr-student-01');
  const [dsrEmail, setDsrEmail] = useState('');
  const [dsrType, setDsrType] = useState<'export' | 'erasure'>('export');
  const [dsrNotes, setDsrNotes] = useState('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const isSysAdmin = currentUser?.role === 'system_admin';

  const toggleGuardianSection = (sec: GuardianVisibleSection) => {
    setDraft((prev) => {
      const exists = prev.guardianAllowedSections.includes(sec);
      const next = exists
        ? prev.guardianAllowedSections.filter((s) => s !== sec)
        : [...prev.guardianAllowedSections, sec];
      return {
        ...prev,
        guardianAllowedSections: next.length ? next : ['grades'],
      };
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await adminGovernanceService.saveSettings(currentUser, draft);
      applySettingsUpdate(saved);
      onNotify('Security, AI kill-switches, guardian privacy, and retention policies saved live.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings', true);
    } finally {
      setBusy(false);
    }
  };

  const handleResetSettings = async () => {
    setBusy(true);
    try {
      const reset = await adminGovernanceService.resetSettings(currentUser);
      applySettingsUpdate(reset);
      setDraft(reset);
      onNotify('Platform security & AI settings restored to safe defaults.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reset settings', true);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDataRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dsrUid.trim()) return;
    setBusy(true);
    try {
      const created = await adminGovernanceService.createDataRequest(currentUser, {
        subjectUid: dsrUid.trim(),
        subjectEmail: dsrEmail.trim() || undefined,
        requestType: dsrType,
        notes: dsrNotes.trim() || undefined,
      });
      setDsrNotes('');
      onNotify(`Registered 30-day SLA ${created.requestType} request (${created.id}).`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create data request', true);
    } finally {
      setBusy(false);
    }
  };

  const handleExportPortableBundle = async (req: DataRequestRecord) => {
    setBusy(true);
    try {
      const bundle = await adminGovernanceService.exportPortableSubjectBundle(
        currentUser,
        req.id,
        req.subjectUid
      );
      downloadTextFile(
        `netmentor-subject-export-${req.subjectUid}.json`,
        JSON.stringify(bundle, null, 2)
      );
      await adminGovernanceService.updateDataRequest(currentUser, req.id, {
        status: 'fulfilled',
        notes: 'Portable JSON archive generated & downloaded.',
      });
      onNotify(`Exported portable JSON bundle for ${req.subjectUid} and marked request fulfilled.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Portable export failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateRequestStatus = async (req: DataRequestRecord, status: DataRequestRecord['status']) => {
    setBusy(true);
    try {
      await adminGovernanceService.updateDataRequest(currentUser, req.id, { status });
      onNotify(`Data request ${req.id} updated to ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRequest = async (req: DataRequestRecord) => {
    setBusy(true);
    try {
      await adminGovernanceService.deleteDataRequest(currentUser, req.id);
      onNotify(`Removed data request ${req.id}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Platform Security & Policy Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>
                {language === 'fr'
                  ? 'Contrôles Sécurité, Passerelle IA & Confidentialité'
                  : 'Security, AI Gateway & Privacy Policy Controls'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {language === 'fr' ? 'Dernière sauvegarde' : 'Last saved'}:{' '}
              {new Date(settings.updatedAt).toLocaleString()} {language === 'fr' ? 'par' : 'by'} {settings.updatedBy}
            </p>
          </div>
          {isSysAdmin && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetSettings}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'fr' ? 'Réinitialiser' : 'Reset Defaults'}</span>
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{language === 'fr' ? 'Enregistrer Politiques' : 'Save Live Policies'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Auth & Maintenance */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-mono font-bold uppercase text-slate-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Sessions & Auth Personnel' : 'Session & Staff Auth'}</span>
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                {language === 'fr'
                  ? "Délai d'inactivité session (minutes, 5–1440)"
                  : 'Idle Session Timeout (minutes, 5–1440)'}
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                disabled={!isSysAdmin}
                value={draft.sessionTimeoutMinutes}
                onChange={(e) =>
                  setDraft({ ...draft, sessionTimeoutMinutes: Number(e.target.value) || 60 })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
              />
            </div>
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
              <span>{language === 'fr' ? 'Exiger posture 2FA Personnel' : 'Enforce Staff 2FA Posture'}</span>
              <input
                type="checkbox"
                disabled={!isSysAdmin}
                checked={draft.requireStaff2FA}
                onChange={(e) => setDraft({ ...draft, requireStaff2FA: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer text-amber-700 dark:text-amber-300 font-semibold">
              <span>{language === 'fr' ? 'Mode Maintenance Globale' : 'Global Maintenance Mode'}</span>
              <input
                type="checkbox"
                disabled={!isSysAdmin}
                checked={draft.maintenanceMode}
                onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })}
              />
            </label>
          </div>

          {/* AI Kill-Switches & Rate Limiting */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-mono font-bold uppercase text-slate-500">
              {language === 'fr' ? 'Passerelle IA & Quotas' : 'AI Gateway & Rate Quotas'}
            </div>
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
              <span>{language === 'fr' ? 'Tuteur IA Socratique Actif' : 'AI Socratic Tutor Enabled'}</span>
              <input
                type="checkbox"
                disabled={!isSysAdmin}
                checked={draft.aiTutorEnabled}
                onChange={(e) => setDraft({ ...draft, aiTutorEnabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
              <span>{language === 'fr' ? 'Chatbot Copilote Actif' : 'Live Copilot Chatbot Enabled'}</span>
              <input
                type="checkbox"
                disabled={!isSysAdmin}
                checked={draft.liveChatbotEnabled}
                onChange={(e) => setDraft({ ...draft, liveChatbotEnabled: e.target.checked })}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  {language === 'fr' ? 'Max Req / Fenêtre' : 'Max Req / Window'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  disabled={!isSysAdmin}
                  value={draft.aiMaxRequestsPerWindow}
                  onChange={(e) =>
                    setDraft({ ...draft, aiMaxRequestsPerWindow: Number(e.target.value) || 20 })
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  {language === 'fr' ? 'Fenêtre (Minutes)' : 'Window (Minutes)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  disabled={!isSysAdmin}
                  value={draft.aiRateWindowMinutes}
                  onChange={(e) =>
                    setDraft({ ...draft, aiRateWindowMinutes: Number(e.target.value) || 1 })
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Guardian Privacy & Visibility Governance */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-mono font-bold uppercase text-slate-500">
              {language === 'fr' ? 'Matrice Visibilité Tuteur' : 'Guardian Visibility Matrix'}
            </div>
            <div className="space-y-1.5">
              {GUARDIAN_SECTIONS.map((sec) => (
                <label key={sec.id} className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span>{language === 'fr' ? sec.labelFr : sec.labelEn}</span>
                  <input
                    type="checkbox"
                    disabled={!isSysAdmin}
                    checked={draft.guardianAllowedSections.includes(sec.id)}
                    onChange={() => toggleGuardianSection(sec.id)}
                  />
                </label>
              ))}
            </div>
            <label className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-slate-200 dark:border-slate-800 cursor-pointer">
              <span>{language === 'fr' ? 'Exiger Consentement Étudiant Majeur' : 'Enforce Adult Student Consent'}</span>
              <input
                type="checkbox"
                disabled={!isSysAdmin}
                checked={draft.enforceAdultStudentConsent}
                onChange={(e) =>
                  setDraft({ ...draft, enforceAdultStudentConsent: e.target.checked })
                }
              />
            </label>
          </div>
        </div>

        {/* Bilingual Maintenance Banner & Data Retention Days */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-mono font-bold uppercase text-slate-500">
              {language === 'fr' ? 'Message Bandeau Maintenance (EN / FR)' : 'Maintenance Banner Copy (EN / FR)'}
            </div>
            <input
              type="text"
              disabled={!isSysAdmin}
              value={draft.maintenanceMessageEn}
              onChange={(e) => setDraft({ ...draft, maintenanceMessageEn: e.target.value })}
              placeholder={language === 'fr' ? 'Message maintenance en anglais' : 'English maintenance message'}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              disabled={!isSysAdmin}
              value={draft.maintenanceMessageFr}
              onChange={(e) => setDraft({ ...draft, maintenanceMessageFr: e.target.value })}
              placeholder={language === 'fr' ? 'Message maintenance en français' : 'French maintenance message'}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-mono font-bold uppercase text-slate-500">
              {language === 'fr' ? 'Durées de Rétention (Jours — PRD §7.4 & §7.7)' : 'Retention Windows (Days — PRD §7.4 & §7.7)'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <label className="block text-[11px] text-slate-500">
                  {language === 'fr' ? 'Dossiers' : 'Student Records'}
                </label>
                <input
                  type="number"
                  min={30}
                  disabled={!isSysAdmin}
                  value={draft.retentionDays.studentRecords}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      retentionDays: {
                        ...draft.retentionDays,
                        studentRecords: Number(e.target.value) || 1825,
                      },
                    })
                  }
                  className="w-full px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">
                  {language === 'fr' ? 'Logs IA' : 'AI Chat Logs'}
                </label>
                <input
                  type="number"
                  min={7}
                  disabled={!isSysAdmin}
                  value={draft.retentionDays.aiChatLogs}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      retentionDays: {
                        ...draft.retentionDays,
                        aiChatLogs: Number(e.target.value) || 90,
                      },
                    })
                  }
                  className="w-full px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">
                  {language === 'fr' ? 'Essais Labo' : 'Lab Attempts'}
                </label>
                <input
                  type="number"
                  min={30}
                  disabled={!isSysAdmin}
                  value={draft.retentionDays.labAttempts}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      retentionDays: {
                        ...draft.retentionDays,
                        labAttempts: Number(e.target.value) || 365,
                      },
                    })
                  }
                  className="w-full px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">
                  {language === 'fr' ? 'Vues Vidéo' : 'Video Watch'}
                </label>
                <input
                  type="number"
                  min={14}
                  disabled={!isSysAdmin}
                  value={draft.retentionDays.videoWatchData}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      retentionDays: {
                        ...draft.retentionDays,
                        videoWatchData: Number(e.target.value) || 180,
                      },
                    })
                  }
                  className="w-full px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* 30-Day Data Subject Requests (Access / Export / Erasure) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileWarning className="w-4 h-4 text-amber-500" />
            <span>
              {language === 'fr'
                ? 'Confidentialité & Demandes RGPD (SLA 30 Jours — PRD §7.7)'
                : 'Privacy & Data Subject Requests (30-Day SLA — PRD §7.7)'}
            </span>
          </h2>
          <p className="text-xs text-slate-500">
            {language === 'fr'
              ? 'Exécutez les exports JSON portables ou les demandes d’effacement/anonymisation dans le délai légal de 30 jours.'
              : 'Fulfil portable JSON access exports or formal account erasure / anonymization requests within the 30-day statutory window.'}
          </p>
        </div>

        <form onSubmit={handleCreateDataRequest} className="grid grid-cols-1 md:grid-cols-5 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <input
            type="text"
            required
            value={dsrUid}
            onChange={(e) => setDsrUid(e.target.value)}
            placeholder={language === 'fr' ? 'UID Concerné' : 'Subject User UID'}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          />
          <input
            type="email"
            value={dsrEmail}
            onChange={(e) => setDsrEmail(e.target.value)}
            placeholder={language === 'fr' ? 'E-mail (optionnel)' : 'Subject Email (optional)'}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <select
            value={dsrType}
            onChange={(e) => setDsrType(e.target.value as 'export' | 'erasure')}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          >
            <option value="export">{language === 'fr' ? 'Export JSON Portable' : 'Portable JSON Export'}</option>
            <option value="erasure">{language === 'fr' ? "Droit à l'Oubli / Effacement" : 'Right to Erasure'}</option>
          </select>
          <input
            type="text"
            value={dsrNotes}
            onChange={(e) => setDsrNotes(e.target.value)}
            placeholder={language === 'fr' ? 'Notes de vérification' : 'Verification notes'}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{language === 'fr' ? 'Enregistrer DSR' : 'Log DSR'}</span>
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'UID Sujet' : 'Subject UID'}</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Échéance SLA 30j' : '30-Day SLA Due'}</th>
                {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {dataRequests.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500">
                    {language === 'fr' ? 'Aucune demande RGPD active.' : 'No active data subject requests.'}
                  </td>
                </tr>
              ) : (
                dataRequests.map((req) => (
                  <tr key={req.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-bold">{req.subjectUid}</div>
                      {req.subjectEmail && <div className="text-[11px] text-slate-500">{req.subjectEmail}</div>}
                    </td>
                    <td className="py-2.5 pr-3 uppercase font-bold">{req.requestType}</td>
                    <td className="py-2.5 pr-3 uppercase font-bold">
                      <span
                        className={
                          req.status === 'fulfilled'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : req.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {req.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-500">
                      {new Date(req.slaDueAt).toLocaleDateString()}
                    </td>
                    {isSysAdmin && (
                      <td className="py-2.5 text-right space-x-2">
                        {req.requestType === 'export' && (
                          <button
                            onClick={() => handleExportPortableBundle(req)}
                            disabled={busy}
                            className="text-cyan-600 dark:text-cyan-400 hover:underline font-bold inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" /> {language === 'fr' ? 'Exporter JSON' : 'Export JSON'}
                          </button>
                        )}
                        {req.status !== 'fulfilled' && (
                          <button
                            onClick={() => handleUpdateRequestStatus(req, 'fulfilled')}
                            disabled={busy}
                            className="text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                          >
                            {language === 'fr' ? 'Marquer Traité' : 'Mark Fulfilled'}
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteRequest(req)}
                          disabled={busy}
                          className="text-rose-600 dark:text-rose-400 inline-flex items-center"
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
    </div>
  );
};
