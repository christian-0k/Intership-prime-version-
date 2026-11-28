import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { UserProfile } from '../../types/auth';
import {
  AiUsageLogRecord,
  MonitoringSummary,
  SystemAlertRecord,
} from '../../types/governance';
import { adminGovernanceService } from '../../services/adminGovernanceService';
import { useLanguage } from '../../context/LanguageContext';

interface Props {
  currentUser: UserProfile | null;
  summary: MonitoringSummary | null;
  alerts: SystemAlertRecord[];
  aiLogs: AiUsageLogRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const MonitoringAlertsPanel: React.FC<Props> = ({
  currentUser,
  summary,
  alerts,
  aiLogs,
  onRefresh,
  onNotify,
}) => {
  const { language } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [newSeverity, setNewSeverity] = useState<SystemAlertRecord['severity']>('high');
  const [newTarget, setNewTarget] = useState('platform');
  const [purgeDays, setPurgeDays] = useState(90);

  const isSysAdmin = currentUser?.role === 'system_admin';

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusy(true);
    try {
      await adminGovernanceService.createAlert(currentUser, {
        severity: newSeverity,
        category: 'security_incident',
        title: newTitle.trim(),
        detail: newDetail.trim() || 'Logged manually from System Admin Monitoring console.',
        target: newTarget.trim() || 'platform',
      });
      setNewTitle('');
      setNewDetail('');
      onNotify('Security alert created and dispatched to the governance queue.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create alert', true);
    } finally {
      setBusy(false);
    }
  };

