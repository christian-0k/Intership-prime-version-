import { useEffect, useRef, useState } from 'react';
import { useOffline } from '../context/OfflineContext';
import type { DecryptedPageSnapshot } from '../services/offlineDb';

interface UseVisitedPageCacheOptions<T> {
  routeKey: string;
  path: string;
  title: string;
  data: T;
  enabled?: boolean;
}

/**
 * Visit-Once Auto-Cache Hook:
 * - While online (`isOnline === true` and `enabled !== false`), encrypts and stores the visited page's
 *   hydrated dataset inside IndexedDB `page_snapshots` under the active user scope (14-day TTL, 150 MB cap).
 * - Immediately loads any previously cached snapshot so reloading or revisiting while offline
 *   renders the last verified copy seamlessly.
 */
export function useVisitedPageCache<T = unknown>({
  routeKey,
  path,
  title,
  data,
  enabled = true,
}: UseVisitedPageCacheOptions<T>) {
  const { isOnline, scope, recordPageSnapshot, getPageSnapshot } = useOffline();
  const [cachedSnapshot, setCachedSnapshot] = useState<DecryptedPageSnapshot<T> | null>(null);
  const serializedRef = useRef<string>('');

  useEffect(() => {
    let active = true;
    void (async () => {
      const snap = await getPageSnapshot<T>(routeKey);
      if (active && snap) {
        setCachedSnapshot(snap);
      }
    })();
    return () => {
      active = false;
    };
  }, [getPageSnapshot, routeKey, scope]);

  useEffect(() => {
    if (!enabled || !isOnline) return;
    let encoded = '';
    try {
      encoded = JSON.stringify(data);
    } catch {
      return;
    }
    if (!encoded || encoded === serializedRef.current) return;

    const timer = window.setTimeout(() => {
      serializedRef.current = encoded;
      void recordPageSnapshot({ routeKey, path, title, data }).then((snap) => {
        if (snap) {
          setCachedSnapshot(snap);
        }
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [data, enabled, isOnline, path, recordPageSnapshot, routeKey, title]);

  return {
    cachedSnapshot,
    isUsingCachedSnapshot: !isOnline && Boolean(cachedSnapshot),
  };
}
