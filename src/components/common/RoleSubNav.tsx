import React from 'react';
import { LucideIcon } from 'lucide-react';
import { AppView } from '../../types/auth';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export interface RoleNavTab {
  view: AppView;
  label: string;
  labelFr?: string;
  labelKey?: string;
  icon: LucideIcon;
  badge?: string | number;
}

interface RoleSubNavProps {
  tabs: RoleNavTab[];
  activeView: AppView;
  rightSlot?: React.ReactNode;
}

export const RoleSubNav: React.FC<RoleSubNavProps> = ({ tabs, activeView, rightSlot }) => {
  const { navigateTo } = useAuth();
  const { language, t } = useLanguage();

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
      <nav aria-label="Portal sections" className="flex flex-wrap items-center gap-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeView === tab.view;
          const displayLabel =
            language === 'fr' && tab.labelFr
              ? tab.labelFr
              : tab.labelKey
              ? t(tab.labelKey)
              : tab.label;
          return (
            <button
              key={tab.view}
              type="button"
              onClick={() => navigateTo(tab.view)}
              className={`px-3.5 py-2 rounded-lg font-mono text-xs font-semibold transition flex items-center gap-2 border ${
                isActive
                  ? 'bg-slate-900 dark:bg-slate-900 border-cyan-500/60 text-white'
                  : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900/60 hover:border-slate-200 dark:hover:border-slate-800'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-cyan-400' : 'text-slate-500'}`} />
              <span>{displayLabel}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                    isActive
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
    </div>
  );
};
