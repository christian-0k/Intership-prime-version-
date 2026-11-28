import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  ExternalLink,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { PublicPortfolioRecord } from '../../../shared/phase5';
import { CertificateRecordItem, firestoreService } from '../../services/firestoreService';
import { DiplomaCertificateData, DiplomaModal } from '../common/DiplomaModal';

export const PublicPortfolioView: React.FC = () => {
  const { uid = '' } = useParams<{ uid: string }>();
  const { navigateTo } = useAuth();
  const { language, t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [portfolio, setPortfolio] = useState<PublicPortfolioRecord | null>(null);
  const [certificates, setCertificates] = useState<CertificateRecordItem[]>([]);
  const [selectedDiploma, setSelectedDiploma] = useState<DiplomaCertificateData | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadPortfolio = async () => {
      setLoading(true);
      try {
        if (!uid.trim()) {
          setPortfolio(null);
          return;
        }
        const resp = await fetch(`/api/public/portfolio/${encodeURIComponent(uid)}`).catch(() => null);
        if (resp && resp.ok) {
          const data = await resp.json();
          if (mounted) {
            setPortfolio(data.portfolio || null);
            setCertificates(Array.isArray(data.certificates) ? data.certificates : []);
          }
          return;
        }

        // Starter Tier direct client Firestore read
        const direct = await firestoreService.getPublicPortfolio(uid);
        if (mounted) {
          if (direct.portfolio && direct.portfolio.enabled) {
            setPortfolio(direct.portfolio);
            setCertificates(direct.certificates);
          } else {
            setPortfolio(null);
            setCertificates([]);
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void loadPortfolio();
    return () => {
      mounted = false;
    };
  }, [uid]);

  if (loading) {
    return (
      <div className="min-h-[65vh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center font-mono text-xs text-slate-500 gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-cyan-500" />
        <span>
          {language === 'fr' ? 'Chargement du portfolio vérifié...' : 'Loading verified portfolio...'}
        </span>
      </div>
    );
  }

  if (!portfolio) {
    return (
      <div className="min-h-[65vh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center px-4 py-16">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <Lock className="w-10 h-10 text-slate-400 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {language === 'fr'
              ? 'Portfolio Privé ou Introuvable'
              : 'Portfolio Private or Unavailable'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {language === 'fr'
              ? 'Ce candidat n’a pas encore activé son portfolio public ou a révoqué le partage.'
              : 'This learner has not enabled public portfolio sharing or has set their showcase back to private.'}
          </p>
          <button
            type="button"
            onClick={() => navigateTo('verify_cert')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 font-mono text-xs font-bold"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t('nav.verify')}</span>
          </button>
        </div>
      </div>
    );
  }

  const headline =
    language === 'fr'
      ? portfolio.headlineFr || portfolio.headlineEn
      : portfolio.headlineEn || portfolio.headlineFr;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Editorial Split Header */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-sm">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>{t('portfolio.verifiedHeading')}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {portfolio.displayName}
            </h1>
            {headline && (
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {headline}
              </p>
            )}
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {t('portfolio.privacyNote')}
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-6 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-4 lg:pt-0 lg:pl-8 shrink-0">
            <div>
              <div className="text-[11px] font-mono text-slate-500 uppercase">
                {language === 'fr' ? 'Préparation Cert.' : 'Cert Readiness'}
              </div>
              <div className="text-3xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                {portfolio.certReadiness}%
              </div>
            </div>
            <div>
              <div className="text-[11px] font-mono text-slate-500 uppercase">
                {language === 'fr' ? 'Labos Validés' : 'Labs Cleared'}
              </div>
              <div className="text-3xl font-extrabold font-mono text-cyan-600 dark:text-cyan-400 tabular-nums">
                {portfolio.completedLabs}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-mono text-slate-500 uppercase">
                {language === 'fr' ? 'Parcours' : 'Track'}
              </div>
              <div className="text-sm font-bold font-mono uppercase text-slate-900 dark:text-white">
                {portfolio.track}
              </div>
            </div>
          </div>
        </section>

        {/* Domain Mastery Bars */}
        {portfolio.domainScores.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {language === 'fr' ? 'Maîtrise par Domaine Technique' : 'Verified Domain Mastery'}
            </h2>
            <div className="grid sm:grid-cols-2 gap-5">
              {portfolio.domainScores.map((ds) => (
                <div key={ds.domain} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {ds.domain}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {ds.masteryPercent}% · {ds.evidenceCount}{' '}
                      {language === 'fr' ? 'évaluations' : 'assessments'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-cyan-500 dark:bg-cyan-400"
                      style={{ width: `${Math.max(4, Math.min(100, ds.masteryPercent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Verified Credentials */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              <span>
                {language === 'fr' ? 'Certificats Authentiques' : 'Verified AUTHENTIC Credentials'}
              </span>
            </h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {certificates.length}
            </span>
          </div>

          {certificates.length === 0 ? (
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {language === 'fr'
                ? 'Aucun certificat émis pour le moment — les compétences techniques ci-dessus reflètent les évaluations complétées.'
                : 'No issued graduation diplomas listed yet — verified domain metrics above reflect completed assessments.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {certificates.map((cert) => (
                <div
                  key={cert.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      <span>{cert.trackTitle}</span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {cert.certAuthority} · {cert.issuedDate} · {cert.passScore} ·{' '}
                      <span className="text-cyan-600 dark:text-cyan-400">{cert.hash}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedDiploma({
                          studentName: portfolio.displayName,
                          studentId: portfolio.uid,
                          trackTitle: cert.trackTitle,
                          certAuthority: cert.certAuthority || 'NetMentor.AI Credentials Board',
                          issuedDate: cert.issuedDate,
                          passScore: cert.passScore || 'Verified',
                          hash: cert.hash,
                          merkleRoot: '0xNM_VERIFIED',
                          skillsVerified: portfolio.clearedLabTitles || [],
                          status: cert.status,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-xs font-mono font-bold text-slate-700 dark:text-slate-200"
                    >
                      {language === 'fr' ? 'Voir Diplôme' : 'View Diploma'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('verify_cert', { hash: cert.hash })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold"
                    >
                      <span>{language === 'fr' ? 'Vérifier' : 'Verify Hash'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Cleared Labs List */}
        {portfolio.clearedLabTitles.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Terminal className="w-5 h-5 text-emerald-500" />
              <span>
                {language === 'fr' ? 'Travaux Pratiques Validés' : 'Cleared Practical Labs'}
              </span>
            </h2>
            <div className="grid sm:grid-cols-2 gap-2.5 text-xs font-mono text-slate-700 dark:text-slate-300">
              {portfolio.clearedLabTitles.map((title) => (
                <div key={title} className="flex items-center gap-2 py-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="truncate">{title}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <DiplomaModal
        cert={selectedDiploma}
        isOpen={Boolean(selectedDiploma)}
        onClose={() => setSelectedDiploma(null)}
      />
    </div>
  );
};
