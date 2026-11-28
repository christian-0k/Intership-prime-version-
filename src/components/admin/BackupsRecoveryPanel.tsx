import React, { useState } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileCheck2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { UserProfile } from '../../types/auth';
import {
  BackupSnapshotRecord,
  BackupVerificationReport,
  PlatformSettings,
} from '../../types/governance';
import {
  adminGovernanceService,
  downloadTextFile,
  RESTORABLE_COLLECTIONS,
} from '../../services/adminGovernanceService';
import { useLanguage } from '../../context/LanguageContext';

interface Props {
  currentUser: UserProfile | null;
  settings: PlatformSettings;
  snapshots: BackupSnapshotRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface ParsedBundle {
  schemaVersion?: string;
  exportedAt?: string;
  checksum?: string;
  collections: Record<string, Array<Record<string, unknown> & { id?: string }>>;
}

export const BackupsRecoveryPanel: React.FC<Props> = ({
  currentUser,
  settings,
  snapshots,
  onRefresh,
  onNotify,
}) => {
  const { language } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [loadedBundle, setLoadedBundle] = useState<ParsedBundle | null>(null);
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [verificationReport, setVerificationReport] = useState<BackupVerificationReport | null>(null);
  const [selectedCollections, setSelectedCollections] = useState<string[]>([...RESTORABLE_COLLECTIONS]);
  const [confirmRestoreText, setConfirmRestoreText] = useState('');

  const isSysAdmin = currentUser?.role === 'system_admin';

  const handleExportFullBackup = async () => {
    setBusy(true);
    try {
      const { snapshot, bundle } = await adminGovernanceService.exportFullBackup(currentUser);
      const filename = `netmentor-backup-${snapshot.id}.json`;
      downloadTextFile(filename, JSON.stringify(bundle, null, 2));
      setLoadedBundle(bundle);
      setRawJsonInput(JSON.stringify(bundle, null, 2));
      onNotify(
        `Backup ${snapshot.id} exported (${snapshot.totalRecords} records, checksum ${snapshot.checksum.slice(0, 18)}...).`
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup export failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRawJsonInput(text);
      const parsed = JSON.parse(text) as ParsedBundle;
      setLoadedBundle(parsed);
      setVerificationReport(null);
      onNotify(`Loaded backup file "${file.name}". Run Integrity Dry-Run before restoring.`);
    } catch {
      onNotify('Invalid JSON backup file selected.', true);
    }
  };

  const handleRunDryRunVerify = async (snapshotIdToMark?: string) => {
    setBusy(true);
    try {
      let targetBundle = loadedBundle;
      if (!targetBundle && rawJsonInput.trim()) {
        targetBundle = JSON.parse(rawJsonInput) as ParsedBundle;
        setLoadedBundle(targetBundle);
      }
      if (!targetBundle) {
        onNotify('Export or upload/paste a JSON backup bundle first.', true);
        setBusy(false);
        return;
      }
      const report = await adminGovernanceService.verifyBackupDryRun(
        currentUser,
        targetBundle,
        snapshotIdToMark
      );
      setVerificationReport(report);
      onNotify(
        report.valid
          ? `Dry-Run PASSED: ${report.totalRecords} records verified cleanly.`
          : `Dry-Run FAILED: ${report.errors.join('; ')}`,
        !report.valid
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Dry-run verification failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (!loadedBundle) {
      onNotify('No verified backup bundle loaded.', true);
      return;
    }
    if (confirmRestoreText.trim() !== 'RESTORE') {
      onNotify('Type RESTORE to confirm selective collection recovery.', true);
      return;
    }
    setBusy(true);
    try {
      const res = await adminGovernanceService.restoreBackupCollections(
        currentUser,
        loadedBundle,
        selectedCollections
      );
      setConfirmRestoreText('');
      onNotify(
        `Selective restore completed: ${res.restoredCount} documents across ${res.restoredCollections.join(', ')}.`
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSnapshot = async (snapId: string) => {
    setBusy(true);
    try {
      await adminGovernanceService.deleteBackupSnapshot(currentUser, snapId);
      onNotify(`Removed snapshot metadata ${snapId}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove snapshot', true);
    } finally {
      setBusy(false);
    }
  };

  const toggleCollection = (col: string) => {
    setSelectedCollections((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  return (
    <div className="space-y-6">
      {/* RPO / RTO SLA Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs font-mono uppercase text-slate-500">
            {language === 'fr' ? 'Objectifs Reprise (PRA)' : 'Disaster Recovery Targets'}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            RPO {settings.rpoHours}h / RTO {settings.rtoHours}h
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            {language === 'fr' ? 'Conformité Sauvegarde Quotidienne §7.3' : 'PRD §7.3 Daily Snapshot Compliance'}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs font-mono uppercase text-slate-500">
            {language === 'fr' ? 'Dernier Export Sauvegarde' : 'Last Backup Export'}
          </div>
          <div className="mt-2 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {snapshots[0]?.createdAt
              ? new Date(snapshots[0].createdAt).toLocaleString()
              : settings.lastBackupAt
              ? new Date(settings.lastBackupAt).toLocaleString()
              : language === 'fr'
              ? 'Pas encore exporté'
              : 'Not yet exported'}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            {language === 'fr' ? 'Instantanés archivés' : 'Snapshots stored'}: {snapshots.length}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono uppercase text-slate-500">
              {language === 'fr' ? 'Export JSON Complet' : 'Full JSON Snapshot'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {language === 'fr'
                ? 'Exporte toutes les collections avec empreinte SHA-256.'
                : 'Exports all collections + SHA-256 verification checksum.'}
            </div>
          </div>
          {isSysAdmin && (
            <button
              onClick={handleExportFullBackup}
              disabled={busy}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{language === 'fr' ? 'Exporter Sauvegarde' : 'Export Backup'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Snapshot Registry */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <DatabaseBackup className="w-4 h-4 text-cyan-500" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {language === 'fr' ? 'Registre des Sauvegardes' : 'Backup Snapshot Registry'}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'ID Instantané' : 'Snapshot ID'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Créé le' : 'Created'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Acteur' : 'Actor'}</th>
                <th className="py-2 pr-3 text-right">{language === 'fr' ? 'Enreg.' : 'Records'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Empreinte SHA-256' : 'SHA-256 Checksum'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {snapshots.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    {language === 'fr'
                      ? 'Aucun instantané créé. Cliquez sur « Exporter Sauvegarde » pour générer un fichier vérifié.'
                      : 'No backup snapshots created yet. Click “Export Backup” to generate a verified snapshot.'}
                  </td>
                </tr>
              ) : (
                snapshots.map((snap) => (
                  <tr key={snap.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-bold text-slate-900 dark:text-white">{snap.id}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-500">
                      {new Date(snap.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{snap.createdBy}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{snap.totalRecords}</td>
                    <td className="py-2.5 pr-3 text-[11px] text-slate-500">
                      {snap.checksum.slice(0, 26)}...
                    </td>
                    <td className="py-2.5 pr-3 uppercase font-bold">
                      <span
                        className={
                          snap.status === 'verified'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : snap.status === 'restored'
                            ? 'text-cyan-600 dark:text-cyan-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {snap.status}
                      </span>
                    </td>
                    {isSysAdmin && (
                      <td className="py-2.5 text-right space-x-2">
                        {loadedBundle && (
                          <button
                            onClick={() => handleRunDryRunVerify(snap.id)}
                            disabled={busy}
                            className="text-cyan-600 dark:text-cyan-400 hover:underline font-bold"
                          >
                            {language === 'fr' ? 'Marquer Vérifié' : 'Mark Verified'}
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteSnapshot(snap.id)}
                          disabled={busy}
                          aria-label="Delete snapshot"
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

      {/* Restore Dry-Run & Selective Collection Recovery */}
      {isSysAdmin && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'fr'
                  ? 'Simulation de Reprise & Restauration Sélective'
                  : 'Restore Integrity Dry-Run & Selective Collection Restore'}
              </h2>
              <p className="text-xs text-slate-500">
                {language === 'fr'
                  ? "Importez ou collez une sauvegarde JSON pour vérifier son intégrité SHA-256 sans risque avant d'écraser les collections."
                  : 'Upload or paste a JSON backup bundle to verify SHA-256 integrity non-destructively before restoring selected collections.'}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Charger Sauvegarde JSON' : 'Upload Backup JSON'}</span>
              <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <textarea
            value={rawJsonInput}
            onChange={(e) => {
              setRawJsonInput(e.target.value);
              setLoadedBundle(null);
            }}
            rows={5}
            placeholder={
              language === 'fr'
                ? 'Collez le JSON exporté { "checksum": "sha256:...", "collections": { ... } }'
                : 'Paste exported JSON bundle { "checksum": "sha256:...", "collections": { ... } }'
            }
            className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px]"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => handleRunDryRunVerify()}
              disabled={busy || (!loadedBundle && !rawJsonInput.trim())}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 text-white text-xs font-mono font-bold hover:bg-cyan-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>{language === 'fr' ? "Tester l'Intégrité (Dry-Run)" : 'Run Integrity Dry-Run'}</span>
            </button>

            {verificationReport && (
              <div
                className={`text-xs font-mono flex items-center gap-2 ${
                  verificationReport.valid
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {verificationReport.valid ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                <span>
                  {verificationReport.valid
                    ? language === 'fr'
                      ? `Empreinte Valide · ${verificationReport.totalRecords} documents prêts`
                      : `Checksum OK · ${verificationReport.totalRecords} documents ready`
                    : verificationReport.errors.join(' | ')}
                </span>
              </div>
            )}
          </div>

          {loadedBundle && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-mono font-bold uppercase text-slate-500">
                {language === 'fr'
                  ? 'Sélectionner les collections à restaurer (le registre system_audit_logs reste immuable)'
                  : 'Select Collections to Restore (system_audit_logs stays append-only)'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-xs font-mono">
                {RESTORABLE_COLLECTIONS.map((col: string) => {
                  const count = Array.isArray(loadedBundle.collections?.[col])
                    ? loadedBundle.collections[col].length
                    : 0;
                  return (
                    <label
                      key={col}
                      className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <input
                        type="checkbox"
                        checked={selectedCollections.includes(col)}
                        onChange={() => toggleCollection(col)}
                      />
                      <span className="truncate">
                        {col} ({count})
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <input
                  type="text"
                  value={confirmRestoreText}
                  onChange={(e) => setConfirmRestoreText(e.target.value)}
                  placeholder={language === 'fr' ? 'Tapez "RESTORE" pour exécuter' : 'Type "RESTORE" to execute'}
                  className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-slate-950 text-xs font-mono w-56"
                />
                <button
                  onClick={handleExecuteRestore}
                  disabled={busy || confirmRestoreText.trim() !== 'RESTORE' || !selectedCollections.length}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-mono font-bold hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{language === 'fr' ? 'Exécuter Restauration Sélective' : 'Execute Selective Restore'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
