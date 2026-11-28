import React, { useState } from 'react';
import {
  Search,
  ShieldCheck,
  CheckCircle2,
  Lock,
  ExternalLink,
  AlertCircle,
  Loader2,
  XCircle,
} from 'lucide-react';
import {
  firestoreService,
  PublicVerifiedCert,
} from '../../services/firestoreService';

interface Props {
  onSelectCert?: (hash: string) => void;
}

export const CredentialLookupWidget: React.FC<Props> = ({ onSelectCert }) => {
  const [searchHash, setSearchHash] = useState('');
  const [certResult, setCertResult] = useState<PublicVerifiedCert | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runLookup = async (rawHash: string) => {
    const clean = rawHash.trim();
    if (!clean) return;
    setLoading(true);
    setErrorMsg(null);
    setHasSearched(true);
    try {
      const found = await firestoreService.verifyCertificatePublic(clean);
      setCertResult(found);
    } catch (err) {
      setCertResult(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach verification registry.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLookup = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    void runLookup(searchHash);
  };

  return (
    <div className="glass-panel rounded-2xl overflow-hidden p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200/80 dark:border-white/10">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-base">
              Public Employer Certificate Verification
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cryptographically authenticated against the live NetMentor.AI credential ledger.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
          <Lock className="w-3.5 h-3.5" />
          <span>Tamper-Proof Ledger</span>
        </div>
      </div>

      {/* Input Search Form */}
      <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchHash}
            onChange={(e) => setSearchHash(e.target.value)}
            placeholder="Enter SHA-256 certificate hash or credential ID..."
            className="w-full glass-input rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm font-mono placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !searchHash.trim()}
          className="px-5 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 border border-emerald-500/30 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ShieldCheck className="w-4 h-4" />
          )}
          <span>{loading ? 'Verifying...' : 'Verify Credential'}</span>
        </button>
      </form>

      {/* Verification States */}
      {loading ? (
        <div className="p-5 rounded-xl bg-slate-50/90 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-3 animate-pulse">
          <div className="h-4 w-44 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-5 w-72 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-3 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
        </div>
      ) : errorMsg ? (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => void runLookup(searchHash)}
            className="underline font-semibold shrink-0"
          >
            Retry
          </button>
        </div>
      ) : hasSearched && certResult ? (
        <div
          className={`p-5 rounded-xl bg-slate-50/90 dark:bg-slate-950/80 border space-y-4 shadow-md dark:shadow-lg ${
            certResult.status === 'REVOKED'
              ? 'border-rose-500/40'
              : 'border-emerald-500/30'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                  certResult.status === 'REVOKED'
                    ? 'text-rose-700 dark:text-rose-300 bg-rose-500/15 border-rose-500/30'
                    : 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                }`}
              >
                {certResult.status === 'REVOKED' ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                {certResult.status === 'REVOKED'
                  ? 'CREDENTIAL REVOKED'
                  : 'OFFICIALLY AUTHENTICATED'}
              </div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white mt-1">
                {certResult.trackTitle}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Awarded to{' '}
                <span className="font-semibold text-sky-700 dark:text-cyan-300">
                  {certResult.studentName}
                </span>{' '}
                (ID: {certResult.studentId})
              </p>
            </div>

            <div className="text-right sm:border-l sm:border-slate-200 dark:sm:border-white/10 sm:pl-4 space-y-0.5 tabular-nums">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider font-mono">
                Issued Date
              </div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {certResult.issuedDate}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                Standing: {certResult.passScore}
              </div>
            </div>
          </div>

          {certResult.skillsVerified.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/10">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Verified Technical Competencies
              </div>
              <div className="flex flex-wrap gap-1.5">
                {certResult.skillsVerified.map((skill, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-0.5 rounded-md bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200 shadow-xs"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 gap-2">
            <div className="truncate max-w-sm">
              <span className="text-slate-400 dark:text-slate-500 mr-1">Hash:</span>
              <span className="text-slate-700 dark:text-slate-300">
                {certResult.hash.slice(0, 32)}
                {certResult.hash.length > 32 ? '...' : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectCert?.(certResult.hash)}
              className="text-sky-600 dark:text-cyan-400 hover:underline flex items-center gap-1 font-sans text-xs font-medium"
            >
              <span>View Full Verification Record</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      ) : hasSearched && !certResult ? (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            No active credential matched "{searchHash.trim()}". Verify the certificate hash with the issuing institution or open the verification registry.
          </span>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Paste an employer-supplied certificate hash or ID above to verify authenticity against live Firestore records.
          </span>
          <button
            type="button"
            onClick={() => onSelectCert?.('')}
            className="text-sky-600 dark:text-cyan-400 hover:underline font-medium shrink-0 flex items-center gap-1"
          >
            <span>Open Registry Page</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};
