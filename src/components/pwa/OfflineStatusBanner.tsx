import React from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  HardDriveDownload,
  AlertTriangle,
  CheckCircle2,
  Clock,
  X,
  FileCheck2,
  GitCompare,
} from 'lucide-react';
import { useOffline } from '../../context/OfflineContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const OfflineStatusBanner: React.FC = () => {
  const {
    isOnline,
    queueItems,
    downloadedLabs,
    visitedSnapshots,
    storage,
    isSyncing,
    syncNotice,
    needRefresh,
    dismissRefresh,
    applyServiceWorkerUpdate,
    syncNow,
    clearSyncNotice,
  } = useOffline();
  const { user, navigateTo } = useAuth();
  const { t } = useLanguage();

  const pendingCount = queueItems.filter(
    (q) => q.status === 'pending_sync' || q.status === 'syncing'
  ).length;
  const syncedCount = queueItems.filter((q) => q.status === 'synced').length;
  const conflictCount = queueItems.filter((q) => q.status === 'conflict').length;
  const failedCount = queueItems.filter((q) => q.status === 'failed').length;

  return (
    <>
      {/* Persistent Offline & Sync Connectivity Bar */}
      <div
        role="status"
        aria-live="polite"
        data-testid="offline-status-banner"
        className={`w-full border-b px-4 py-1.5 text-xs font-mono transition-colors ${
          !isOnline
            ? 'bg-amber-50 dark:bg-amber-950/90 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200'
            : failedCount > 0 || conflictCount > 0
            ? 'bg-rose-50 dark:bg-rose-950/80 border-rose-300 dark:border-rose-500/40 text-rose-900 dark:text-rose-200'
            : 'bg-slate-50 dark:bg-slate-900/95 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
        }`}
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-bold">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span>
                {isOnline ? t('offline.bannerOnline') : t('offline.bannerOffline')}
              </span>
            </span>

            <span className="hidden sm:inline text-slate-300 dark:text-slate-700">|</span>

            <div className="flex items-center gap-3 tabular-nums text-[11px] flex-wrap">
              <span className="inline-flex items-center gap-1">
                <HardDriveDownload className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                <span>{downloadedLabs.length}/8 Labs</span>
              </span>

              <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <FileCheck2 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                <span>
                  {visitedSnapshots.length} {t('offline.visitedPages')}
                </span>
              </span>

              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                <Clock className="w-3 h-3" />
                <span>
                  {pendingCount} {t('offline.pendingSync')}
                </span>
              </span>

              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3" />
                <span>
                  {syncedCount} {t('offline.synced')}
                </span>
              </span>

              {conflictCount > 0 && (
                <button
                  type="button"
                  onClick={() => user && user.status === 'active' && navigateTo('downloads')}
                  className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-bold underline decoration-dotted hover:opacity-80"
                >
                  <GitCompare className="w-3 h-3" />
                  <span>
                    {conflictCount} {t('offline.conflicts')}
                  </span>
                </button>
              )}

              {failedCount > 0 && (
                <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-semibold">
                  <AlertTriangle className="w-3 h-3" />
                  <span>
                    {failedCount} {t('offline.failed')}
                  </span>
                </span>
              )}

              {storage.isNearQuota && (
                <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-bold">
                  <AlertTriangle className="w-3 h-3" />
                  <span>{t('offline.quotaWarning')} ({storage.budgetPercent}%)</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isOnline && (pendingCount > 0 || failedCount > 0) && (
              <button
                type="button"
                onClick={() => syncNow(true)}
                disabled={isSyncing}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? t('offline.syncing') : t('offline.syncNow')}</span>
              </button>
            )}

            {user && user.status === 'active' && (
              <button
                type="button"
                onClick={() => navigateTo('downloads')}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-[11px] transition"
              >
                <HardDriveDownload className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                <span>{t('offline.openManager')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sync Result Notice Bar */}
      {syncNotice && (
        <div className="bg-cyan-50 dark:bg-cyan-950/90 border-b border-cyan-200 dark:border-cyan-500/30 px-4 py-1.5 text-xs font-mono text-cyan-900 dark:text-cyan-200">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={clearSyncNotice}
              className="p-0.5 hover:opacity-75 rounded"
              aria-label={t('pwa.close')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Service Worker Update Prompt Toast */}
      {needRefresh && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-xl bg-slate-900 dark:bg-slate-800 border border-cyan-500/40 px-4 py-2.5 text-xs font-mono text-white shadow-2xl">
          <span>{t('pwa.updateAvailable')}</span>
          <button
            type="button"
            onClick={() => applyServiceWorkerUpdate()}
            className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold transition"
          >
            {t('pwa.reloadUpdate')}
          </button>
          <button
            type="button"
            onClick={dismissRefresh}
            className="p-1 text-slate-400 hover:text-white"
            aria-label={t('pwa.close')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
