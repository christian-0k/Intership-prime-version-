import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, AlertCircle, Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const SignupPage: React.FC = () => {
  const { navigateTo, signInWithGoogle, signInWithGithub, signUpWithEmail } = useAuth();
  const { t, language } = useLanguage();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim()) {
      setErrorMessage(
        language === 'fr'
          ? 'Veuillez saisir votre nom complet.'
          : 'Please provide your full legal or professional name.'
      );
      return;
    }
    if (!email.includes('@')) {
      setErrorMessage(
        language === 'fr'
          ? 'Veuillez saisir une adresse e-mail valide.'
          : 'Please provide a valid email address.'
      );
      return;
    }
    if (password.length < 8) {
      setErrorMessage(
        language === 'fr'
          ? 'Le mot de passe doit contenir au moins 8 caractères.'
          : 'Password must be at least 8 characters.'
      );
      return;
    }
    if (!agreeTerms) {
      setErrorMessage(
        language === 'fr'
          ? 'Veuillez accepter les conditions d’utilisation.'
          : 'Please accept the acceptable use policy.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await signUpWithEmail(email, password, fullName.trim());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Account registration failed';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'github') => {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      if (provider === 'google') await signInWithGoogle();
      else await signInWithGithub();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'OAuth sign-up failed';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 text-slate-900 dark:text-slate-100 font-sans">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('auth.signUpTitle')}
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          {t('auth.signUpDesc')}
        </p>
      </div>

      {/* Role Governance Notice */}
      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
        <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <span>
          {language === 'fr'
            ? 'Pour la sécurité institutionnelle, les rôles (Étudiant, Tuteur, Instructeur, Staff) sont attribués par un administrateur après inscription.'
            : 'For institutional security, portal roles (Student, Guardian, Instructor, Staff) are verified and assigned by an Administrator after sign-up.'}
        </span>
      </div>

      {/* Social Auth Providers */}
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
          <span>{t('auth.continueGoogle')}</span>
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
          <span>{t('auth.continueGithub')}</span>
        </button>
      </div>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-200 dark:border-slate-800" />
        </div>
        <div className="relative flex justify-center text-[10px] font-mono uppercase">
          <span className="bg-white dark:bg-slate-900 px-2 text-slate-500">
            {t('auth.orEmail')}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 text-xs font-mono">
        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div>
          <label className="text-slate-600 dark:text-slate-400 block mb-1 uppercase">
            {language === 'fr' ? 'Nom Complet' : 'Full Name'}
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Alexandre Mercer"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500 font-sans text-xs"
          />
        </div>

        <div>
          <label className="text-slate-600 dark:text-slate-400 block mb-1 uppercase">
            {language === 'fr' ? 'E-mail Professionnel ou Académique' : 'Work or Academic Email'}
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="alexandre@institution.edu"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500 font-sans text-xs"
          />
        </div>

        <div>
          <label className="text-slate-600 dark:text-slate-400 block mb-1 uppercase">
            {language === 'fr' ? 'Mot de Passe (8+ caractères)' : 'Password (8+ characters)'}
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-3 pr-9 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500 font-sans text-xs"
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

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="terms"
            checked={agreeTerms}
            onChange={(e) => setAgreeTerms(e.target.checked)}
            className="rounded bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-800 accent-emerald-500"
          />
          <label htmlFor="terms" className="text-[11px] text-slate-600 dark:text-slate-400 font-sans">
            {language === 'fr'
              ? 'J’accepte la politique d’utilisation et les conditions de sécurité du laboratoire.'
              : 'I agree to the Acceptable Use Policy and Lab Security Terms.'}
          </label>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold hover:from-emerald-400 hover:to-cyan-400 transition flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <span>
            {isSubmitting
              ? t('common.loading')
              : language === 'fr'
              ? 'Créer un Compte (En Attente)'
              : 'Register Account (Pending Review)'}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <div className="text-center text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800 font-sans">
        {language === 'fr' ? 'Déjà inscrit ?' : 'Already have an account?'}{' '}
        <button
          onClick={() => navigateTo('login')}
          className="text-cyan-600 dark:text-cyan-400 font-bold hover:underline"
        >
          {t('nav.login')}
        </button>
      </div>
    </div>
  );
};
