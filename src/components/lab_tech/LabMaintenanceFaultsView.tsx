import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { auth } from '../../lib/firebase';
import { RoleSubNav } from '../common/RoleSubNav';
import { LAB_OPS_NAV_TABS } from './labOpsNav';
import {
  EquipmentAssetRecord,
  firestoreService,
  MaintenanceLogRecord,
  SpareInventoryItemRecord,
} from '../../services/firestoreService';

interface LabMaintenanceFaultsViewProps {
  mode: 'maintenance' | 'faults';
}

export const LabMaintenanceFaultsView: React.FC<LabMaintenanceFaultsViewProps> = ({
  mode,
}) => {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { isOnline, enqueueLabMaintenanceLog, enqueueLabEquipmentUpdate } = useOffline();

  const [logs, setLogs] = useState<MaintenanceLogRecord[]>([]);
  const [assets, setAssets] = useState<EquipmentAssetRecord[]>([]);
  const [spares, setSpares] = useState<SpareInventoryItemRecord[]>([]);
  const [spareDrafts, setSpareDrafts] = useState<Record<string, { spareId: string; qty: number }>>({});
  const [severityFilter, setSeverityFilter] = useState<
    'all' | 'critical' | 'high' | 'medium' | 'low'
  >('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'open' | 'investigating' | 'resolved'
  >(mode === 'faults' ? 'open' : 'all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLiveSync, setIsLiveSync] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // Create Log Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [formAssetId, setFormAssetId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formSeverity, setFormSeverity] =
    useState<MaintenanceLogRecord['severity']>('medium');
  const [formNotes, setFormNotes] = useState('');
  const [formCost, setFormCost] = useState('0');

  const loadData = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [logsRes, assetsRes, sparesRes] = await Promise.all([
        firestoreService.listMaintenanceLogs(),
        firestoreService.listEquipmentAssets(),
        firestoreService.listSparesInventory().catch(() => [] as SpareInventoryItemRecord[]),
      ]);
      setLogs(logsRes);
      setAssets(assetsRes);
      setSpares(sparesRes);
      if (assetsRes.length > 0 && !formAssetId) {
        setFormAssetId(assetsRes[0].id);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch maintenance and fault telemetry from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [formAssetId, isOnline]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isOnline || user?.isDemoPersona || !auth.currentUser) {
      setIsLiveSync(false);
      return;
    }
    setIsLiveSync(true);
    const unsubLogs = firestoreService.subscribeMaintenanceLogs(
      (list) => {
        setLogs(list);
        setLoading(false);
      },
      () => {}
    );
    const unsubAssets = firestoreService.subscribeEquipmentAssets(
      (list) => setAssets(list),
      () => {}
    );
    return () => {
      unsubLogs();
      unsubAssets();
    };
  }, [isOnline, user?.isDemoPersona]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && log.status !== statusFilter) return false;
      return true;
    });
  }, [logs, severityFilter, statusFilter]);

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    const targetAsset = assets.find((a) => a.id === formAssetId);
    const assetId = formAssetId.trim() || 'GENERAL-LAB';
    const payload = {
      id: `maint-${Date.now().toString(36)}`,
      assetId,
      assetTag: targetAsset?.assetTag || assetId,
      title: formTitle.trim(),
      severity: formSeverity,
      status: (mode === 'faults' ? 'open' : 'investigating') as MaintenanceLogRecord['status'],
      technicianId: user?.id || 'lab_tech',
      notes: formNotes.trim() || undefined,
      cost: Math.max(0, Number(formCost) || 0),
      updatedBy: user?.id || 'lab_tech',
    };

    try {
      const saved = isOnline
        ? await firestoreService.saveMaintenanceLog(payload)
        : { ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      setLogs((prev) => [saved, ...prev]);
      await enqueueLabMaintenanceLog({
        logId: saved.id,
        assetId: saved.assetId,
        title: saved.title,
        severity: saved.severity,
        status: saved.status,
      });
      if (mode === 'faults' && isOnline && auth.currentUser && user?.id) {
        void firestoreService
          .createUserNotification({
            recipientUid: user.id,
            recipientRole: 'lab_tech',
            category: 'fault',
            titleEn: `New Fault Ticket: ${saved.assetTag || saved.assetId}`,
            titleFr: `Nouveau Ticket Panne : ${saved.assetTag || saved.assetId}`,
            bodyEn: saved.title,
            bodyFr: saved.title,
            targetPath: '/lab-ops/faults',
            createdBy: user.id,
          })
          .catch(() => {});
      }
      setBanner(
        language === 'fr'
          ? `Enregistré (${mode === 'faults' ? 'ticket panne' : 'maintenance'}) : ${saved.title}`
          : `Logged ${mode === 'faults' ? 'fault ticket' : 'maintenance entry'}: ${saved.title}`
      );
      setFormTitle('');
      setFormNotes('');
      setModalOpen(false);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to save maintenance log.');
    }
  };

  const handleAdvanceStatus = async (
    log: MaintenanceLogRecord,
    nextStatus: MaintenanceLogRecord['status']
  ) => {
    const notes = (noteDrafts[log.id] ?? log.notes ?? '').trim();
    const spareSel = spareDrafts[log.id];
    const selectedSpare =
      nextStatus === 'resolved' && spareSel?.spareId
        ? spares.find((s) => s.id === spareSel.spareId)
        : undefined;
    const consumeQty =
      selectedSpare && spareSel ? Math.max(1, Math.min(selectedSpare.quantity || 1, spareSel.qty || 1)) : 0;
    const unitPriceUsd = selectedSpare?.unitPrice
      ? Number(String(selectedSpare.unitPrice).replace(/[^0-9.]/g, '')) || 0
      : 0;
    const addedCost = consumeQty > 0 ? Math.round(unitPriceUsd * consumeQty * 100) / 100 : 0;
    const nextSparesUsed =
      selectedSpare && consumeQty > 0
        ? [
            ...(log.sparesUsed || []),
            {
              sku: selectedSpare.sku,
              name: selectedSpare.name,
              qty: consumeQty,
              ...(unitPriceUsd > 0 ? { unitPriceUsd } : {}),
            },
          ].slice(0, 10)
        : log.sparesUsed;

    try {
      const saved = isOnline
        ? await firestoreService.saveMaintenanceLog({
            ...log,
            status: nextStatus,
            notes: notes || undefined,
            cost: Math.round(((log.cost || 0) + addedCost) * 100) / 100,
            ...(nextSparesUsed ? { sparesUsed: nextSparesUsed } : {}),
            updatedBy: user?.id || 'lab_tech',
          })
        : {
            ...log,
            status: nextStatus,
            notes,
            cost: (log.cost || 0) + addedCost,
            ...(nextSparesUsed ? { sparesUsed: nextSparesUsed } : {}),
            updatedAt: new Date().toISOString(),
          };

      setLogs((prev) => prev.map((row) => (row.id === saved.id ? saved : row)));

      if (selectedSpare && consumeQty > 0 && isOnline) {
        const nextQty = Math.max(0, selectedSpare.quantity - consumeQty);
        const lowTrigger = selectedSpare.lowStockTrigger ?? 5;
        const nextSpareStatus: SpareInventoryItemRecord['status'] =
          nextQty === 0 ? 'CRITICAL' : nextQty <= lowTrigger ? 'LOW STOCK' : 'HEALTHY';
        const updatedSpare = await firestoreService.saveSpareInventoryItem({
          ...selectedSpare,
          quantity: nextQty,
          status: nextSpareStatus,
          updatedBy: user?.id || 'lab_tech',
        });
        setSpares((prev) => prev.map((s) => (s.id === updatedSpare.id ? updatedSpare : s)));
      }

      await enqueueLabMaintenanceLog({
        logId: saved.id,
        assetId: saved.assetId,
        title: saved.title,
        severity: saved.severity,
        status: nextStatus,
      });

      if (nextStatus === 'resolved') {
        const asset = assets.find((a) => a.id === log.assetId);
        if (asset && asset.status !== 'online') {
          const restored = {
            ...asset,
            status: 'online' as const,
            healthPercent: 100,
            updatedBy: user?.id || 'lab_tech',
          };
          if (isOnline) {
            await firestoreService.saveEquipmentAsset(restored);
          }
          setAssets((prev) => prev.map((a) => (a.id === restored.id ? restored : a)));
          await enqueueLabEquipmentUpdate({
            assetId: asset.id,
            assetName: asset.name,
            status: 'online',
            bay: asset.bay,
          });
        }
      }

      setBanner(
        selectedSpare && consumeQty > 0
          ? `Resolved "${log.title}" and consumed ${consumeQty}× ${selectedSpare.sku}.`
          : `Updated ticket "${log.title}" to ${nextStatus.toUpperCase()}.`
      );
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to update ticket status.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-medium bg-amber-950/60 border border-amber-500/40 text-amber-400">
                {mode === 'faults' ? (
                  <AlertOctagon className="w-3.5 h-3.5" />
                ) : (
                  <CalendarClock className="w-3.5 h-3.5" />
                )}
                <span>
                  {mode === 'faults'
                    ? language === 'fr'
                      ? 'TRIAGE ACTIF DES PANNES MATÉRIELLES'
                      : 'ACTIVE HARDWARE FAULT TRIAGE'
                    : language === 'fr'
                    ? 'MAINTENANCE PRÉVENTIVE & CALIBRATION'
                    : 'PREVENTIVE MAINTENANCE & CALIBRATION LOGS'}
                </span>
              </div>
              {isLiveSync && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
                  <span>{t('portal.liveFeed')}</span>
                </div>
              )}
            </div>
            <h1 className="text-3xl font-black text-white tracking-tight">
              {mode === 'faults'
                ? language === 'fr'
                  ? 'Console de Triage des Pannes Matérielles'
                  : 'Hardware Fault Triage Console'
                : language === 'fr'
                ? 'Calendrier & Journaux de Maintenance Préventive'
                : 'Preventive Maintenance Schedule & Logs'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              {mode === 'faults'
                ? language === 'fr'
                  ? 'Triez les pannes ouvertes des bancs, consignez les diagnostics et remettez en service.'
                  : 'Triage open bench faults, record technician diagnostics, and restore benches to online service.'
                : language === 'fr'
                ? 'Enregistrez les mises à jour firmware, calibrations thermiques et contrôles onduleurs.'
                : 'Log scheduled firmware upgrades, thermistor calibrations, and rack UPS preventive checks.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold font-mono text-xs flex items-center gap-1.5 self-start"
          >
            <Plus className="w-4 h-4" />
            <span>
              {mode === 'faults'
                ? language === 'fr'
                  ? 'Signaler une Panne'
                  : 'Log Hardware Fault'
                : language === 'fr'
                ? 'Ajouter Tâche Maintenance'
                : 'Log Maintenance Task'}
            </span>
          </button>
        </div>

        <RoleSubNav
          tabs={LAB_OPS_NAV_TABS}
          activeView={mode === 'faults' ? 'lab_ops_faults' : 'lab_ops_maintenance'}
          rightSlot={
            <button
              type="button"
              onClick={() => void loadData()}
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
              onClick={() => void loadData()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              Retry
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
              Dismiss
            </button>
          </div>
        )}

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 font-mono text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'open', 'investigating', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg border uppercase text-[10px] font-bold transition ${
                    statusFilter === st
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'critical', 'high', 'medium', 'low'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-2.5 py-1 rounded-lg border uppercase text-[10px] transition ${
                    severityFilter === sev
                      ? 'bg-slate-800 text-white border-slate-600 font-bold'
                      : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-white'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((r) => (
                <div
                  key={r}
                  className="h-24 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3">
              <div className="text-white font-bold text-sm">
                {mode === 'faults'
                  ? language === 'fr'
                    ? 'Aucun Ticket de Panne Correspondant'
                    : 'No Matching Fault Tickets'
                  : language === 'fr'
                  ? 'Aucun Journal de Maintenance Trouvé'
                  : 'No Maintenance Logs Found'}
              </div>
              <p className="text-slate-400 font-sans text-xs max-w-md mx-auto">
                {language === 'fr'
                  ? 'Consignez les inspections matérielles, calibrations préventives ou pannes de banc pour une traçabilité complète.'
                  : 'Record hardware inspections, preventive calibration checks, or bench fault reports to maintain complete auditability.'}
              </p>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
              >
                {mode === 'faults'
                  ? language === 'fr'
                    ? 'Créer Premier Ticket'
                    : 'Log First Fault Ticket'
                  : language === 'fr'
                  ? 'Ajouter Intervention'
                  : 'Log Maintenance Check'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-white font-bold text-sm">{log.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                            log.severity === 'critical' || log.severity === 'high'
                              ? 'bg-rose-950 text-rose-400 border-rose-500/30'
                              : 'bg-amber-950 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {log.severity}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        {language === 'fr' ? 'Équipement' : 'Asset'}:{' '}
                        <span className="text-cyan-400">{log.assetTag || log.assetId}</span>{' '}
                        {typeof log.cost === 'number' && log.cost > 0
                          ? `• ${language === 'fr' ? 'Coût Pièces' : 'Parts Cost'}: $${log.cost.toFixed(2)}`
                          : ''}{' '}
                        • {language === 'fr' ? 'Mis à jour' : 'Updated'}:{' '}
                        {log.updatedAt
                          ? new Date(log.updatedAt).toLocaleString()
                          : language === 'fr'
                          ? 'Récent'
                          : 'Recent'}
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded text-[10px] uppercase font-bold border ${
                        log.status === 'resolved'
                          ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                          : log.status === 'investigating'
                          ? 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                          : 'bg-rose-950 text-rose-300 border-rose-500/30'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>

                  {Array.isArray(log.sparesUsed) && log.sparesUsed.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {log.sparesUsed.map((sp, idx) => (
                        <span
                          key={`${sp.sku}-${idx}`}
                          className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-cyan-300"
                        >
                          {sp.qty}× {sp.sku} ({sp.name})
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col gap-3 pt-2 border-t border-slate-900">
                    {log.status !== 'resolved' && spares.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] uppercase text-slate-400">
                          {t('labSchedule.sparesUsedLabel')}:
                        </span>
                        <select
                          value={spareDrafts[log.id]?.spareId || ''}
                          onChange={(e) =>
                            setSpareDrafts((prev) => ({
                              ...prev,
                              [log.id]: {
                                spareId: e.target.value,
                                qty: prev[log.id]?.qty || 1,
                              },
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 text-[11px]"
                        >
                          <option value="">No spare part consumed</option>
                          {spares
                            .filter((s) => s.quantity > 0)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.sku} — {s.name} ({s.quantity} in stock)
                              </option>
                            ))}
                        </select>
                        {spareDrafts[log.id]?.spareId && (
                          <input
                            type="number"
                            min={1}
                            max={
                              spares.find((s) => s.id === spareDrafts[log.id]?.spareId)?.quantity || 1
                            }
                            value={spareDrafts[log.id]?.qty || 1}
                            onChange={(e) =>
                              setSpareDrafts((prev) => ({
                                ...prev,
                                [log.id]: {
                                  spareId: prev[log.id]?.spareId || '',
                                  qty: Math.max(1, Number(e.target.value) || 1),
                                },
                              }))
                            }
                            className="w-16 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-white text-[11px] tabular-nums"
                          />
                        )}
                      </div>
                    )}

                    <div className="flex flex-col md:flex-row gap-3">
                      <input
                        type="text"
                        value={noteDrafts[log.id] ?? log.notes ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [log.id]: e.target.value }))
                        }
                        placeholder={
                          language === 'fr'
                            ? 'Notes technicien d’inspection ou résolution...'
                            : 'Add technician resolution or inspection notes...'
                        }
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 font-sans text-xs focus:outline-none focus:border-cyan-500"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        {log.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => void handleAdvanceStatus(log, 'investigating')}
                            className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                          >
                            {language === 'fr' ? 'Diagnostiquer' : 'Investigate'}
                          </button>
                        )}
                        {log.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => void handleAdvanceStatus(log, 'resolved')}
                            className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
                          >
                            {language === 'fr' ? 'Marquer Résolu ✓' : 'Mark Resolved ✓'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 font-mono text-xs space-y-4">
            <h3 className="text-lg font-bold text-white">
              {mode === 'faults' ? 'Log Hardware Fault Ticket' : 'Log Maintenance Check'}
            </h3>
            <form onSubmit={handleCreateLog} className="space-y-3">
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Target Asset / Bench
                </label>
                {assets.length > 0 ? (
                  <select
                    value={formAssetId}
                    onChange={(e) => setFormAssetId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    {assets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.assetTag} — {a.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    placeholder="BENCH-A01"
                    value={formAssetId}
                    onChange={(e) => setFormAssetId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                )}
              </div>

              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Summary Title
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    mode === 'faults'
                      ? 'PSU +12V rail voltage sag under load'
                      : 'Quarterly thermal paste & UPS battery check'
                  }
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Severity
                  </label>
                  <select
                    value={formSeverity}
                    onChange={(e) =>
                      setFormSeverity(e.target.value as MaintenanceLogRecord['severity'])
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                    <option value="critical">critical</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Parts Cost (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Technician Notes
                </label>
                <textarea
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Observations, parts replaced, or bench serial numbers..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-sans"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
