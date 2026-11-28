import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Wrench,
  QrCode,
  CheckCircle2,
  Thermometer,
  Zap,
  Package,
  WifiOff,
  Cpu,
  Film,
  TrendingUp,
  Award,
  User,
  Plus,
  AlertCircle,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { auth } from '../../lib/firebase';
import { RoleSubNav } from '../common/RoleSubNav';
import { LAB_OPS_NAV_TABS } from './labOpsNav';
import {
  EquipmentAssetRecord,
  EquipmentCategory,
  EquipmentStatus,
  firestoreService,
  MaintenanceLogRecord,
  SpareInventoryItemRecord,
} from '../../services/firestoreService';

interface LabOpsDashboardProps {
  mode?: 'overview' | 'equipment';
}

export const LabOpsDashboard: React.FC<LabOpsDashboardProps> = ({ mode = 'overview' }) => {
  const { user, navigateTo } = useAuth();
  const { t, language } = useLanguage();
  const { isOnline, enqueueLabEquipmentUpdate, enqueueLabMaintenanceLog } = useOffline();

  const [assets, setAssets] = useState<EquipmentAssetRecord[]>([]);
  const [logs, setLogs] = useState<MaintenanceLogRecord[]>([]);
  const [spares, setSpares] = useState<SpareInventoryItemRecord[]>([]);

  const [selectedBay, setSelectedBay] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | EquipmentCategory>('All');
  const [searchTerm, setSearchTerm] = useState('');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLiveSync, setIsLiveSync] = useState(false);
  const [qrModalAsset, setQrModalAsset] = useState<string | null>(null);
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [printBanner, setPrintBanner] = useState<string | null>(null);
  const hasMutatedRef = useRef(false);

  // Register Asset Form State
  const [newTag, setNewTag] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<EquipmentCategory>('Workstation');
  const [newBay, setNewBay] = useState('Alpha');
  const [newRack, setNewRack] = useState('Rack-A1');
  const [newStudent, setNewStudent] = useState('');
  const [newPduKw, setNewPduKw] = useState('0.55');
  const [newTempC, setNewTempC] = useState('21.5');
  const [savingAsset, setSavingAsset] = useState(false);

  const loadLabTelemetry = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [assetsRes, logsRes, sparesRes] = await Promise.all([
        firestoreService.listEquipmentAssets(),
        firestoreService.listMaintenanceLogs(),
        firestoreService.listSparesInventory(),
      ]);
      setAssets(assetsRes);
      setLogs(logsRes);
      setSpares(sparesRes);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to fetch lab equipment telemetry from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadLabTelemetry();
  }, [loadLabTelemetry]);

  useEffect(() => {
    if (!isOnline || user?.isDemoPersona || !auth.currentUser) {
      setIsLiveSync(false);
      return;
    }
    setIsLiveSync(true);
    const unsubAssets = firestoreService.subscribeEquipmentAssets(
      (list) => {
        setAssets(list);
        setLoading(false);
      },
      () => {}
    );
    const unsubLogs = firestoreService.subscribeMaintenanceLogs(
      (list) => setLogs(list),
      () => {}
    );
    return () => {
      unsubAssets();
      unsubLogs();
    };
  }, [isOnline, user?.isDemoPersona]);

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    assets: EquipmentAssetRecord[];
    logs: MaintenanceLogRecord[];
    spares: SpareInventoryItemRecord[];
  }>({
    routeKey: mode === 'equipment' ? 'staff-lab-equipment' : 'staff-lab-ops',
    path: mode === 'equipment' ? '/lab-ops/equipment' : '/lab-ops',
    title: mode === 'equipment' ? 'Lab Equipment Matrix' : 'Lab Operations & Bench Map',
    data: { assets, logs, spares },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data && !hasMutatedRef.current) {
      if (Array.isArray(cachedSnapshot.data.assets)) setAssets(cachedSnapshot.data.assets);
      if (Array.isArray(cachedSnapshot.data.logs)) setLogs(cachedSnapshot.data.logs);
      if (Array.isArray(cachedSnapshot.data.spares)) setSpares(cachedSnapshot.data.spares);
      setLoading(false);
    }
  }, [cachedSnapshot, isOnline]);

  const bayOptions = useMemo(() => {
    const bays = Array.from(
      new Set(assets.map((a) => a.bay || 'Alpha').filter(Boolean))
    ).sort();
    return ['All', ...bays];
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return assets.filter((a) => {
      if (selectedBay !== 'All' && (a.bay || 'Alpha') !== selectedBay) return false;
      if (categoryFilter !== 'All' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.id.toLowerCase().includes(q) ||
        a.assetTag.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.assignedStudent || '').toLowerCase().includes(q)
      );
    });
  }, [assets, categoryFilter, searchTerm, selectedBay]);

  const onlineCount = assets.filter((a) => a.status === 'online').length;
  const openFaultCount = logs.filter((l) => l.status !== 'resolved').length;
  const totalPduKw = useMemo(
    () => assets.reduce((acc, a) => acc + (typeof a.pduLoadKw === 'number' ? a.pduLoadKw : 0), 0),
    [assets]
  );
  const avgTemp = useMemo(() => {
    const withTemp = assets.filter((a) => typeof a.tempC === 'number');
    if (withTemp.length === 0) return null;
    const sum = withTemp.reduce((acc, a) => acc + (a.tempC || 0), 0);
    return (sum / withTemp.length).toFixed(1);
  }, [assets]);

  const handleStatusChange = async (
    asset: EquipmentAssetRecord,
    nextStatus: EquipmentStatus
  ) => {
    hasMutatedRef.current = true;
    const updatedAsset: EquipmentAssetRecord = {
      ...asset,
      status: nextStatus,
      healthPercent:
        nextStatus === 'online'
          ? 100
          : nextStatus === 'faulty'
          ? 40
          : nextStatus === 'maintenance'
          ? 70
          : 90,
      updatedBy: user?.id || 'lab_tech',
    };

    setAssets((prev) => prev.map((a) => (a.id === asset.id ? updatedAsset : a)));

    try {
      if (isOnline) {
        await firestoreService.saveEquipmentAsset(updatedAsset);
      }
      await enqueueLabEquipmentUpdate({
        assetId: asset.id,
        assetName: asset.name,
        status: nextStatus,
        bay: asset.bay,
      });

      if (nextStatus === 'faulty' || nextStatus === 'online') {
        const logPayload = {
          id: `maint-${asset.id}-${Date.now().toString(36)}`,
          assetId: asset.id,
          assetTag: asset.assetTag,
          title:
            nextStatus === 'faulty'
              ? `${asset.name} hardware fault flagged`
              : `${asset.name} verified operational`,
          severity: (nextStatus === 'faulty' ? 'high' : 'low') as 'high' | 'low',
          status: (nextStatus === 'faulty' ? 'open' : 'resolved') as 'open' | 'resolved',
          technicianId: user?.id || 'lab_tech',
          updatedBy: user?.id || 'lab_tech',
        };
        if (isOnline) {
          const savedLog = await firestoreService.saveMaintenanceLog(logPayload);
          setLogs((prev) => [savedLog, ...prev]);
        }
        await enqueueLabMaintenanceLog({
          logId: logPayload.id,
          assetId: asset.id,
          title: logPayload.title,
          severity: logPayload.severity,
          status: logPayload.status,
        });

        if (nextStatus === 'faulty' && isOnline && auth.currentUser && user?.id) {
          void firestoreService
            .createUserNotification({
              recipientUid: user.id,
              recipientRole: 'lab_tech',
              category: 'fault',
              titleEn: `Hardware Fault: ${asset.assetTag}`,
              titleFr: `Panne Matérielle : ${asset.assetTag}`,
              bodyEn: `${asset.name} flagged faulty in Bay ${asset.bay || 'Alpha'}.`,
              bodyFr: `${asset.name} signalé en panne dans la baie ${asset.bay || 'Alpha'}.`,
              targetPath: '/lab-ops/faults',
              createdBy: user.id,
            })
            .catch(() => {});
        }
      }

      setPrintBanner(
        language === 'fr'
          ? `${asset.assetTag} marqué ${nextStatus.toUpperCase()} — ${
              isOnline ? 'synchronisé sur Firestore' : 'en file hors-ligne'
            }.`
          : `${asset.assetTag} marked ${nextStatus.toUpperCase()} — ${
              isOnline ? 'synced to Firestore' : 'queued offline for sync'
            }.`
      );
    } catch (err) {
      setPrintBanner(
        err instanceof Error ? err.message : 'Unable to persist equipment status update.'
      );
    }
  };

  const handleRegisterAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTag.trim() || !newName.trim()) return;
    setSavingAsset(true);
    hasMutatedRef.current = true;
    const cleanId = newTag
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '-');

    const payload: EquipmentAssetRecord = {
      id: cleanId,
      assetTag: cleanId,
      name: newName.trim(),
      category: newCategory,
      bay: newBay.trim() || 'Alpha',
      rack: newRack.trim() || 'Rack-A1',
      ...(newStudent.trim() ? { assignedStudent: newStudent.trim() } : {}),
      pduLoadKw: Math.max(0, Number(newPduKw) || 0),
      tempC: Math.max(0, Number(newTempC) || 21.5),
      equipment: [newCategory, newRack.trim() || 'Rack-A1'],
      status: 'online',
      healthPercent: 100,
      updatedBy: user?.id || 'lab_tech',
    };

    try {
      const saved = isOnline
        ? await firestoreService.saveEquipmentAsset(payload)
        : payload;
      setAssets((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return [saved, ...filtered];
      });
      await enqueueLabEquipmentUpdate({
        assetId: saved.id,
        assetName: saved.name,
        status: 'online',
        bay: saved.bay,
      });
      setPrintBanner(`Registered asset ${saved.assetTag} (${saved.name}).`);
      setNewTag('');
      setNewName('');
      setNewStudent('');
      setRegisterModalOpen(false);
    } catch (err) {
      setPrintBanner(err instanceof Error ? err.message : 'Failed to register asset.');
    } finally {
      setSavingAsset(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-medium bg-amber-950/60 border border-amber-500/40 text-amber-400">
                <Wrench className="w-3.5 h-3.5" />
                <span>
                  {mode === 'equipment'
                    ? language === 'fr'
                      ? 'MATRICE ÉQUIPEMENTS & BAIES'
                      : 'EQUIPMENT ASSET & RACK MATRIX'
                    : language === 'fr'
                    ? 'OPÉRATIONS LABO & TÉLÉMÉTRIE DES BANCS'
                    : 'PHYSICAL LAB OPERATIONS & BENCH TELEMETRY'}
                </span>
              </div>
              {isLiveSync && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
                  <span>{t('portal.liveFeed')}</span>
                </div>
              )}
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
              {mode === 'equipment'
                ? language === 'fr'
                  ? 'Inventaire Matériel & Baies'
                  : 'Equipment Asset & Rack Inventory'
                : language === 'fr'
                ? 'Opérations Labo & Carte des Bancs'
                : 'Lab Operations & Bench Status Map'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Gérez les bancs de formation physiques, la charge PDU, les capteurs thermiques et les étiquettes Zebra .ZPL.'
                : 'Manage physical training benches, rack PDU draw, thermal telemetry, and Zebra .ZPL barcode tags.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
            <button
              onClick={() => navigateTo('progress')}
              className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{language === 'fr' ? 'Compétences' : 'Skills'}</span>
            </button>
            <button
              onClick={() => navigateTo('quiz')}
              className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-950/40 text-amber-300 hover:bg-amber-950 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Award className="w-4 h-4" />
              <span>{language === 'fr' ? 'Quiz Sécurité' : 'Safety Quiz'}</span>
            </button>
            <button
              onClick={() => navigateTo('hardware_labs')}
              className="px-3.5 py-2 rounded-xl border border-cyan-500/40 bg-cyan-950/50 text-cyan-300 hover:bg-cyan-950 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Cpu className="w-4 h-4" />
              <span>{language === 'fr' ? 'Jumeau 3D' : '3D Lab Twin'}</span>
            </button>
            <button
              onClick={() => navigateTo('studio')}
              className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-950/50 text-emerald-300 hover:bg-emerald-950 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Film className="w-4 h-4" />
              <span>Studio</span>
            </button>
            <button
              onClick={() => setRegisterModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-cyan-500 text-slate-950 font-bold hover:from-amber-400 hover:to-cyan-400 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>
                {language === 'fr' ? 'Enregistrer un Banc' : 'Register Bench / Asset'}
              </span>
            </button>
            <button
              onClick={() => navigateTo('lab_ops_spares')}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition flex items-center gap-1.5 whitespace-nowrap tabular-nums"
            >
              <Package className="w-4 h-4 text-amber-400" />
              <span>
                {language === 'fr' ? 'Pièces' : 'Spares'} ({spares.length})
              </span>
            </button>
            <button
              onClick={() => navigateTo('profile')}
              className="px-3 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <User className="w-4 h-4 text-cyan-400" />
              <span>{language === 'fr' ? 'Profil' : 'Profile'}</span>
            </button>
          </div>
        </div>

        <RoleSubNav
          tabs={LAB_OPS_NAV_TABS}
          activeView={mode === 'equipment' ? 'lab_ops_equipment' : 'lab_ops'}
          rightSlot={
            <button
              type="button"
              onClick={() => void loadLabTelemetry()}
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
              onClick={() => void loadLabTelemetry()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {printBanner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {printBanner}
            </span>
            <button onClick={() => setPrintBanner(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {/* Global Facility Telemetry Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs tabular-nums">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Bancs Actifs' : 'Active Benches'}
            </span>
            <div className="text-2xl font-bold text-white">
              {loading
                ? '...'
                : `${onlineCount} / ${assets.length} ${language === 'fr' ? 'En ligne' : 'Online'}`}
            </div>
            <span className="text-[10px] text-emerald-400">
              {assets.length > 0
                ? `${Math.round((onlineCount / assets.length) * 100)}% ${
                    language === 'fr' ? 'Disponibilité Salle' : 'Facility Availability'
                  }`
                : language === 'fr'
                ? 'Aucun banc enregistré'
                : 'No benches registered yet'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Charge PDU Globale' : 'Aggregate PDU Load'}
            </span>
            <div className="text-2xl font-bold text-cyan-400">
              {loading ? '...' : `${totalPduKw.toFixed(2)} kW`}
            </div>
            <span className="text-[10px] text-slate-400">
              {language === 'fr'
                ? `Mesurée sur ${assets.length} équipements`
                : `Measured across ${assets.length} registered assets`}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Température Moyenne' : 'Average Sensor Temp'}
            </span>
            <div className="text-2xl font-bold text-white">
              {loading ? '...' : avgTemp ? `${avgTemp}°C` : 'N/A'}
            </div>
            <span className="text-[10px] text-emerald-400">
              {avgTemp
                ? language === 'fr'
                  ? 'Relevé thermistance en direct'
                  : 'Live bench thermistor reading'
                : language === 'fr'
                ? 'Enregistrez un banc pour suivre'
                : 'Register bench telemetry to monitor'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Tickets Pannes Ouverts' : 'Open Fault / Maint Tickets'}
            </span>
            <div className="text-2xl font-bold text-rose-400">
              {loading ? '...' : `${openFaultCount} ${language === 'fr' ? 'Actifs' : 'Active'}`}
            </div>
            <button
              type="button"
              onClick={() => navigateTo('lab_ops_faults')}
              className="text-[10px] text-amber-400 hover:underline block"
            >
              {language === 'fr' ? 'Ouvrir File des Pannes →' : 'Open Fault Triage Queue →'}
            </button>
          </div>
        </div>

        {/* Bench Grid / Equipment Matrix */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-white text-base">
                {mode === 'equipment'
                  ? language === 'fr'
                    ? 'Registre des Équipements'
                    : 'Equipment Asset Registry'
                  : language === 'fr'
                  ? 'Matrice des Bancs Physiques'
                  : 'Physical Bench Matrix'}
              </span>
              {bayOptions.map((bay) => (
                <button
                  key={bay}
                  onClick={() => setSelectedBay(bay)}
                  className={`px-3 py-1 rounded-lg border transition ${
                    selectedBay === bay
                      ? 'bg-amber-500 text-slate-950 font-bold border-amber-400'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {language === 'fr' ? `Baie ${bay}` : `Bay ${bay}`}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mode === 'equipment' && (
                <select
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as 'All' | EquipmentCategory)
                  }
                  className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200"
                >
                  <option value="All">All Categories</option>
                  <option value="Router">Router</option>
                  <option value="Switch">Switch</option>
                  <option value="Server">Server</option>
                  <option value="Workstation">Workstation</option>
                  <option value="Test Equipment">Test Equipment</option>
                  <option value="Cabling">Cabling</option>
                </select>
              )}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={
                    language === 'fr'
                      ? 'Rechercher étiquette, nom ou étudiant...'
                      : 'Search tag, name, or student...'
                  }
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((card) => (
                <div
                  key={card}
                  className="h-52 rounded-2xl bg-slate-950 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredAssets.length === 0 ? (
            <div className="p-10 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3 font-mono text-xs">
              <div className="text-white font-bold text-base">
                {language === 'fr'
                  ? 'Aucun Équipement Enregistré'
                  : 'No Lab Equipment Registered Yet'}
              </div>
              <p className="text-slate-400 font-sans max-w-md mx-auto">
                {language === 'fr'
                  ? 'Enregistrez vos bancs de formation, commutateurs ou serveurs pour suivre la charge PDU, les températures, pannes et étiquettes Zebra ZPL.'
                  : 'Register physical training benches, switches, or servers to track PDU load, temperature sensors, fault tickets, and printable Zebra ZPL tags.'}
              </p>
              <button
                type="button"
                onClick={() => setRegisterModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {language === 'fr' ? 'Enregistrer le Premier Banc' : 'Register First Lab Bench'}
                </span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs">
              {filteredAssets.map((asset) => {
                const isFaulty = asset.status === 'faulty';
                const isMaintenance = asset.status === 'maintenance';
                const hwItems =
                  asset.equipment && asset.equipment.length > 0
                    ? asset.equipment
                    : [asset.category, asset.model || asset.rack || 'Standard Rack Mount'];

                return (
                  <div
                    key={asset.id}
                    className={`p-5 rounded-2xl border transition flex flex-col justify-between space-y-4 ${
                      isFaulty
                        ? 'bg-rose-950/30 border-rose-500/50 text-rose-200'
                        : isMaintenance
                        ? 'bg-amber-950/20 border-amber-500/40 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-bold text-white text-sm truncate">
                          {asset.assetTag}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isFaulty
                              ? 'bg-rose-950 text-rose-400 border border-rose-500/40'
                              : isMaintenance
                              ? 'bg-amber-950 text-amber-400 border border-amber-500/40'
                              : 'bg-emerald-950 text-emerald-400 border border-emerald-500/40'
                          }`}
                        >
                          {asset.status}
                        </span>
                      </div>

                      <div className="text-white text-xs font-sans font-semibold">
                        {asset.name}
                      </div>

                      <div className="text-slate-400 text-[11px]">
                        Bay {asset.bay || 'Alpha'} •{' '}
                        <span className="text-slate-200">
                          {asset.assignedStudent || 'Standby'}
                        </span>
                      </div>

                      <div className="space-y-1 pt-2 border-t border-slate-900 text-[11px]">
                        <div className="text-slate-500 uppercase text-[9px]">
                          {asset.category} • {asset.healthPercent ?? 100}% Health
                        </div>
                        {hwItems.slice(0, 3).map((eq, i) => (
                          <div key={i} className="text-slate-300 truncate">
                            • {eq}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-900/80 space-y-3">
                      <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
                        <span className="flex items-center gap-1">
                          <Zap className="w-3 h-3 text-cyan-400" />
                          {asset.pduLoadKw ?? 0} kW
                        </span>
                        <span className="flex items-center gap-1">
                          <Thermometer className="w-3 h-3 text-amber-400" />
                          {asset.tempC ?? 21.5}°C
                        </span>
                      </div>

                      {mode === 'equipment' ? (
                        <div className="flex gap-2">
                          <select
                            value={asset.status}
                            onChange={(e) =>
                              void handleStatusChange(asset, e.target.value as EquipmentStatus)
                            }
                            className="flex-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-white text-[10px]"
                          >
                            <option value="online">online</option>
                            <option value="faulty">faulty</option>
                            <option value="maintenance">maintenance</option>
                            <option value="standby">standby</option>
                          </select>
                          <button
                            onClick={() => setQrModalAsset(asset.assetTag)}
                            className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800"
                            title="Print QR Tag"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            onClick={() =>
                              void handleStatusChange(asset, isFaulty ? 'online' : 'faulty')
                            }
                            className={`flex-1 py-1.5 rounded-lg font-bold text-[10px] transition ${
                              isFaulty
                                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                : 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700'
                            }`}
                          >
                            {isFaulty
                              ? language === 'fr'
                                ? 'Marquer Réparé ✓'
                                : 'Mark Fixed ✓'
                              : language === 'fr'
                              ? 'Signaler Panne'
                              : 'Report Fault'}
                          </button>
                          <button
                            onClick={() => setQrModalAsset(asset.assetTag)}
                            className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800"
                            title={language === 'fr' ? 'Imprimer Étiquette QR' : 'Print QR Tag'}
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Register Asset Modal */}
      {registerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 font-mono text-xs space-y-4">
            <h3 className="text-lg font-bold text-white">Register Lab Bench / Asset</h3>
            <form onSubmit={handleRegisterAsset} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Asset Tag
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="BENCH-A05"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as EquipmentCategory)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="Workstation">Workstation</option>
                    <option value="Router">Router</option>
                    <option value="Switch">Switch</option>
                    <option value="Server">Server</option>
                    <option value="Test Equipment">Test Equipment</option>
                    <option value="Cabling">Cabling</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Bench / Device Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Bench Alpha-05 (Cisco 2960X + ATX Rig)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">Bay</label>
                  <input
                    type="text"
                    value={newBay}
                    onChange={(e) => setNewBay(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">Rack</label>
                  <input
                    type="text"
                    value={newRack}
                    onChange={(e) => setNewRack(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    PDU (kW)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={newPduKw}
                    onChange={(e) => setNewPduKw(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Temp (°C)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={newTempC}
                    onChange={(e) => setNewTempC(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Assigned To
                  </label>
                  <input
                    type="text"
                    placeholder="Optional"
                    value={newStudent}
                    onChange={(e) => setNewStudent(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRegisterModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAsset}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold"
                >
                  {savingAsset ? 'Saving...' : 'Save Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Zebra ZPL QR Asset Tag Modal */}
      {qrModalAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 font-mono text-xs space-y-4">
            <div className="text-center space-y-2">
              <span className="text-[10px] text-cyan-400 uppercase tracking-widest block font-bold">
                ZEBRA ZPL INDUSTRIAL BARCODE GENERATOR
              </span>
              <h3 className="text-lg font-bold text-white">Physical Asset Tag</h3>
            </div>

            <div className="bg-white p-5 rounded-2xl text-slate-950 text-center space-y-2">
              <div className="w-32 h-32 mx-auto bg-slate-100 border-2 border-slate-950 p-2 flex items-center justify-center">
                <QrCode className="w-28 h-28 text-slate-950" />
              </div>
              <div className="font-mono font-bold text-xs tracking-wider">{qrModalAsset}</div>
              <div className="text-[10px] text-slate-600">NetMentor.AI Lab Asset</div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setQrModalAsset(null)}
                className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold"
              >
                Close
              </button>
              <button
                onClick={() => {
                  const zpl = `^XA\n^FO50,50^BQN,2,6^FDQA,${qrModalAsset}^FS\n^FO50,230^A0N,28,28^FD${qrModalAsset}^FS\n^XZ\n`;
                  const blob = new Blob([zpl], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = `zebra-tag-${qrModalAsset}.zpl`;
                  link.click();
                  URL.revokeObjectURL(url);
                  setPrintBanner(`Generated & downloaded ZPL thermal label for asset ${qrModalAsset}.`);
                  setQrModalAsset(null);
                }}
                className="flex-1 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
              >
                Download .ZPL
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
