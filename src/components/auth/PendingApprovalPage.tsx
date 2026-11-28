import React, { useState } from 'react';
import { Clock, CheckCircle2, RefreshCw, LogOut, ShieldCheck, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const PendingApprovalPage: React.FC = () => {
  const { user, refreshSessionClaims, signOut } = useAuth();
  const { t } = useLanguage();

  const [isChecking, setIsChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleRefresh = async () => {
    setIsChecking(true);
    setStatusMessage(null);
    try {
      const res = await refreshSessionClaims();
      if (!res || res.status === 'pending' || !res.role) {
        setStatusMessage(t('pending.stillPending'));
      }
    } catch {
      setStatusMessage(t('pending.stillPending'));
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="space-y-6 text-slate-900 dark:text-slate-100 font-sans">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
          <Clock className="w-5 h-5" />
        </div>
        <div>
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            {t('pending.badge')}
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            {t('pending.title')}
          </h2>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('pending.subtitle')}
          </p>
        </div>
      </div>

      {/* Account Identity Summary */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs font-mono">
        <div className="flex items-center justify-between">
          <span className="text-slate-500 uppercase">Account</span>
          <span className="font-bold text-slate-900 dark:text-white truncate max-w-[240px]">
            {user?.email || user?.phoneNumber || user?.id}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500 uppercase">Status</span>
          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-bold uppercase text-[10px]">
            PENDING REVIEW
          </span>
        </div>
      </div>

      {/* Approval Checklist */}
      <div className="space-y-2.5 text-xs">
        <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{t('pending.step1')}</span>
        </div>
        <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{t('pending.step2')}</span>
        </div>
        <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{t('pending.step3')}</span>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isChecking}
          className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs font-mono transition flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
          <span>{isChecking ? t('pending.checking') : t('pending.refresh')}</span>
        </button>

        <button
          type="button"
          onClick={signOut}
          className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-xs font-semibold transition flex items-center justify-center gap-2"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t('nav.logout')}</span>
        </button>
      </div>
    </div>
  );
};
