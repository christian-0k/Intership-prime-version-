import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { AppView, UserRole } from '../../types/auth';
import { ROLE_DEFAULT_VIEW, ROLE_PERMITTED_VIEWS, VIEW_TO_PATH } from '../../routes/routeConfig';

const STAFF_2FA_ROLES: UserRole[] = ['instructor', 'lab_tech', 'org_manager', 'manager', 'admin'];

const AuthLoadingSkeleton: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center p-8">
    <div className="w-full max-w-md space-y-4 animate-pulse">
      <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded-lg w-2/3 mx-auto" />
      <div className="h-32 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl" />
    </div>
  </div>
);

export const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady, setRedirectWarning } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  useEffect(() => {
    if (authReady && !user) {
      setRedirectWarning(t('auth.authRequired'));
    }
  }, [authReady, user, setRedirectWarning, t]);

  if (!authReady) {
    return <AuthLoadingSkeleton />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
};

export const RequireApproved: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return <AuthLoadingSkeleton />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (user.status === 'suspended') {
    return <Navigate to="/suspended" replace />;
  }

  if (user.status === 'pending' || !user.role) {
    return <Navigate to="/pending-approval" replace />;
  }

  return <>{children}</>;
};

interface RequireRoleProps {
  view: AppView;
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}

export const RequireRole: React.FC<RequireRoleProps> = ({ view, allowedRoles, children }) => {
  const { user, authReady, setRedirectWarning, completeStaffTwoFactor } = useAuth();
  const { settings } = usePlatformConfig();
  const { t } = useLanguage();
  const location = useLocation();
  const [totpCode, setTotpCode] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaError, setTwoFaError] = useState<string | null>(null);

  const isAuthorized = Boolean(
    user &&
      user.status === 'active' &&
      user.role &&
      (allowedRoles ? allowedRoles.includes(user.role) : ROLE_PERMITTED_VIEWS[user.role]?.includes(view))
  );

  useEffect(() => {
    if (authReady && user && user.status === 'active' && user.role && !isAuthorized) {
      setRedirectWarning(t('auth.rbacNotice'));
    }
  }, [authReady, user, isAuthorized, setRedirectWarning, t]);

  if (!authReady) {
    return <AuthLoadingSkeleton />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (user.status === 'suspended') {
    return <Navigate to="/suspended" replace />;
  }

  if (user.status === 'pending' || !user.role) {
    return <Navigate to="/pending-approval" replace />;
  }

  if (!isAuthorized) {
    const fallbackPath = VIEW_TO_PATH[ROLE_DEFAULT_VIEW[user.role]] || '/';
    return <Navigate to={fallbackPath} replace />;
  }

  const requiresTwoFaGate =
    settings.requireStaff2FA &&
    !user.isDemoPersona &&
    user.role !== 'system_admin' &&
    STAFF_2FA_ROLES.includes(user.role) &&
    !user.twoFactorVerified;

  if (requiresTwoFaGate) {
    const handleVerify2fa = async (e: React.FormEvent) => {
      e.preventDefault();
      setTwoFaBusy(true);
      setTwoFaError(null);
      try {
        await completeStaffTwoFactor(totpCode);
      } catch (err) {
        setTwoFaError(err instanceof Error ? err.message : '2FA verification failed.');
      } finally {
        setTwoFaBusy(false);
      }
    };

    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <form
          onSubmit={handleVerify2fa}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 font-mono text-xs"
        >
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold uppercase">
            <ShieldCheck className="w-4 h-4" />
            <span>{t('sysadmin.twoFaTitle')}</span>
          </div>
          <p className="font-sans text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('sysadmin.twoFaDesc')}
          </p>
          {typeof navigator !== 'undefined' && navigator.onLine === false && (
            <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[11px]">
              Offline detected: Initial staff 2FA verification requires an active connection. Once verified online, your session unlocks offline continuity automatically.
            </div>
          )}
          <div>
            <label className="block text-[11px] text-slate-500 uppercase mb-1">
              6-Digit Authenticator Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              placeholder="123456"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white tracking-widest text-sm"
            />
          </div>
          {twoFaError && (
            <div className="text-[11px] text-rose-600 dark:text-rose-400">{twoFaError}</div>
          )}
          <button
            type="submit"
            disabled={twoFaBusy || totpCode.length !== 6}
            className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 font-bold hover:opacity-90 disabled:opacity-50"
          >
            {twoFaBusy ? '...' : t('sysadmin.twoFaVerifyBtn')}
          </button>
        </form>
      </div>
    );
  }

  return <>{children}</>;
};
