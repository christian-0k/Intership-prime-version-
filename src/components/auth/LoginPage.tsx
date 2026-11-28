import React, { useEffect, useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  GraduationCap,
  Presentation,
  Wrench,
  Building2,
  ShieldCheck,
  Terminal,
  Briefcase,
  Shield,
  Phone,
  Clock,
} from 'lucide-react';
import { useAuth, DEMO_PERSONAS_ENABLED } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { UserRole } from '../../types/auth';

export const LoginPage: React.FC = () => {
  const {
    navigateTo,
    signInWithEmail,
    sendPhoneOtp,
    verifyPhoneOtp,
    signInWithGoogle,
    signInWithGithub,
    signInAsRole,
    redirectWarning,
    clearRedirectWarning,
  } = useAuth();
  const { t, language } = useLanguage();
  const { settings } = usePlatformConfig();

  const [authTab, setAuthTab] = useState<'email' | 'phone'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [idleExpiredNotice, setIdleExpiredNotice] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem('netmentor_idle_timeout') === '1') {
        setIdleExpiredNotice(true);
        sessionStorage.removeItem('netmentor_idle_timeout');
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    clearRedirectWarning();

    if (!email.trim() || !password) {
      setErrorMessage(
        language === 'fr'
          ? 'Veuillez saisir votre e-mail et votre mot de passe.'
          : 'Please provide both your registered email and password.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    clearRedirectWarning();

    if (!phoneNumber.trim().startsWith('+')) {
      setErrorMessage(
        language === 'fr'
          ? 'Utilisez le format international E.164 (ex. +237600000000).'
          : 'Please enter phone number in E.164 international format (e.g. +15551234567).'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await sendPhoneOtp(phoneNumber, 'recaptcha-container');
      setOtpSent(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send OTP';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (otpCode.trim().length < 6) {
      setErrorMessage(
        language === 'fr' ? 'Entrez le code SMS à 6 chiffres.' : 'Enter the 6-digit SMS code.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await verifyPhoneOtp(otpCode);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid verification code';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'github') => {
    setErrorMessage(null);
    clearRedirectWarning();
    setIsSubmitting(true);
    try {
      if (provider === 'google') await signInWithGoogle();
      else await signInWithGithub();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/account-exists-with-different-credential') {
        setErrorMessage(
          language === 'fr'
            ? 'Un compte existe déjà avec cet e-mail via un autre fournisseur (Google ou GitHub). Veuillez vous connecter avec le fournisseur utilisé initialement.'
            : 'An account already exists with this email under another provider (Google or GitHub). Please sign in using the provider you originally linked.'
        );
      } else {
        const msg = err instanceof Error ? err.message : 'OAuth sign-in failed';
        setErrorMessage(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const personaList: { role: UserRole; title: string; icon: React.ReactNode; color: string }[] = [
    { role: 'student', title: 'Learner (Alex)', icon: <GraduationCap className="w-3.5 h-3.5" />, color: 'hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400' },
    { role: 'instructor', title: 'Instructor (Vance)', icon: <Presentation className="w-3.5 h-3.5" />, color: 'hover:border-cyan-500 hover:text-cyan-600 dark:hover:text-cyan-400' },
    { role: 'lab_tech', title: 'Lab Tech (Elena)', icon: <Wrench className="w-3.5 h-3.5" />, color: 'hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400' },
    { role: 'org_manager', title: 'Org Mgr (Sarah)', icon: <Building2 className="w-3.5 h-3.5" />, color: 'hover:border-purple-500 hover:text-purple-600 dark:hover:text-purple-400' },
    { role: 'manager', title: 'Manager (Nadia)', icon: <Briefcase className="w-3.5 h-3.5" />, color: 'hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400' },
    { role: 'guardian', title: 'Sponsor (Arthur)', icon: <ShieldCheck className="w-3.5 h-3.5" />, color: 'hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400' },
    { role: 'admin', title: 'Admin (Claire)', icon: <Shield className="w-3.5 h-3.5" />, color: 'hover:border-orange-500 hover:text-orange-600 dark:hover:text-orange-400' },
    { role: 'system_admin', title: 'SysAdmin (Root)', icon: <Terminal className="w-3.5 h-3.5" />, color: 'hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400' },
  ];

  return (
    <div className="space-y-5 text-slate-900 dark:text-slate-100 font-sans">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('auth.signInTitle')}
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          {t('auth.signInDesc')}
        </p>
      </div>

      {idleExpiredNotice && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0" />
          <span>{t('sysadmin.idleLogoutNotice')}</span>
        </div>
      )}

      {settings.requireStaff2FA && (
        <div className="p-2.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-300 dark:border-cyan-500/30 text-cyan-800 dark:text-cyan-200 text-[11px] font-mono flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            {language === 'fr'
              ? 'Politique sécurité : 2FA Personnel activée (vérification OAuth/OTP requise).'
              : 'Security Policy: Staff 2FA enforcement enabled (verified OAuth/OTP required).'}
          </span>
        </div>
      )}

      {redirectWarning && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{redirectWarning}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* OAuth Buttons */}
      <div className="grid grid-cols-2 gap-3 font-mono text-xs">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => handleOAuth('google')}
          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium transition disabled:opacity-50"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
          </svg>
          <span>Google</span>
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => handleOAuth('github')}
          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium transition disabled:opacity-50"
        >
          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
            <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
          </svg>
          <span>GitHub</span>
        </button>
      </div>

      {/* Email vs Phone OTP Switcher */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono">
        <button
          type="button"
          onClick={() => {
            setAuthTab('email');
            setErrorMessage(null);
          }}
          className={`py-1.5 rounded-lg font-semibold transition flex items-center justify-center gap-1.5 ${
            authTab === 'email'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Email</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setAuthTab('phone');
            setErrorMessage(null);
          }}
          className={`py-1.5 rounded-lg font-semibold transition flex items-center justify-center gap-1.5 ${
            authTab === 'phone'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Phone className="w-3.5 h-3.5" />
          <span>{t('auth.phoneOtp')}</span>
        </button>
      </div>

      {authTab === 'email' ? (
        <form onSubmit={handleEmailSubmit} className="space-y-4 text-xs font-mono">
          <div>
            <label className="text-slate-600 dark:text-slate-400 block mb-1 uppercase">
              {language === 'fr' ? 'Adresse E-mail' : 'Email Address'}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@institution.edu"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-sans text-xs"
              />
            </div>
          </div>

          <div>
            <label className="text-slate-600 dark:text-slate-400 block mb-1 uppercase">
              {language === 'fr' ? 'Mot de Passe' : 'Password'}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full pl-9 pr-9 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-sans text-xs"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={() => navigateTo('forgot_password')}
              className="text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              {language === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}
            </button>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold hover:from-emerald-400 hover:to-cyan-400 transition flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <span>{isSubmitting ? t('common.loading') : t('nav.login')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      ) : (
        <form onSubmit={otpSent ? handleVerifyOtp : handleSendOtp} className="space-y-4 text-xs font-mono">
          <div>
            <label className="text-slate-600 dark:text-slate-400 block mb-1 uppercase">
              {language === 'fr' ? 'Numéro de Téléphone (E.164)' : 'Phone Number (E.164)'}
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                disabled={otpSent}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+237600000000"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 font-sans text-xs focus:outline-none focus:border-cyan-500 disabled:opacity-60"
              />
            </div>
          </div>

          {otpSent && (
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 uppercase">
                {language === 'fr' ? 'Code de Vérification SMS' : '6-Digit SMS Code'}
              </label>
              <input
                type="text"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono text-sm tracking-widest text-center focus:outline-none focus:border-cyan-500"
              />
            </div>
          )}

          <div id="recaptcha-container" />

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold hover:from-emerald-400 hover:to-cyan-400 transition flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <span>{otpSent ? t('auth.verifyOtp') : t('auth.sendOtp')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {otpSent && (
            <button
              type="button"
              onClick={() => {
                setOtpSent(false);
                setOtpCode('');
              }}
              className="w-full text-center text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              {language === 'fr' ? 'Modifier le numéro' : 'Change phone number'}
            </button>
          )}
        </form>
      )}

      {/* Dev-Only 1-Click Role Preview Personas (strictly hidden in production) */}
      {DEMO_PERSONAS_ENABLED && (
        <div className="pt-2 space-y-3">
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-slate-800" />
            </div>
            <div className="relative flex justify-center text-[10px] font-mono uppercase">
              <span className="bg-white dark:bg-slate-900 px-2 text-slate-500">
                {t('auth.testPersonas')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
            {personaList.map((p) => (
              <button
                key={p.role}
                type="button"
                onClick={() => signInAsRole(p.role)}
                className={`p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-700 dark:text-slate-300 transition flex items-center gap-1.5 ${p.color}`}
              >
                <span className="shrink-0">{p.icon}</span>
                <span className="truncate text-[10px]">{p.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="text-center text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
        {language === 'fr' ? 'Pas encore de compte ?' : "Don't have an account?"}{' '}
        <button
          onClick={() => navigateTo('signup')}
          className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
        >
          {t('nav.signup')}
        </button>
      </div>
    </div>
  );
};
