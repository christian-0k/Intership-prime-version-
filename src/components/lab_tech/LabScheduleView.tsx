import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { RoleSubNav } from '../common/RoleSubNav';
import { LAB_OPS_NAV_TABS } from './labOpsNav';
import { LiveQrSessionPanel } from '../attendance/LiveQrSessionPanel';
import {
  CohortRecord,
  EquipmentAssetRecord,
  firestoreService,
  LabReservationRecord,
} from '../../services/firestoreService';
import { validateBayReservation } from '../../../shared/labReservations';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const LabScheduleView: React.FC = () => {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline } = useOffline();

  const [assets, setAssets] = useState<EquipmentAssetRecord[]>([]);
  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [reservations, setReservations] = useState<LabReservationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [bayOverride, setBayOverride] = useState('');
  const [cohortId, setCohortId] = useState('');
  const [purpose, setPurpose] = useState('CCNA Switch & OSPF Rack Practicum');

  const initialStart = useMemo(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return toLocalDateTimeInput(d);
  }, []);
  const initialEnd = useMemo(() => {
    const d = new Date(Date.now() + 150 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return toLocalDateTimeInput(d);
  }, []);

  const [startLocal, setStartLocal] = useState(initialStart);
  const [endLocal, setEndLocal] = useState(initialEnd);
  const [saving, setSaving] = useState(false);

  const loadScheduleData = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [assetsRes, cohortsRes, reservationsRes] = await Promise.all([
        firestoreService.listEquipmentAssets(),
        firestoreService.listCohorts().catch(() => [] as CohortRecord[]),
        firestoreService.listLabReservations().catch(() => [] as LabReservationRecord[]),
      ]);
      setAssets(assetsRes);
      setCohorts(cohortsRes);
      setReservations(reservationsRes);
      if (assetsRes.length > 0 && !selectedAssetId) {
        const firstHealthy =
          assetsRes.find((a) => a.status === 'online' || a.status === 'standby') || assetsRes[0];
        setSelectedAssetId(firstHealthy.id);
        setBayOverride(firstHealthy.bay || firstHealthy.rack || firstHealthy.assetTag);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to fetch lab bench reservations from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline, selectedAssetId]);

  useEffect(() => {
    void loadScheduleData();
  }, [loadScheduleData]);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId),
    [assets, selectedAssetId]
  );

  const bayOptions = useMemo(() => {
    const derived = Array.from(
      new Set(
        assets
          .map((a) => a.bay || a.rack || a.assetTag)
          .filter((val): val is string => Boolean(val && val.trim()))
      )
    );
    return derived.length > 0 ? derived : ['Bench A-01', 'Bench A-02', 'Bench B-01', 'Bench C-04'];
  }, [assets]);

  const cohortSelectOptions = useMemo(
    () =>
      cohorts.length > 0
        ? cohorts.map((c) => ({ id: c.code || c.id, label: `${c.code} · ${c.name}` }))
        : undefined,
    [cohorts]
  );

  const handleSelectAsset = (nextId: string) => {
    setSelectedAssetId(nextId);
    const asset = assets.find((a) => a.id === nextId);
    if (asset) {
      setBayOverride(asset.bay || asset.rack || asset.assetTag);
    }
  };

  const validation = useMemo(() => {
    const startIso = startLocal ? new Date(startLocal).toISOString() : '';
    const endIso = endLocal ? new Date(endLocal).toISOString() : '';
    return validateBayReservation({
      candidate: {
        assetId: selectedAssetId,
        bay: bayOverride || selectedAsset?.bay || selectedAsset?.assetTag || '',
        purpose,
        startIso,
        endIso,
      },
      asset: selectedAsset
        ? {
            id: selectedAsset.id,
            assetTag: selectedAsset.assetTag,
            name: selectedAsset.name,
            bay: selectedAsset.bay || selectedAsset.rack,
            status: selectedAsset.status,
          }
        : undefined,
      existingReservations: reservations,
    });
  }, [bayOverride, endLocal, purpose, reservations, selectedAsset, selectedAssetId, startLocal]);

  const handleBookSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid || !selectedAsset || !user) return;
    setSaving(true);
    setBanner(null);
    try {
      const cohort = cohorts.find((c) => c.id === cohortId);
      const saved = await firestoreService.saveLabReservation({
        assetId: selectedAsset.id,
        assetTag: selectedAsset.assetTag,
        bay: bayOverride.trim() || selectedAsset.bay || selectedAsset.assetTag,
        cohortId: cohort?.id,
        cohortName: cohort ? `${cohort.code} — ${cohort.name}` : undefined,
        reservedByUid: user.id,
        reservedByName: user.name || user.email || 'Lab Technician',
        purpose: purpose.trim(),
        startIso: new Date(startLocal).toISOString(),
        endIso: new Date(endLocal).toISOString(),
        status: 'scheduled',
      });
      setReservations((prev) =>
        [...prev, saved].sort(
          (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime()
        )
      );
      setBanner(`Reserved ${saved.assetTag} (${saved.bay}) for "${saved.purpose}".`);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to save bench reservation.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async (
    row: LabReservationRecord,
    status: LabReservationRecord['status']
  ) => {
    if (!isOnline) return;
    try {
      const updated = await firestoreService.saveLabReservation({ ...row, status });
      setReservations((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setBanner(`Updated booking ${row.assetTag} to ${status.toUpperCase()}.`);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to update reservation status.');
    }
  };

  const handleDelete = async (reservationId: string) => {
    if (!isOnline) return;
    try {
      await firestoreService.deleteLabReservation(reservationId);
      setReservations((prev) => prev.filter((r) => r.id !== reservationId));
      setBanner('Reservation deleted.');
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to delete reservation.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono font-medium text-cyan-700 dark:text-cyan-300 mb-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'GESTION DES CRÉNEAUX LABO' : 'LAB BAY SCHEDULER'}</span>
            </div>
            <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              {t('labSchedule.title')}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Planifiez les créneaux pratiques par banc tout en bloquant automatiquement les équipements en panne et en ouvrant le pointage QR.'
                : 'Schedule practical bay sessions, host live QR bench check-in windows, and automatically block faulty equipment.'}
            </p>
          </div>
        </div>

        <RoleSubNav
          tabs={LAB_OPS_NAV_TABS}
          activeView="lab_ops_schedule"
          rightSlot={
            <button
              type="button"
              onClick={() => void loadScheduleData()}
              className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{language === 'fr' ? 'Actualiser' : 'Refresh'}</span>
            </button>
          }
        />

        {loadError && (
          <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-950/30 text-rose-200 font-mono text-xs flex items-center justify-between">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{loadError}</span>
            </span>
            <button
              type="button"
              onClick={() => void loadScheduleData()}
              className="px-3 py-1 rounded bg-rose-500/20 border border-rose-500/40"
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
            <button type="button" onClick={() => setBanner(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        <LiveQrSessionPanel
          defaultBay={bayOverride || undefined}
          bayOptions={bayOptions}
          cohortOptions={cohortSelectOptions}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 font-mono text-xs">
          {/* Booking Form */}
          <form
            onSubmit={handleBookSlot}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4 self-start"
          >
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-base border-b border-slate-200 dark:border-slate-800 pb-3">
              <Plus className="w-4 h-4 text-cyan-400" />
              <span>{t('labSchedule.bookBtn')}</span>
            </div>

            <div>
              <label className="text-slate-400 uppercase text-[10px] block mb-1">
                Equipment Asset / Lab Bench
              </label>
              <select
                value={selectedAssetId}
                onChange={(e) => handleSelectAsset(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              >
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.assetTag} — {a.name} [{a.status.toUpperCase()}]
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Bay Identifier
                </label>
                <input
                  type="text"
                  required
                  value={bayOverride}
                  onChange={(e) => setBayOverride(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Assigned Cohort
                </label>
                <select
                  value={cohortId}
                  onChange={(e) => setCohortId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                >
                  <option value="">Open Lab / Individual</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-slate-400 uppercase text-[10px] block mb-1">
                Session Purpose
              </label>
              <input
                type="text"
                required
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-sans"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Start Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white tabular-nums"
                />
              </div>
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  End Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white tabular-nums"
                />
              </div>
            </div>

            {!validation.valid ? (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 flex items-start gap-2 font-sans">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  {validation.reasonCode === 'ASSET_FAULTY'
                    ? `${t('labSchedule.faultyBlocked')} — ${validation.message}`
                    : validation.message}
                </span>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 flex items-center gap-2 font-sans">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{validation.message}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!validation.valid || saving || !isOnline || assets.length === 0}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold transition"
            >
              {saving ? 'Reserving Bay...' : t('labSchedule.bookBtn')}
            </button>
          </form>

          {/* Active & Scheduled Reservations Timeline */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-white font-bold text-base">
                <Clock className="w-4 h-4 text-emerald-400" />
                <span>Scheduled Bay Bookings ({reservations.length})</span>
              </div>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-20 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : reservations.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center text-slate-400 font-sans">
                No bay reservations scheduled yet. Book a conflict-free hardware bench slot on the left.
              </div>
            ) : (
              <div className="space-y-3">
                {reservations.map((res) => (
                  <div
                    key={res.id}
                    className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-white font-bold text-sm">{res.purpose}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                              res.status === 'active'
                                ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                                : res.status === 'scheduled'
                                ? 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                                : res.status === 'completed'
                                ? 'bg-slate-800 text-slate-300 border-slate-700'
                                : 'bg-rose-950 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {res.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          <span className="text-cyan-400 font-bold">{res.assetTag}</span> · Bay{' '}
                          {res.bay}
                          {res.cohortName ? ` · ${res.cohortName}` : ''} · By {res.reservedByName}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          {new Date(res.startIso).toLocaleString()} →{' '}
                          {new Date(res.endIso).toLocaleTimeString()}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {res.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateStatus(res, 'active')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[10px]"
                          >
                            Start
                          </button>
                        )}
                        {(res.status === 'scheduled' || res.status === 'active') && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleUpdateStatus(res, 'completed')}
                              className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-[10px]"
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUpdateStatus(res, 'cancelled')}
                              className="px-2.5 py-1 rounded-lg border border-amber-500/30 text-amber-300 hover:bg-amber-950/40 text-[10px]"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(res.id)}
                          aria-label="Delete reservation"
                          className="p-1.5 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
