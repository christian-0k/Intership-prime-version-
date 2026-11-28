import React, { useState } from 'react';
import { ArrowRight, RefreshCw, AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const VerifyEmailPage: React.FC = () => {
  const { navigateTo, user, refreshSessionClaims } = useAuth();
  const { language } = useLanguage();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const handleCheckVerification = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsChecking(true);
    try {
      if (auth.currentUser) {
        await auth.currentUser.reload();
        if (auth.currentUser.emailVerified) {
          await refreshSessionClaims();
        } else {
          setStatusMessage(
            language === 'fr'
              ? 'Votre adresse e-mail n’est pas encore vérifiée. Vérifiez votre boîte de réception.'
              : 'Email not yet verified. Please click the verification link sent to your inbox.'
          );
        }
      } else {
        navigateTo('login');
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Verification check failed');
    } finally {
      setIsChecking(false);
    }
  };

  const handleResend = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (auth.currentUser) {
        await sendEmailVerification(auth.currentUser);
        setStatusMessage(
          language === 'fr'
            ? 'Nouvel e-mail de vérification envoyé.'
            : 'Verification email resent.'
        );
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to resend email');
    }
  };

  return (
    <div className="space-y-6 text-slate-900 dark:text-slate-100 font-sans">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shrink-0">
          <Mail className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {language === 'fr' ? 'Vérifiez votre e-mail' : 'Verify Your Email'}
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {language === 'fr'
              ? 'Un lien de vérification Firebase a été envoyé à '
              : 'A Firebase verification link has been sent to '}
            <span className="text-cyan-600 dark:text-cyan-400 font-bold">
              {user?.email || auth.currentUser?.email || 'your email address'}
            </span>
            .
          </p>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-300 dark:border-cyan-500/40 text-cyan-800 dark:text-cyan-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="space-y-3">
        <button
          type="button"
          disabled={isChecking}
          onClick={handleCheckVerification}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold font-mono text-xs hover:from-emerald-400 hover:to-cyan-400 transition flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
          <span>
            {language === 'fr' ? 'Vérifier et Continuer' : 'Check Verification & Continue'}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>

        {auth.currentUser && (
          <button
            type="button"
            onClick={handleResend}
            className="w-full py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-mono text-xs transition"
          >
            {language === 'fr' ? 'Renvoyer l’e-mail de vérification' : 'Resend Verification Email'}
          </button>
        )}
      </div>
    </div>
  );
};
