import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  CheckCheck,
  FileCheck2,
  MessageSquareReply,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { auth } from '../../lib/firebase';
import {
  firestoreService,
  NotificationCategory,
  UserNotificationRecord,
} from '../../services/firestoreService';

const CATEGORY_ICON: Record<NotificationCategory, React.ReactNode> = {
  certificate: <Award className="w-4 h-4 text-emerald-500 shrink-0" />,
  grade: <FileCheck2 className="w-4 h-4 text-cyan-500 shrink-0" />,
  escalation: <MessageSquareReply className="w-4 h-4 text-purple-500 shrink-0" />,
  fault: <Wrench className="w-4 h-4 text-amber-500 shrink-0" />,
  attendance: <CheckCheck className="w-4 h-4 text-blue-500 shrink-0" />,
  guardian: <ShieldAlert className="w-4 h-4 text-indigo-500 shrink-0" />,
  system: <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0" />,
};

export const NotificationBell: React.FC = () => {
  const { user } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline } = useOffline();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [items, setItems] = useState<UserNotificationRecord[]>([]);
  const [busyMarkAll, setBusyMarkAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user || user.status !== 'active' || user.isDemoPersona || !auth.currentUser || !isOnline) {
      setItems([]);
      return;
    }

    const unsub = firestoreService.subscribeUserNotifications(
      user.id,
      (list) => setItems(list),
      () => {
        // Error surfaced gracefully without breaking navbar
      }
    );

    return () => unsub();
  }, [isOnline, user]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);

  const visibleItems = useMemo(
    () => (filter === 'unread' ? items.filter((n) => !n.read) : items),
    [filter, items]
  );

  if (!user || user.status !== 'active') return null;

  const handleNotificationClick = async (item: UserNotificationRecord) => {
    if (!item.read && !user.isDemoPersona && auth.currentUser) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      try {
        await firestoreService.markNotificationRead(item.id, true);
      } catch {
        // Ignore transient offline error
      }
    }
    setOpen(false);
    if (item.targetPath) {
      navigate(item.targetPath);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || busyMarkAll) return;
    setBusyMarkAll(true);
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await firestoreService.markAllNotificationsRead(items);
    } finally {
      setBusyMarkAll(false);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t('notif.title')}
        aria-expanded={open}
        className="relative p-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded bg-emerald-500 text-slate-950 font-mono text-[10px] font-black leading-4 text-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden font-sans">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-slate-900 dark:text-white">
              <Bell className="w-3.5 h-3.5 text-cyan-500" />
              <span>{t('notif.title')}</span>
              {unreadCount > 0 && (
                <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                  ({unreadCount})
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busyMarkAll}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-600 dark:text-cyan-400 hover:underline disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{t('notif.markAllRead')}</span>
              </button>
            )}
          </div>

          <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50 dark:bg-slate-950/60 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-md font-bold transition ${
                filter === 'all'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('notif.all')} ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-2.5 py-1 rounded-md font-bold transition ${
                filter === 'unread'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('notif.unread')} ({unreadCount})
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {filter === 'unread' ? t('notif.emptyUnread') : t('notif.empty')}
              </div>
            ) : (
              visibleItems.map((item) => {
                const title = language === 'fr' ? item.titleFr || item.titleEn : item.titleEn;
                const body = language === 'fr' ? item.bodyFr || item.bodyEn : item.bodyEn;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleNotificationClick(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition ${
                      item.read ? 'opacity-75' : 'bg-cyan-50/40 dark:bg-cyan-950/20'
                    }`}
                  >
                    <div className="mt-0.5">{CATEGORY_ICON[item.category] || CATEGORY_ICON.system}</div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {title}
                        </span>
                        {!item.read && (
                          <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                            {language === 'fr' ? 'Nouveau' : 'New'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 leading-snug">
                        {body}
                      </p>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {item.createdAt ? item.createdAt.slice(0, 16).replace('T', ' ') : ''}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