  const handleAlertStatus = async (alertId: string, status: SystemAlertRecord['status']) => {
    setBusy(true);
    try {
      await adminGovernanceService.updateAlertStatus(currentUser, alertId, status);
      onNotify(`Alert ${alertId} marked as ${status}.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update alert', true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAlert = async (alertId: string) => {
    setBusy(true);
    try {
      await adminGovernanceService.deleteAlert(currentUser, alertId);
      onNotify(`Alert ${alertId} removed.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete alert', true);
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeAiLogs = async () => {
    setBusy(true);
    try {
      const purged = await adminGovernanceService.purgeAiUsageLogs(currentUser, purgeDays);
      onNotify(`Purged ${purged} AI usage telemetry records older than ${purgeDays} days.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to purge AI telemetry', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Health & Resource Probe */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 font-mono uppercase">
            <span>{language === 'fr' ? 'Santé API' : 'API Health'}</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary?.status === 'ok'
              ? language === 'fr'
                ? 'OPÉRATIONNEL'
                : 'HEALTHY'
              : language === 'fr'
              ? 'SONDE EN COURS'
              : 'PROBING'}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            {language === 'fr' ? 'Disponibilité' : 'Uptime'}: {summary?.uptimeSeconds ?? 0}s · RSS {summary?.memoryRssMb ?? 0} MB
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 font-mono uppercase">
            <span>{language === 'fr' ? 'Passerelle IA Gemini' : 'Gemini AI Gateway'}</span>
            <Cpu className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary?.settings?.aiTutorEnabled
              ? language === 'fr'
                ? 'ACTIF'
                : 'ENABLED'
              : language === 'fr'
              ? 'EN PAUSE'
              : 'PAUSED'}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            {language === 'fr' ? 'Clé' : 'Key'}:{' '}
            {summary?.geminiConfigured
              ? language === 'fr'
                ? 'Configurée'
                : 'Configured'
              : language === 'fr'
              ? 'Repli'
              : 'Fallback'}{' '}
            · Chatbot: {summary?.settings?.liveChatbotEnabled ? 'ON' : 'OFF'}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 font-mono uppercase">
            <span>{language === 'fr' ? 'Alertes Sécurité Ouvertes' : 'Open Security Alerts'}</span>
            <ShieldAlert className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {alerts.filter((a) => a.status === 'open').length}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            {language === 'fr'
              ? `Total suivi : ${alerts.length} alertes`
              : `Total tracked: ${alerts.length} alerts`}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 font-mono uppercase">
            <span>{language === 'fr' ? 'Annuaire & File SLA' : 'Directory & SLA Queue'}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary?.counts?.users ?? '—'} {language === 'fr' ? 'Comptes' : 'Users'}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
            {language === 'fr' ? 'Organisations' : 'Tenants'}: {summary?.counts?.orgTenants ?? '—'} ·{' '}
            {language === 'fr' ? 'Demandes RGPD' : 'DSR Queue'}: {summary?.counts?.pendingDataRequests ?? 0}
          </div>
        </div>
      </div>

      {/* Security Alerts Queue + Create Form */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {language === 'fr'
                ? 'Alertes Sécurité & Incidents en Direct'
                : 'Real-Time Security & Incident Alerts'}
            </h2>
            <p className="text-xs text-slate-500">
              {language === 'fr'
                ? 'Alertes automatiques sur élévations de privilèges, garde Min-2, suppressions, et journalisation manuelle.'
                : 'Automatic alerts from privilege escalations, Min-2 guard triggers, deletions, plus manual incident logging.'}
            </p>
          </div>
          <button
            onClick={onRefresh}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{language === 'fr' ? 'Actualiser la Sonde' : 'Refresh Probe'}</span>
          </button>
        </div>

        {isSysAdmin && (
          <form onSubmit={handleCreateAlert} className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <select
              value={newSeverity}
              onChange={(e) => setNewSeverity(e.target.value as SystemAlertRecord['severity'])}
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            >
              <option value="critical">CRITICAL</option>
              <option value="high">HIGH</option>
              <option value="medium">MEDIUM</option>
              <option value="low">LOW</option>
            </select>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={language === 'fr' ? "Titre de l'alerte (ex. Pic de connexions)" : 'Alert title (e.g. Suspicious login spike)'}
              className="md:col-span-4 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              value={newDetail}
              onChange={(e) => setNewDetail(e.target.value)}
              placeholder={language === 'fr' ? 'Détail incident ou note mitigation' : 'Incident detail or mitigation note'}
              className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              placeholder={language === 'fr' ? 'UID / service cible' : 'Target UID / service'}
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
            <button
              type="submit"
              disabled={busy || !newTitle.trim()}
              className="md:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Ajouter' : 'Add'}</span>
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'Gravité' : 'Severity'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Titre & Détail' : 'Title & Detail'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Acteur / Cible' : 'Actor / Target'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Horodatage' : 'Timestamp'}</th>
                {isSysAdmin && <th className="py-2 text-right">{language === 'fr' ? 'Actions' : 'Actions'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {alerts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 font-mono">
                    {language === 'fr' ? 'Aucune alerte sécurité enregistrée.' : 'No active security alerts recorded.'}
                  </td>
                </tr>
              ) : (
                alerts.map((alert) => (
                  <tr key={alert.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono font-bold uppercase">
                      <span
                        className={
                          alert.severity === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : alert.severity === 'high'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {alert.severity}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{alert.title}</div>
                      <div className="text-slate-500 line-clamp-2">{alert.detail}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      <div>{alert.actor}</div>
                      <div className="text-slate-400">{alert.target}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono uppercase text-[11px]">
                      <span
                        className={
                          alert.status === 'open'
                            ? 'text-rose-600 dark:text-rose-400 font-bold'
                            : alert.status === 'acknowledged'
                            ? 'text-amber-600 dark:text-amber-400 font-bold'
                            : 'text-emerald-600 dark:text-emerald-400 font-bold'
                        }
                      >
                        {alert.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] tabular-nums text-slate-500">
                      {new Date(alert.createdAt).toLocaleString()}
                    </td>
                    {isSysAdmin && (
                      <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                        {alert.status === 'open' && (
                          <button
                            onClick={() => handleAlertStatus(alert.id, 'acknowledged')}
                            disabled={busy}
                            className="text-amber-600 dark:text-amber-400 hover:underline font-mono font-bold"
                          >
                            {language === 'fr' ? 'Acquitter' : 'Acknowledge'}
                          </button>
                        )}
                        {alert.status !== 'resolved' && (
                          <button
                            onClick={() => handleAlertStatus(alert.id, 'resolved')}
                            disabled={busy}
                            className="text-emerald-600 dark:text-emerald-400 hover:underline font-mono font-bold"
                          >
                            {language === 'fr' ? 'Résoudre' : 'Resolve'}
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteAlert(alert.id)}
                          disabled={busy}
                          aria-label="Delete alert"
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

      {/* AI Tutor & Chatbot Telemetry + Retention Purge */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {language === 'fr' ? 'Télémétrie IA & Garde-Fous' : 'AI Telemetry & Guardrail Monitor'}
            </h2>
            <p className="text-xs text-slate-500">
              {language === 'fr'
                ? 'Télémétrie en direct du Tuteur IA Socratique, Analyseur CLI/Multimodal et Chatbot (isolée des dossiers SMS).'
                : 'Live request telemetry across Socratic AI Tutor, CLI Analyzer, and Copilot Chatbot (separated from SMS records).'}
            </p>
          </div>
          {isSysAdmin && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-mono text-slate-500">
                {language === 'fr' ? 'Plus vieux que (jours) :' : 'Older than (days):'}
              </label>
              <input
                type="number"
                min={0}
                max={3650}
                value={purgeDays}
                onChange={(e) => setPurgeDays(Number(e.target.value) || 0)}
                className="w-20 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
              />
              <button
                onClick={handlePurgeAiLogs}
                disabled={busy}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-mono font-bold hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{language === 'fr' ? 'Purger Journaux IA' : 'Purge AI Logs'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'Horodatage' : 'Timestamp'}</th>
                <th className="py-2 pr-3">Surface</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Acteur / Rôle' : 'Actor / Role'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Résultat' : 'Outcome'}</th>
                <th className="py-2 pr-3 text-right">{language === 'fr' ? 'Latence' : 'Latency'}</th>
                <th className="py-2 text-right">{language === 'fr' ? 'Car. (Entrée / Sortie)' : 'Chars (In / Out)'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {aiLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    {language === 'fr'
                      ? 'Aucun événement de télémétrie IA enregistré dans cette session.'
                      : 'No AI telemetry events recorded yet in this session.'}
                  </td>
                </tr>
              ) : (
                aiLogs.slice(0, 40).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 pr-3 tabular-nums text-slate-500">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2 pr-3 text-slate-900 dark:text-white">{log.surface}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                      {log.actorUid.slice(0, 14)} ({log.actorRole})
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={
                          log.status === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                            : log.status === 'guardrail_refusal' || log.status === 'disabled_by_policy'
                            ? 'text-amber-600 dark:text-amber-400 font-bold'
                            : 'text-rose-600 dark:text-rose-400 font-bold'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-slate-500">
                      {log.latencyMs} ms
                    </td>
                    <td className="py-2 text-right tabular-nums text-slate-500">
                      {log.promptChars} / {log.responseChars}
                    </td>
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
