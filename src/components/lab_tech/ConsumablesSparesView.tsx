import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Plus,
  CheckCircle2,
  Download,
  WifiOff,
  AlertCircle,
  RefreshCw,
  Package,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { RoleSubNav } from '../common/RoleSubNav';
import { LAB_OPS_NAV_TABS } from './labOpsNav';
import {
  firestoreService,
  PurchaseOrderRecord,
  SpareCategory,
  SpareInventoryItemRecord,
} from '../../services/firestoreService';

export const ConsumablesSparesView: React.FC = () => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const { isOnline, enqueueLabSparesAdjust } = useOffline();

  const [items, setItems] = useState<SpareInventoryItemRecord[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>([]);
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'CRITICAL' | 'LOW' | 'OPTICS'>('ALL');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const [skuModalOpen, setSkuModalOpen] = useState(false);
  const [newSkuName, setNewSkuName] = useState('');
  const [newSkuCode, setNewSkuCode] = useState('');
  const [newSkuCategory, setNewSkuCategory] = useState<SpareCategory>('Patch');
  const [newSkuQty, setNewSkuQty] = useState('25');
  const [newSkuTrigger, setNewSkuTrigger] = useState('10');
  const [newSkuPrice, setNewSkuPrice] = useState('$12.00 / ea');

  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poSupplier, setPoSupplier] = useState('CDW Logistics & Anixter');
  const [poTotalUsd, setPoTotalUsd] = useState('198.50');
  const [poSummary, setPoSummary] = useState('Cat6 UTP Patch Bundles & RJ45 Pass-Through Plugs');

  const hasMutatedRef = useRef(false);

  const loadInventory = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [sparesRes, poRes] = await Promise.all([
        firestoreService.listSparesInventory(),
        firestoreService.listPurchaseOrders(),
      ]);
      setItems(sparesRes);
      setPurchaseOrders(poRes);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load consumables & purchase orders.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    items: SpareInventoryItemRecord[];
    purchaseOrders: PurchaseOrderRecord[];
  }>({
    routeKey: 'staff-lab-spares',
    path: '/lab-ops/spares',
    title: 'Consumables & Spares Inventory',
    data: { items, purchaseOrders },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data && !hasMutatedRef.current) {
      if (Array.isArray(cachedSnapshot.data.items)) setItems(cachedSnapshot.data.items);
      if (Array.isArray(cachedSnapshot.data.purchaseOrders)) {
        setPurchaseOrders(cachedSnapshot.data.purchaseOrders);
      }
      setLoading(false);
    }
  }, [cachedSnapshot, isOnline]);

  const metrics = useMemo(() => {
    const criticalCount = items.filter((i) => i.status === 'CRITICAL').length;
    const lowCount = items.filter((i) => i.status === 'LOW STOCK').length;
    const healthyCount = items.filter(
      (i) => i.status === 'HEALTHY' || i.status === 'RESTOCK QUEUED'
    ).length;
    const healthPct =
      items.length > 0 ? Math.round((healthyCount / items.length) * 100) : 100;
    const draftPos = purchaseOrders.filter((p) => p.status === 'draft').length;
    const totalPoSpend = purchaseOrders.reduce((acc, p) => acc + (p.totalUsd || 0), 0);
    return { criticalCount, lowCount, healthPct, draftPos, totalPoSpend };
  }, [items, purchaseOrders]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeFilter === 'CRITICAL') return item.status === 'CRITICAL';
      if (activeFilter === 'LOW') return item.status === 'LOW STOCK';
      if (activeFilter === 'OPTICS') return item.category === 'Optics';
      return true;
    });
  }, [activeFilter, items]);

  const handleAddSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkuName.trim() || !newSkuCode.trim()) return;
    hasMutatedRef.current = true;
    const qty = Math.max(0, Math.round(Number(newSkuQty) || 0));
    const trigger = Math.max(0, Math.round(Number(newSkuTrigger) || 5));
    const status =
      qty === 0 ? 'CRITICAL' : qty <= trigger ? 'LOW STOCK' : 'HEALTHY';

    const payload: Omit<SpareInventoryItemRecord, 'updatedAt'> = {
      id: `spare-${newSkuCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`,
      sku: newSkuCode.trim().toUpperCase(),
      name: newSkuName.trim(),
      category: newSkuCategory,
      unitPrice: newSkuPrice.trim() || '$10.00',
      quantity: qty,
      unitLabel: `${qty} units`,
      lowStockTrigger: trigger,
      autoReorder: true,
      status,
      updatedBy: user?.id || 'lab_tech',
    };

    try {
      const saved = isOnline
        ? await firestoreService.saveSpareInventoryItem(payload)
        : { ...payload, updatedAt: new Date().toISOString() };
      setItems((prev) => [saved, ...prev.filter((row) => row.id !== saved.id)]);
      await enqueueLabSparesAdjust({
        action: 'restock_sku',
        targetId: saved.id,
        sku: saved.sku,
        itemName: saved.name,
        quantityDelta: qty,
      });
      setActionBanner(`Added consumable SKU ${saved.sku} (${saved.name}).`);
      setNewSkuName('');
      setNewSkuCode('');
      setSkuModalOpen(false);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Unable to save consumable SKU.');
    }
  };

  const handleQuickRestock = async (item: SpareInventoryItemRecord) => {
    hasMutatedRef.current = true;
    const nextQty = item.quantity + 25;
    const nextItem: Omit<SpareInventoryItemRecord, 'updatedAt'> = {
      ...item,
      quantity: nextQty,
      unitLabel: `${nextQty} units`,
      status: 'RESTOCK QUEUED',
      updatedBy: user?.id || 'lab_tech',
    };
    try {
      const saved = isOnline
        ? await firestoreService.saveSpareInventoryItem(nextItem)
        : { ...nextItem, updatedAt: new Date().toISOString() };
      setItems((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
      await enqueueLabSparesAdjust({
        action: 'restock_sku',
        targetId: item.id,
        sku: item.sku,
        itemName: item.name,
        quantityDelta: 25,
      });
      setActionBanner(`Restocked ${item.name} (+25 units -> ${nextQty} total).`);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Failed to restock SKU.');
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poSupplier.trim()) return;
    hasMutatedRef.current = true;
    const poNum = `PO-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
    const payload: Omit<PurchaseOrderRecord, 'updatedAt'> = {
      id: poNum.toLowerCase(),
      poNumber: poNum,
      supplier: poSupplier.trim(),
      totalUsd: Math.max(0, Number(poTotalUsd) || 0),
      status: 'draft',
      lineItemsSummary: poSummary.trim() || 'Lab spares replenishment',
      createdBy: user?.id || 'lab_tech',
      updatedBy: user?.id || 'lab_tech',
    };

    try {
      const saved = isOnline
        ? await firestoreService.savePurchaseOrder(payload)
        : { ...payload, updatedAt: new Date().toISOString() };
      setPurchaseOrders((prev) => [saved, ...prev]);
      setActionBanner(`Drafted Purchase Order ${saved.poNumber}.`);
      setPoModalOpen(false);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Unable to draft Purchase Order.');
    }
  };

  const handleAdvancePoStatus = async (
    po: PurchaseOrderRecord,
    nextStatus: 'ordered' | 'received'
  ) => {
    hasMutatedRef.current = true;
    try {
      const saved = isOnline
        ? await firestoreService.savePurchaseOrder({
            ...po,
            status: nextStatus,
            updatedBy: user?.id || 'lab_tech',
          })
        : { ...po, status: nextStatus, updatedAt: new Date().toISOString() };
      setPurchaseOrders((prev) => prev.map((row) => (row.id === saved.id ? saved : row)));
      if (nextStatus === 'ordered') {
        await enqueueLabSparesAdjust({
          action: 'approve_po',
          targetId: po.id,
          sku: po.poNumber,
          itemName: `${po.supplier} (${po.poNumber})`,
          quantityDelta: 1,
        });
      }
      setActionBanner(`Purchase Order ${po.poNumber} updated to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Unable to update PO status.');
    }
  };

  const handleExportPo = (po: PurchaseOrderRecord) => {
    const poText = [
      `NetMentor.AI Lab Logistics — Purchase Order ${po.poNumber}`,
      `Updated: ${po.updatedAt}`,
      `Supplier: ${po.supplier}`,
      `Status: ${po.status.toUpperCase()}`,
      '----------------------------------------------------------',
      po.lineItemsSummary || 'Lab consumables & spares replenishment',
      '----------------------------------------------------------',
      `Total Commitment: $${po.totalUsd.toFixed(2)}`,
    ].join('\n');
    const blob = new Blob([poText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${po.poNumber}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    setActionBanner(`Exported Purchase Order ${po.poNumber}.txt`);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Title Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono font-medium bg-rose-950/50 border border-rose-500/30 text-rose-400">
                <Package className="w-3.5 h-3.5" />
                <span>
                  {language === 'fr'
                    ? 'REGISTRE MATÉRIEL & CONSOMMABLES'
                    : 'HARDWARE FABRIC & CONSUMABLES LEDGER'}
                </span>
              </div>
              {isUsingCachedSnapshot && cachedSnapshot && (
                <span className="px-2.5 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-300 flex items-center gap-1.5 font-mono text-xs">
                  <WifiOff className="w-3 h-3" />
                  <span>{language === 'fr' ? 'Copie Hors-Ligne' : 'Offline Copy'}</span>
                </span>
              )}
            </div>
            <h1 className="text-3xl font-black text-white tracking-tight">
              {language === 'fr'
                ? 'Gestion des Consommables & Pièces'
                : 'Consumables & Passive Spares Management'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1 max-w-2xl">
              {language === 'fr'
                ? 'Suivez le câblage structuré, les modules optiques SFP+, la pâte thermique et les bons de commande fournisseurs.'
                : 'Track structured cabling, optical transceivers, thermal interface media, and supplier purchase orders in Firestore.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <button
              type="button"
              onClick={() => setPoModalOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white flex items-center gap-1.5 transition"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>
                {language === 'fr' ? 'Brouillon Commande (BC)' : 'Draft Purchase Order'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSkuModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'fr' ? 'Ajouter Référence SKU' : 'Add Consumable SKU'}</span>
            </button>
          </div>
        </div>

        <RoleSubNav
          tabs={LAB_OPS_NAV_TABS}
          activeView="lab_ops_spares"
          rightSlot={
            <button
              type="button"
              onClick={() => void loadInventory()}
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
              onClick={() => void loadInventory()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {actionBanner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {actionBanner}
            </span>
            <button onClick={() => setActionBanner(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs tabular-nums">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Références Suivies' : 'SKUs Tracked'}
            </span>
            <div className="text-3xl font-black text-white">
              {loading ? '...' : items.length}{' '}
              <span className="text-xs font-normal text-slate-400">
                {language === 'fr' ? 'SKUs Actifs' : 'Active SKUs'}
              </span>
            </div>
            <span className="text-[10px] text-slate-400">
              {language === 'fr' ? 'Inventaire temps réel Firestore' : 'Live Firestore spares_inventory'}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Santé du Stock' : 'Stock Health'}
            </span>
            <div className="text-3xl font-black text-emerald-400">
              {loading ? '...' : `${metrics.healthPct}%`}
            </div>
            <div className="flex gap-2 text-[10px]">
              <span className="px-1.5 py-0.5 rounded bg-rose-950 text-rose-400">
                {metrics.criticalCount} {language === 'fr' ? 'CRITIQUE' : 'CRITICAL'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-950 text-amber-400">
                {metrics.lowCount} {language === 'fr' ? 'STOCK BAS' : 'LOW STOCK'}
              </span>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Engagements BC' : 'PO Commitments'}
            </span>
            <div className="text-3xl font-black text-white">
              {loading ? '...' : `$${metrics.totalPoSpend.toFixed(0)}`}
            </div>
            <span className="text-[10px] text-slate-400">
              {language === 'fr'
                ? `Sur ${purchaseOrders.length} bons de commande`
                : `Across ${purchaseOrders.length} recorded purchase orders`}
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-1">
            <span className="text-slate-500 uppercase block">
              {language === 'fr' ? 'Brouillons BC en Attente' : 'Pending Draft POs'}
            </span>
            <div className="text-3xl font-black text-amber-400">
              {loading ? '...' : metrics.draftPos}{' '}
              <span className="text-xs font-normal text-slate-400">
                {language === 'fr' ? 'Brouillons' : 'Drafts'}
              </span>
            </div>
            <span className="text-[10px] text-slate-400">
              {language === 'fr'
                ? 'Prêts pour validation technicien'
                : 'Ready for technician approval'}
            </span>
          </div>
        </div>

        {/* Consumable Spares List */}
        <div className="space-y-4 font-mono text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  id: 'ALL',
                  label: `${language === 'fr' ? 'TOUS LES SKUS' : 'ALL SKUS'} (${items.length})`,
                },
                {
                  id: 'CRITICAL',
                  label: `${language === 'fr' ? 'CRITIQUE' : 'CRITICAL'} (${metrics.criticalCount})`,
                },
                {
                  id: 'LOW',
                  label: `${language === 'fr' ? 'STOCK BAS' : 'LOW STOCK'} (${metrics.lowCount})`,
                },
                {
                  id: 'OPTICS',
                  label: language === 'fr' ? 'OPTIQUE & FIBRE' : 'OPTICAL & FIBER',
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg border transition ${
                  activeFilter === tab.id
                    ? 'bg-slate-800 text-white border-slate-700 font-bold'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((r) => (
                <div
                  key={r}
                  className="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-10 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-3">
              <div className="text-white font-bold text-base">
                {language === 'fr'
                  ? 'Aucun Consommable dans cette Vue'
                  : 'No Consumables Found in This View'}
              </div>
              <p className="text-slate-400 font-sans max-w-md mx-auto">
                {language === 'fr'
                  ? 'Ajoutez des câbles de brassage, connecteurs RJ45, pâte thermique ou modules SFP+ pour suivre les seuils de réapprovisionnement.'
                  : 'Add patch cables, RJ45 connectors, thermal paste, or SFP+ optics SKUs to track reorder triggers and stock quantities.'}
              </p>
              <button
                type="button"
                onClick={() => setSkuModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {language === 'fr' ? 'Ajouter Premier SKU' : 'Add First Consumable SKU'}
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const targetCap = Math.max(25, (item.lowStockTrigger || 10) * 4);
                const pct = Math.min(100, Math.round((item.quantity / targetCap) * 100));
                return (
                  <div
                    key={item.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-slate-700 transition"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-bold text-white text-sm">{item.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.status === 'CRITICAL'
                              ? 'bg-rose-950 text-rose-400 border border-rose-500/40'
                              : item.status === 'LOW STOCK'
                              ? 'bg-amber-950 text-amber-400 border border-amber-500/40'
                              : 'bg-emerald-950 text-emerald-400 border border-emerald-500/40'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <div className="text-slate-400 text-xs">
                        SKU: <span className="text-slate-300">{item.sku}</span> • Category:{' '}
                        {item.category} • Unit: {item.unitPrice || 'N/A'}
                      </div>
                      <div className="w-full max-w-md h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800 mt-2">
                        <div
                          className={`h-full rounded-full ${
                            pct < 25 ? 'bg-rose-500' : pct < 50 ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 tabular-nums">
                      <div className="text-right">
                        <span className="text-slate-500 block text-[10px] uppercase">
                          In Stock:
                        </span>
                        <span className="text-white font-bold">
                          {item.unitLabel || `${item.quantity} units`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleQuickRestock(item)}
                        className="px-4 py-2 rounded-xl font-bold transition border bg-slate-800 hover:bg-slate-700 text-cyan-400 hover:text-white border-slate-700"
                      >
                        {language === 'fr' ? 'Réassort (+25)' : 'Quick Restock (+25)'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Purchase Orders Section */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-5 font-mono text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <span className="text-cyan-400 font-bold block">
                {language === 'fr'
                  ? 'Commandes de Réapprovisionnement'
                  : 'Supplier Replenishment Orders'}
              </span>
              <span className="text-white text-base font-bold">
                {language === 'fr' ? 'Registre des Commandes' : 'Purchase Orders Ledger'} (
                {purchaseOrders.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPoModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center gap-1.5 self-start"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Nouvelle Commande' : 'New Purchase Order'}</span>
            </button>
          </div>

          {purchaseOrders.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
              <div className="text-white font-bold">
                {language === 'fr'
                  ? 'Aucun Bon de Commande Enregistré'
                  : 'No Purchase Orders Drafted Yet'}
              </div>
              <p className="text-slate-400 font-sans text-xs">
                {language === 'fr'
                  ? 'Rédigez un bon de commande fournisseur pour coordonner les réapprovisionnements.'
                  : 'Draft a supplier replenishment PO to coordinate hardware restocks across CDW, Anixter, or local vendors.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {purchaseOrders.map((po) => (
                <div
                  key={po.id}
                  className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-white font-bold text-sm">{po.poNumber}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                          po.status === 'received'
                            ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                            : po.status === 'ordered'
                            ? 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                            : 'bg-amber-950 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {po.status}
                      </span>
                    </div>
                    <div className="text-slate-300">{po.supplier}</div>
                    {po.lineItemsSummary && (
                      <div className="text-slate-500 font-sans text-xs">
                        {po.lineItemsSummary}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 tabular-nums">
                    <span className="text-emerald-400 font-bold text-sm mr-2">
                      ${po.totalUsd.toFixed(2)}
                    </span>
                    {po.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => void handleAdvancePoStatus(po, 'ordered')}
                        className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                      >
                        {language === 'fr' ? 'Approuver & Commander' : 'Approve & Order'}
                      </button>
                    )}
                    {po.status === 'ordered' && (
                      <button
                        type="button"
                        onClick={() => void handleAdvancePoStatus(po, 'received')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
                      >
                        {language === 'fr' ? 'Marquer Reçu' : 'Mark Received'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleExportPo(po)}
                      className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-200 flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{language === 'fr' ? 'Exporter' : 'Export'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Add SKU Modal */}
      {skuModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 font-mono text-xs space-y-4">
            <h3 className="text-lg font-bold text-white">Add Consumable SKU</h3>
            <form onSubmit={handleAddSku} className="space-y-3">
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Fiber LC-LC Duplex OM4 Patch (2m)"
                  value={newSkuName}
                  onChange={(e) => setNewSkuName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    SKU Code
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="FIB-LC-2M"
                    value={newSkuCode}
                    onChange={(e) => setNewSkuCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Category
                  </label>
                  <select
                    value={newSkuCategory}
                    onChange={(e) => setNewSkuCategory(e.target.value as SpareCategory)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="Patch">Patch</option>
                    <option value="Copper">Copper</option>
                    <option value="Bulk">Bulk</option>
                    <option value="Optics">Optics</option>
                    <option value="Tools">Tools</option>
                    <option value="Hardware">Hardware</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newSkuQty}
                    onChange={(e) => setNewSkuQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Low Trigger
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newSkuTrigger}
                    onChange={(e) => setNewSkuTrigger(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 uppercase text-[10px] block mb-1">
                    Unit Price
                  </label>
                  <input
                    type="text"
                    value={newSkuPrice}
                    onChange={(e) => setNewSkuPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSkuModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                >
                  Save SKU
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Draft PO Modal */}
      {poModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 font-mono text-xs space-y-4">
            <h3 className="text-lg font-bold text-white">Draft Supplier Purchase Order</h3>
            <form onSubmit={handleCreatePo} className="space-y-3">
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Supplier Name
                </label>
                <input
                  type="text"
                  required
                  value={poSupplier}
                  onChange={(e) => setPoSupplier(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Total Commitment (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={poTotalUsd}
                  onChange={(e) => setPoTotalUsd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 uppercase text-[10px] block mb-1">
                  Line Items Summary
                </label>
                <textarea
                  rows={3}
                  value={poSummary}
                  onChange={(e) => setPoSummary(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-sans"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPoModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
                >
                  Create Draft PO
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
