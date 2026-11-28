import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Award,
  FileCheck,
  XCircle,
  Printer,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { DiplomaModal } from '../common/DiplomaModal';
import {
  firestoreService,
  PublicVerifiedCert,
} from '../../services/firestoreService';

export const PublicCertificateVerification: React.FC = () => {
  const { hash: routeHash } = useParams<{ hash?: string }>();
  const navigate = useNavigate();
  useAuth();
  const { language, t } = useLanguage();

  const [inputHash, setInputHash] = useState<string>(routeHash || '');
  const [searchedHash, setSearchedHash] = useState<string>(routeHash || '');
  const [apiCert, setApiCert] = useState<PublicVerifiedCert | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(routeHash));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [diplomaOpen, setDiplomaOpen] = useState<boolean>(false);

  useEffect(() => {
    if (routeHash) {
      setInputHash(routeHash);
      setSearchedHash(routeHash);
    }
  }, [routeHash]);

  useEffect(() => {
    let active = true;
    if (!searchedHash) {
      setApiCert(null);
      setLoading(false);
      setErrorMsg(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    const resolveCertificate = async () => {
      try {
        const found = await firestoreService.verifyCertificatePublic(searchedHash);
        if (!active) return;
        setApiCert(found);
      } catch (err) {
        if (!active) return;
        setApiCert(null);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : language === 'fr'
            ? 'Impossible de joindre le registre de vérification.'
            : 'Unable to reach verification ledger.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void resolveCertificate();

    return () => {
      active = false;
    };
  }, [language, searchedHash]);

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    cert: PublicVerifiedCert;
  } | null>({
    routeKey: `cert-${searchedHash || 'default'}`,
    path: searchedHash ? `/verify/${searchedHash}` : '/verify',
    title: apiCert ? `Certificate: ${apiCert.studentName}` : 'Certificate Verification',
    data: apiCert ? { cert: apiCert } : null,
    enabled: Boolean(apiCert),
  });
  const cert = apiCert || (searchedHash ? cachedSnapshot?.data?.cert || null : null);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputHash.trim();
    setSearchedHash(cleaned);
    if (cleaned) {
      navigate(`/verify/${encodeURIComponent(cleaned)}`);
    } else {
      navigate('/verify');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-mono font-medium text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {language === 'fr'
                ? 'REGISTRE CRYPTOGRAPHIQUE PUBLIC DES TITRES'
                : 'PUBLIC CRYPTOGRAPHIC CREDENTIAL REGISTRY'}
            </span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            {language === 'fr'
              ? 'Vérification Employeur des Certificats'
              : 'Employer Certificate Verification'}
          </h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm max-w-xl mx-auto">
            {language === 'fr'
              ? 'Vérifiez l’authenticité des diplômes, les compétences pratiques validées et l’empreinte cryptographique HMAC directement auprès de notre registre.'
              : "Validate candidates' issued credentials, rubric standing, and cryptographic certificate hashes directly against the institutional registry."}
          </p>
        </div>

        {/* Search Bar */}
        <form
          onSubmit={handleSearch}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-3 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  language === 'fr'
                    ? 'Saisir le hash ou l’identifiant du certificat...'
                    : 'Enter certificate hash or credential ID...'
                }
                value={inputHash}
                onChange={(e) => setInputHash(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono text-xs focus:outline-none focus:border-cyan-500 transition"
              />
            </div>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold font-mono text-xs transition flex items-center justify-center gap-2 shrink-0"
            >
              <FileCheck className="w-4 h-4" />
              <span>{language === 'fr' ? 'Vérifier la Signature' : 'Verify Signature'}</span>
            </button>
          </div>
        </form>

        {/* Verification Result Card */}
        {loading ? (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 space-y-4 animate-pulse">
            <div className="h-5 w-48 bg-slate-800 rounded" />
            <div className="h-7 w-72 bg-slate-800 rounded" />
            <div className="h-24 w-full bg-slate-950 rounded-2xl border border-slate-800" />
          </div>
        ) : errorMsg ? (
          <div className="bg-slate-900 border border-amber-500/40 rounded-3xl p-8 text-center space-y-3">
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
            <h3 className="text-lg font-bold text-white">
              {language === 'fr' ? 'Registre momentanément indisponible' : 'Registry Lookup Unavailable'}
            </h3>
            <p className="text-slate-400 text-xs font-mono max-w-md mx-auto">{errorMsg}</p>
            <button
              type="button"
              onClick={() => setSearchedHash(searchedHash)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-mono text-cyan-400"
            >
              {language === 'fr' ? 'Réessayer' : 'Retry Lookup'}
            </button>
          </div>
        ) : !searchedHash ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-3">
            <ShieldCheck className="w-10 h-10 text-cyan-600 dark:text-cyan-400 mx-auto" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {language === 'fr'
                ? 'Entrez une empreinte de certificat'
                : 'Enter a Credential Hash to Verify'}
            </h3>
            <p className="text-slate-600 dark:text-slate-400 text-xs font-mono max-w-md mx-auto">
              {language === 'fr'
                ? 'Collez l’identifiant ou le hash SHA-256 transmis par le candidat pour contrôler sa validité ou révocation.'
                : 'Paste the certificate ID or SHA-256 hash shared by the candidate or graduate to inspect live issuance and revocation status.'}
            </p>
          </div>
        ) : cert ? (
          <div
            className={`bg-white dark:bg-slate-900 border rounded-3xl p-6 sm:p-8 space-y-6 relative overflow-hidden shadow-xs ${
              cert.status === 'REVOKED'
                ? 'border-rose-500/60'
                : 'border-emerald-500/40'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                    cert.status === 'REVOKED'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-500 dark:text-rose-400'
                      : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {cert.status === 'REVOKED' ? (
                    <XCircle className="w-6 h-6" />
                  ) : (
                    <Award className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
                    <span
                      className={`font-bold ${
                        cert.status === 'REVOKED'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {cert.status === 'REVOKED'
                        ? language === 'fr'
                          ? 'CERTIFICAT RÉVOQUÉ PAR L’AUTORITÉ'
                          : 'CREDENTIAL REVOKED BY ISSUING AUTHORITY'
                        : language === 'fr'
                        ? 'AUTHENTIQUE · SIGNÉ HMAC-SHA256'
                        : 'CRYPTOGRAPHICALLY AUTHENTIC'}
                    </span>
                    <span className="text-slate-400 dark:text-slate-600">·</span>
                    <span className="text-slate-500 dark:text-slate-400">Merkle: {cert.merkleRoot}</span>
                    {isUsingCachedSnapshot && cachedSnapshot && (
                      <>
                        <span className="text-slate-400 dark:text-slate-600">·</span>
                        <span className="text-amber-600 dark:text-amber-300">
                          {language === 'fr' ? 'Cache hors-ligne' : 'Cached Offline'} (
                          {new Date(cachedSnapshot.cachedAt).toLocaleString()})
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                    {cert.status === 'REVOKED'
                      ? language === 'fr'
                        ? 'Certificat Numérique Révoqué'
                        : 'Revoked Digital Certificate'
                      : language === 'fr'
                      ? 'Certificat Numérique Officiel Vérifié'
                      : 'Verified Digital Certificate of Completion'}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={cert.status === 'REVOKED'}
                  onClick={() => setDiplomaOpen(true)}
                  title={
                    cert.status === 'REVOKED' ? t('diploma.revokedWarnTitle') : t('diploma.openBtn')
                  }
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed text-amber-300 text-xs font-mono font-bold transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('diploma.openBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyToClipboard(window.location.href)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-slate-300 hover:text-white text-xs font-mono transition"
                >
                  <Copy className="w-3.5 h-3.5 text-cyan-400" />
                  <span>
                    {copied
                      ? language === 'fr'
                        ? 'Lien copié !'
                        : 'Link Copied!'
                      : language === 'fr'
                      ? 'Copier le lien'
                      : 'Share Public Link'}
                  </span>
                </button>
              </div>
            </div>

            {cert.status === 'REVOKED' && (
              <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-mono flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold uppercase tracking-wide text-rose-300">
                    {t('diploma.revokedWarnTitle')}
                  </div>
                  <p className="mt-1 text-rose-200/90 font-sans">
                    {cert.revocationReason || t('diploma.revokedWarnBody')}
                  </p>
                </div>
              </div>
            )}

            {/* Recipient Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 text-xs font-mono">
              <div className="space-y-3">
                <div>
                  <span className="text-slate-500 block uppercase">
                    {language === 'fr' ? 'Titulaire :' : 'Recipient Name:'}
                  </span>
                  <span className="text-slate-900 dark:text-white font-bold text-base">{cert.studentName}</span>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase">
                    {language === 'fr' ? 'Identifiant Candidat :' : 'Candidate ID:'}
                  </span>
                  <span className="text-cyan-700 dark:text-cyan-400">{cert.studentId}</span>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase">
                    {language === 'fr' ? 'Intitulé du Titre :' : 'Credential Title:'}
                  </span>
                  <span className="text-slate-900 dark:text-white font-medium">{cert.trackTitle}</span>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <span className="text-slate-500 block uppercase">
                    {t('diploma.authorityLabel')}:
                  </span>
                  <span className="text-slate-700 dark:text-slate-300">{cert.certAuthority}</span>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase">
                    {t('diploma.issuedLabel')}:
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 tabular-nums">
                    {cert.issuedDate} ·{' '}
                    {cert.status === 'REVOKED'
                      ? language === 'fr'
                        ? 'RÉVOQUÉ'
                        : 'REVOKED'
                      : language === 'fr'
                      ? 'Validité Permanente'
                      : 'Permanent Validity'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block uppercase">
                    {t('diploma.scoreLabel')}:
                  </span>
                  <span
                    className={
                      cert.status === 'REVOKED'
                        ? 'text-rose-600 dark:text-rose-400 font-bold'
                        : 'text-emerald-700 dark:text-emerald-400 font-bold tabular-nums'
                    }
                  >
                    {cert.status === 'REVOKED'
                      ? language === 'fr'
                        ? 'INVALIDÉ'
                        : 'INVALIDATED'
                      : cert.passScore}
                  </span>
                </div>
              </div>
            </div>

            {/* Practical Skills Verified */}
            <div className="space-y-3">
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                {t('diploma.skillsLabel')}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {cert.skillsVerified.map((skill, sIdx) => (
                  <div
                    key={sIdx}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{skill}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* SHA Hash string */}
            <div className="pt-4 border-t border-slate-800 text-[11px] font-mono text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="truncate">
                Hash: <span className="text-slate-400">{cert.hash}</span>
              </span>
              <span
                className={
                  cert.status === 'REVOKED'
                    ? 'text-rose-400 shrink-0 font-bold'
                    : 'text-emerald-400 shrink-0'
                }
              >
                {cert.status === 'REVOKED'
                  ? 'REVOKED // DO NOT ACCEPT'
                  : 'TAMPER-PROOF // VERIFIED'}
              </span>
            </div>
          </div>
        ) : (
          <div className="bg-slate-900 border border-rose-500/30 rounded-3xl p-8 text-center space-y-3">
            <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" />
            <h3 className="text-lg font-bold text-white">
              {language === 'fr'
                ? 'Empreinte introuvable dans le registre'
                : 'Certificate Hash Not Found in Public Merkle Registry'}
            </h3>
            <p className="text-slate-400 text-xs font-mono max-w-md mx-auto">
              {language === 'fr'
                ? `Le hash "${searchedHash}" ne correspond à aucun certificat authentique délivré par NetMentor.AI.`
                : `The provided hash string "${searchedHash}" does not correspond to an authentic credential issued by NetMentor.AI. Please inspect the hash string or contact academic verification.`}
            </p>
          </div>
        )}
      </div>

      <DiplomaModal
        cert={cert}
        isOpen={diplomaOpen}
        onClose={() => setDiplomaOpen(false)}
      />
    </div>
  );
};
