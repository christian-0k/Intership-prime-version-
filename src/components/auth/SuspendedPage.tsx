import React from 'react';
import { ShieldAlert, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const SuspendedPage: React.FC = () => {
  const { user, signOut } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="space-y-6 text-slate-900 dark:text-slate-100 font-sans">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div>
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            ACCESS REVOKED
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            {t('suspended.title')}
          </h2>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('suspended.subtitle')}
          </p>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs font-mono">
        <div className="flex items-center justify-between">
          <span className="text-slate-500 uppercase">Account</span>
          <span className="font-bold text-slate-900 dark:text-white truncate max-w-[240px]">
            {user?.email || user?.phoneNumber || user?.id}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500 uppercase">Status</span>
          <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 font-bold uppercase text-[10px]">
            SUSPENDED
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={signOut}
        className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-xs font-semibold transition flex items-center justify-center gap-2"
      >
        <LogOut className="w-3.5 h-3.5" />
        <span>{t('nav.logout')}</span>
      </button>
    </div>
  );
};
