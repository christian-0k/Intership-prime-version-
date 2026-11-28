import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  AlertTriangle,
  Play,
  BookOpen,
  Cpu,
  Network,
  Lock,
  FileCheck2,
  GitCompare,
  X,
} from 'lucide-react';
import {
  OFFLINE_CAPABILITY_MATRIX,
  OFFLINE_COURSE_PACKS,
  OFFLINE_LAB_PACK,
  OFFLINE_PACK_MANIFEST_VERSION,
} from '../../../shared/offlineLabs';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { DecryptedSyncQueueItem } from '../../services/offlineDb';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatExpiryDays(expiresAt: number | undefined, lang: 'en' | 'fr'): string {
  if (!expiresAt) return lang === 'fr' ? '14 jours' : '14 days';
  const diffDays = Math.max(0, Math.ceil((expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
  return lang === 'fr' ? `${diffDays} j restants` : `${diffDays}d remaining`;
}

export const DownloadManagerView: React.FC = () => {
  const { navigateTo, setSelectedLabId } = useAuth();
  const { language, t } = useLanguage();
  const {
    isOnline,
    downloadedLabs,
    downloadedLabIds,
    downloadedCourses,
    downloadedCourseIds,
    visitedSnapshots,
    lessonNotes,
    queueItems,
    storage,
    meta,
    isBusy,
    isSyncing,
    crossTabSyncedAt,
    downloadFullLabPack,
    downloadSingleLab,
    removeLab,
    removeAllLabs,
    downloadCoursePack,
    downloadAllCourses,
    removeCourse,
    evictPageSnapshot,
    clearVisitedSnapshots,
    checkContentVersions,
    syncNow,
    retryItem,
    resolveConflictRetry,
    discardConflictItem,
    clearSyncedItems,
  } = useOffline();

  const [queueFilter, setQueueFilter] = useState<'all' | 'pending' | 'synced' | 'conflict' | 'failed'>('all');
  const [labFilter, setLabFilter] = useState<'all' | 'network' | 'hardware'>('all');
  const [inspectItem, setInspectItem] = useState<DecryptedSyncQueueItem | null>(null);

  const networkDownloadedCount = useMemo(
    () => downloadedLabs.filter((d) => d.lab.category === 'network').length,
    [downloadedLabs]
  );
  const hardwareDownloadedCount = useMemo(
    () => downloadedLabs.filter((d) => d.lab.category === 'hardware').length,
    [downloadedLabs]
  );

  const filteredLabs = useMemo(
    () =>
      OFFLINE_LAB_PACK.filter(
        (lab) => labFilter === 'all' || lab.category === labFilter
      ),
    [labFilter]
  );

  const filteredQueue = useMemo(() => {
    return queueItems.filter((item) => {
      if (queueFilter === 'all') return true;
      if (queueFilter === 'pending') {
        return item.status === 'pending_sync' || item.status === 'syncing';
      }
      if (queueFilter === 'synced') return item.status === 'synced';
      if (queueFilter === 'conflict') return item.status === 'conflict';
      return item.status === 'failed';
    });
  }, [queueItems, queueFilter]);

  const pendingCount = queueItems.filter(
    (q) => q.status === 'pending_sync' || q.status === 'syncing'
  ).length;
  const conflictCount = queueItems.filter((q) => q.status === 'conflict').length;
  const outdatedSet = new Set(meta?.outdatedLabIds || []);
  const downloadedMap = useMemo(
    () => new Map(downloadedLabs.map((entry) => [entry.lab.id, entry])),
    [downloadedLabs]
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Retour au tableau de bord' : 'Back to Dashboard'}</span>
            </button>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              {t('dl.title')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              {t('dl.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs shrink-0">
            <button
              type="button"
              onClick={checkContentVersions}
              disabled={!isOnline || isBusy}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              <span>{t('dl.checkVersions')}</span>
            </button>

            {downloadedLabs.length < OFFLINE_LAB_PACK.length ? (
              <button
                type="button"
                onClick={downloadFullLabPack}
                disabled={isBusy}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>{t('dl.downloadPack')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={removeAllLabs}
                disabled={isBusy}
                className="px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 font-bold transition flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t('dl.removePack')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>{t('dl.storageUsed')}</span>
              <HardDrive className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {formatBytes(storage.totalOfflineBytes)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {storage.budgetPercent}% / 150 MB {language === 'fr' ? 'budget' : 'cap'}
              {storage.browserQuotaBytes ? ` (${formatBytes(storage.browserQuotaBytes)} quota)` : ''}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>{language === 'fr' ? 'Pack 8 Laboratoires' : 'Offline Lab Pack'}</span>
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {downloadedLabs.length} / {OFFLINE_LAB_PACK.length} Labs
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {networkDownloadedCount}/5 {language === 'fr' ? 'Réseau' : 'Network'} •{' '}
              {hardwareDownloadedCount}/3 {language === 'fr' ? 'Matériel' : 'Hardware'}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>{language === 'fr' ? 'File & Pages Cache' : 'Sync Queue & Pages'}</span>
              {isOnline ? (
                <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              )}
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {pendingCount} {t('offline.pendingSync')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {visitedSnapshots.length} {t('offline.visitedPages')} • {conflictCount} {t('offline.conflicts')}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>{language === 'fr' ? 'Sécurité Locale' : 'Offline Encryption'}</span>
              <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              AES-GCM 256-bit
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('dl.ttlPolicy')} • v{meta?.latestManifestVersion || OFFLINE_PACK_MANIFEST_VERSION}
            </div>
            {crossTabSyncedAt && (
              <div className="text-[10px] text-cyan-600 dark:text-cyan-400">
                Cross-tab synced {new Date(crossTabSyncedAt).toLocaleTimeString()}
              </div>
            )}
          </div>
        </div>

        {/* 150 MB Storage Budget Progress Bar & Breakdown */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('dl.budgetTitle')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'fr'
                  ? 'Éviction LRU automatique des pages visitées si le seuil de 150 Mo est atteint. Les files de sync et notes de cours sont protégées.'
                  : 'Oldest visited page snapshots auto-evict first if approaching 150 MB. Queued edits and lesson notes are never auto-evicted.'}
              </p>
            </div>
            <div className="font-mono text-xs font-bold tabular-nums text-slate-800 dark:text-slate-200">
              {formatBytes(storage.totalOfflineBytes)} / 150.00 MB ({storage.budgetPercent}%)
            </div>
          </div>

          <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all ${
                storage.isNearQuota
                  ? 'bg-rose-500'
                  : storage.budgetPercent > 50
                  ? 'bg-amber-500'
                  : 'bg-cyan-500'
              }`}
              style={{ width: `${Math.max(storage.totalOfflineBytes > 0 ? 2 : 0, storage.budgetPercent)}%` }}
            />
          </div>

          {storage.isNearQuota && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 font-mono">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {language === 'fr'
                  ? 'Avertissement : plus de 80% du budget local de 150 Mo est utilisé.'
                  : 'Warning: local storage exceeds 80% of the 150 MB offline budget. Consider evicting unused pages.'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              Labs: <strong className="text-slate-900 dark:text-white">{formatBytes(storage.labsBytes)}</strong>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              Courses: <strong className="text-slate-900 dark:text-white">{formatBytes(storage.coursesBytes)}</strong>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              Pages: <strong className="text-slate-900 dark:text-white">{formatBytes(storage.snapshotsBytes)}</strong>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              Notes ({lessonNotes.length}): <strong className="text-slate-900 dark:text-white">{formatBytes(storage.notesBytes)}</strong>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              Queue ({queueItems.length}): <strong className="text-slate-900 dark:text-white">{formatBytes(storage.queueBytes)}</strong>
            </div>
          </div>
        </section>

        {/* Visited Pages Auto-Cache List */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('dl.visitedPagesTitle')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'fr'
                    ? 'Chaque page ou portail visité en ligne est chiffré localement pour une consultation instantanée hors-ligne.'
                    : 'Every public, learner, or staff page you visit while online is encrypted locally for instant offline reopening.'}
                </p>
              </div>
            </div>

            {visitedSnapshots.length > 0 && (
              <button
                type="button"
                onClick={clearVisitedSnapshots}
                className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-500/40 text-xs font-mono font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
              >
                {language === 'fr' ? 'Tout effacer' : 'Clear All Snapshots'}
              </button>
            )}
          </div>

          {visitedSnapshots.length === 0 ? (
            <div className="py-6 text-center text-xs font-mono text-slate-500 dark:text-slate-400">
              {language === 'fr'
                ? 'Aucune page visitée en cache pour le moment. Ouvrez des cours, vérifications ou portails pour les enregistrer automatiquement.'
                : 'No visited page snapshots yet. Open courses, certificate verification, or staff dashboards once while online to auto-cache them.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {visitedSnapshots.map((snap) => (
                <div
                  key={snap.routeKey}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {snap.title}
                    </div>
                    <div className="text-[11px] font-mono text-cyan-600 dark:text-cyan-400 truncate">
                      {snap.path}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                      {formatBytes(snap.byteSize)} • {new Date(snap.cachedAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => evictPageSnapshot(snap.routeKey)}
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-500 shrink-0"
                    title={language === 'fr' ? 'Supprimer du cache' : 'Evict snapshot'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 8-Lab Offline Lab Pack Grid */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'fr'
                  ? 'Pack de 8 Laboratoires Hors-Ligne (5 Réseau + 3 Matériel)'
                  : 'Offline Lab Pack (5 Network + 3 Hardware Labs)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'fr'
                  ? 'Chaque lab inclut un simulateur local, la grille de notation et 3 niveaux d’indices intégrés.'
                  : 'Every downloaded lab runs 100% client-side with local rubric checking and a 3-tier bundled hint ladder.'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-xs">
              {(['all', 'network', 'hardware'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setLabFilter(cat)}
                  className={`px-3 py-1 rounded-lg border transition ${
                    labFilter === cat
                      ? 'bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 border-slate-900 dark:border-cyan-500 font-bold'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {cat === 'all'
                    ? t('common.all')
                    : cat === 'network'
                    ? language === 'fr'
                      ? 'Réseau (5)'
                      : 'Network (5)'
                    : language === 'fr'
                    ? 'Matériel (3)'
                    : 'Hardware (3)'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredLabs.map((lab) => {
              const isDownloaded = downloadedLabIds.has(lab.id);
              const entry = downloadedMap.get(lab.id);
              const isOutdated = outdatedSet.has(lab.id);

              return (
                <div
                  key={lab.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <div className="flex items-center gap-2">
                        {lab.category === 'network' ? (
                          <Network className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                        ) : (
                          <Cpu className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        )}
                        <span className="font-bold text-slate-700 dark:text-slate-300">
                          {lab.code}
                        </span>
                        <span className="text-slate-400">• {lab.certObjective}</span>
                      </div>

                      {isOutdated ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Update</span>
                        </span>
                      ) : isDownloaded ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{t('dl.availableOffline')}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          <span>{t('dl.onlineOnly')}</span>
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {lab.title[language]}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lab.subtitle[language]}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatBytes(entry?.byteSize || lab.estimatedBytes)} • v{lab.contentVersion}
                      {entry ? ` • ${formatExpiryDays(entry.expiresAt, language)}` : ''}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLabId(lab.id);
                          navigateTo('labs', { labId: lab.id });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold flex items-center gap-1 transition"
                      >
                        <Play className="w-3 h-3" />
                        <span>{language === 'fr' ? 'Ouvrir' : 'Launch'}</span>
                      </button>

                      {isDownloaded && !isOutdated ? (
                        <button
                          type="button"
                          onClick={() => removeLab(lab.id)}
                          disabled={isBusy}
                          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition"
                          title={language === 'fr' ? 'Supprimer du cache' : 'Remove from offline cache'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => downloadSingleLab(lab)}
                          disabled={isBusy}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold flex items-center gap-1 transition"
                        >
                          <Download className="w-3 h-3" />
                          <span>{isOutdated ? 'Update' : 'Cache'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Course Summary Packs */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'fr'
                  ? 'Packs de Cours & Quiz Hors-Ligne'
                  : 'Offline Course Notes & Quiz Packs'}
              </h2>
            </div>

            <button
              type="button"
              onClick={downloadAllCourses}
              disabled={isBusy || downloadedCourses.length === OFFLINE_COURSE_PACKS.length}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50"
            >
              {downloadedCourses.length === OFFLINE_COURSE_PACKS.length
                ? language === 'fr'
                  ? 'Tous les cours en cache'
                  : 'All Courses Cached'
                : language === 'fr'
                ? 'Télécharger tous les cours'
                : 'Cache All Courses'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {OFFLINE_COURSE_PACKS.map((course) => {
              const cached = downloadedCourseIds.has(course.id);
              return (
                <div
                  key={course.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="font-bold text-cyan-600 dark:text-cyan-400">
                        {course.certBadge}
                      </span>
                      {cached && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{t('dl.availableOffline')}</span>
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {course.title[language]}
                    </h3>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {course.lessons.length} {language === 'fr' ? 'leçons' : 'lessons'} •{' '}
                      {formatBytes(course.estimatedBytes)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                    {cached ? (
                      <button
                        type="button"
                        onClick={() => removeCourse(course.id)}
                        className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-500"
                        title={language === 'fr' ? 'Supprimer' : 'Remove'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => downloadCoursePack(course)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-semibold hover:opacity-90 flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Cache</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Sync Queue Inspector */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t('dl.queueTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'fr'
                  ? 'Les tentatives et opérations hors-ligne sont chiffrées localement et rejouées côté serveur.'
                  : 'Offline attempts and portal writes are encrypted locally and replayed by the server.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
              {(['all', 'pending', 'synced', 'conflict', 'failed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setQueueFilter(f)}
                  className={`px-2.5 py-1 rounded-lg border transition ${
                    queueFilter === f
                      ? 'bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 border-slate-900 dark:border-cyan-500 font-bold'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f === 'all'
                    ? t('common.all')
                    : f === 'pending'
                    ? t('offline.pendingSync')
                    : f === 'synced'
                    ? t('offline.synced')
                    : f === 'conflict'
                    ? `${t('offline.conflicts')} (${conflictCount})`
                    : t('offline.failed')}
                </button>
              ))}

              <button
                type="button"
                onClick={() => syncNow(true)}
                disabled={!isOnline || isSyncing || queueItems.length === 0}
                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{t('offline.syncNow')}</span>
              </button>

              {queueItems.some((q) => q.status === 'synced') && (
                <button
                  type="button"
                  onClick={clearSyncedItems}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {language === 'fr' ? 'Purger synchronisés' : 'Clear Synced'}
                </button>
              )}
            </div>
          </div>

          {filteredQueue.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-slate-500 dark:text-slate-400">
              {language === 'fr'
                ? 'Aucune opération en file d’attente pour ce filtre.'
                : 'No queued operations match this filter.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px]">
                    <th className="py-2 pr-4">Activity</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3 text-right">Local Score</th>
                    <th className="py-2 px-3 text-right">Official Grade</th>
                    <th className="py-2 px-3">Timestamp</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredQueue.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-950/60 transition"
                    >
                      <td className="py-2.5 pr-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {item.title}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {item.id} • v{item.contentVersion}
                          {item.serverMessage ? ` — ${item.serverMessage}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.type}
                      </td>
                      <td className="py-2.5 px-3">
                        {item.status === 'synced' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t('offline.synced')}</span>
                          </span>
                        ) : item.status === 'pending_sync' || item.status === 'syncing' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-bold">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {item.status === 'syncing' ? t('offline.syncing') : t('offline.pendingSync')}
                            </span>
                          </span>
                        ) : item.status === 'conflict' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-bold">
                            <GitCompare className="w-3.5 h-3.5" />
                            <span>Conflict</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-bold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{t('offline.failed')}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {item.localScore !== undefined ? `${item.localScore}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900 dark:text-white">
                        {item.officialScore !== undefined ? `${item.officialScore}%` : 'Pending'}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-500">
                        {new Date(item.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 pl-3 text-right space-x-1.5 whitespace-nowrap">
                        {(item.status === 'conflict' || item.status === 'failed') && (
                          <button
                            type="button"
                            onClick={() => setInspectItem(item)}
                            className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold"
                          >
                            Compare
                          </button>
                        )}
                        {(item.status === 'failed' || item.status === 'pending_sync') && isOnline && (
                          <button
                            type="button"
                            onClick={() => retryItem(item.id)}
                            className="px-2 py-1 rounded bg-slate-900 dark:bg-slate-800 text-white hover:opacity-90 text-[11px]"
                          >
                            Retry
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* PRD 7.2 Offline Capability Matrix */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
            {t('dl.capabilityTitle')}
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-500">
                  <th className="py-2 pr-4">{language === 'fr' ? 'Fonctionnalité' : 'Feature'}</th>
                  <th className="py-2 px-3">{language === 'fr' ? 'Niveau Hors-Ligne' : 'Offline Level'}</th>
                  <th className="py-2 pl-3">{language === 'fr' ? 'Comportement' : 'Behavior'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {OFFLINE_CAPABILITY_MATRIX.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-white">
                      {row.feature[language]}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold">
                      <span
                        className={
                          row.level === 'Full'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : row.level === 'Queued'
                            ? 'text-amber-700 dark:text-amber-300'
                            : row.level === 'Cached'
                            ? 'text-cyan-700 dark:text-cyan-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {row.level}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-400">
                      {row.summary[language]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Side-by-Side Conflict Resolution Inspector Modal */}
      {inspectItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <GitCompare className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('dl.conflictCompareTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2">
                  <div className="text-[11px] font-bold uppercase text-amber-800 dark:text-amber-300">
                    Local Queued Payload
                  </div>
                  <div className="text-slate-900 dark:text-white font-bold">{inspectItem.title}</div>
                  <div className="text-slate-600 dark:text-slate-400">
                    Version: <strong>v{inspectItem.contentVersion}</strong>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 tabular-nums">
                    Local Score: <strong>{inspectItem.localScore !== undefined ? `${inspectItem.localScore}%` : 'N/A'}</strong>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">
                    Queued At: {new Date(inspectItem.createdAt).toLocaleString()}
                  </div>
                  <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-950 text-slate-200 p-2.5 text-[10px]">
                    {JSON.stringify(inspectItem.payload, null, 2)}
                  </pre>
                </div>

                <div className="rounded-xl border border-cyan-300 dark:border-cyan-500/40 bg-cyan-50/70 dark:bg-cyan-950/30 p-4 space-y-2">
                  <div className="text-[11px] font-bold uppercase text-cyan-800 dark:text-cyan-300">
                    Server Canonical State
                  </div>
                  <div className="text-slate-900 dark:text-white font-bold">
                    {inspectItem.serverConflict?.canonicalVersion
                      ? `Canonical v${inspectItem.serverConflict.canonicalVersion}`
                      : `Manifest v${OFFLINE_PACK_MANIFEST_VERSION}`}
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">
                    {inspectItem.serverConflict?.reason || inspectItem.serverMessage || 'Server evaluation rejected or flagged version mismatch.'}
                  </div>
                  {inspectItem.serverConflict?.serverTimestamp && (
                    <div className="text-slate-500 dark:text-slate-400">
                      Server Verified: {new Date(inspectItem.serverConflict.serverTimestamp).toLocaleString()}
                    </div>
                  )}
                  <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-950 text-cyan-200 p-2.5 text-[10px]">
                    {JSON.stringify(inspectItem.serverConflict?.serverSummary || { status: inspectItem.status, message: inspectItem.serverMessage }, null, 2)}
                  </pre>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-xs">
                <button
                  type="button"
                  onClick={async () => {
                    await discardConflictItem(inspectItem.id);
                    setInspectItem(null);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold"
                >
                  {t('dl.discardConflict')}
                </button>
                <button
                  type="button"
                  disabled={!isOnline || isSyncing}
                  onClick={async () => {
                    await resolveConflictRetry(inspectItem.id);
                    setInspectItem(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50"
                >
                  {t('dl.updateAndRetry')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
