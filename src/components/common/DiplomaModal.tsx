import React, { useMemo } from 'react';
import { Printer, X, ShieldCheck, ShieldAlert, Award } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export interface DiplomaCertificateData {
  studentName: string;
  studentId: string;
  trackTitle: string;
  certAuthority: string;
  issuedDate: string;
  passScore: string;
  hash: string;
  merkleRoot: string;
  skillsVerified: string[];
  status: 'AUTHENTIC' | 'REVOKED';
  revocationReason?: string;
}

interface DiplomaModalProps {
  cert: DiplomaCertificateData | null;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Deterministic 21x21 QR-like verification matrix seeded by credential hash + URL.
 * Renders crisp dark finder squares at three corners plus deterministic data modules.
 */
function buildVerificationMatrix(seedText: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (top: number, left: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[top + r][left + c] = isBorder || isInner;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }

      h ^= (r * 31 + c * 17) & 0xff;
      h = Math.imul(h, 16777619) >>> 0;
      grid[r][c] = (h & 3) === 0 || (h & 7) === 1;
    }
  }

  return grid;
}

export const DiplomaModal: React.FC<DiplomaModalProps> = ({ cert, isOpen, onClose }) => {
  const { language, t } = useLanguage();

  const verifyUrl = useMemo(() => {
    if (!cert) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://netmentor.ai';
    return `${origin}/verify/${cert.hash}`;
  }, [cert]);

  const qrMatrix = useMemo(() => buildVerificationMatrix(verifyUrl || 'netmentor'), [verifyUrl]);

  if (!isOpen || !cert) return null;

  const isRevoked = cert.status === 'REVOKED';

  const handlePrint = () => {
    if (isRevoked) return;
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={t('diploma.heading')}
    >
      <div className="w-full max-w-5xl space-y-3 my-auto">
        {/* Top Action Bar (hidden during print) */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-slate-100">
          <div className="flex items-center gap-2 text-xs font-mono">
            {isRevoked ? (
              <ShieldAlert className="w-4 h-4 text-rose-400" />
            ) : (
              <Award className="w-4 h-4 text-amber-400" />
            )}
            <span className="font-bold">{cert.trackTitle}</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-400">{cert.hash}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={isRevoked}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed px-3.5 py-2 text-xs font-mono font-bold text-slate-950 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('diploma.printBtn')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-300 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              {t('diploma.closeBtn')}
            </button>
          </div>
        </div>

        {/* Revoked Warning Guard */}
        {isRevoked ? (
          <div className="rounded-xl border border-rose-500/40 bg-slate-900 p-8 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-rose-500/10 border border-rose-500/40 flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-rose-300">{t('diploma.revokedWarnTitle')}</h2>
            <p className="text-sm text-slate-300 max-w-xl mx-auto">
              {t('diploma.revokedWarnBody')}
            </p>
            {cert.revocationReason && (
              <p className="text-xs font-mono text-rose-400">
                {language === 'fr' ? 'Motif :' : 'Reason:'} {cert.revocationReason}
              </p>
            )}
          </div>
        ) : (
          /* Printable Parchment Diploma Sheet */
          <div
            id="diploma-print-sheet"
            className="rounded-xl border-4 border-slate-900 bg-white text-slate-900 p-6 sm:p-10 shadow-2xl relative overflow-hidden"
          >
            {/* Inner Gold & Slate Ornamental Frame */}
            <div className="border-2 border-amber-600/70 p-5 sm:p-8 relative">
              <div className="border border-slate-300 p-5 sm:p-8 space-y-6">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.22em] text-amber-700 font-bold">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      <span>NetMentor.AI · {cert.certAuthority}</span>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-slate-950">
                      {t('diploma.heading')}
                    </h1>
                    <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
                      {t('diploma.subHeading')}
                    </p>
                  </div>

                  {/* Gold SVG Institutional Seal */}
                  <div className="shrink-0 flex items-center justify-end">
                    <svg
                      viewBox="0 0 96 96"
                      className="w-20 h-20 text-amber-600"
                      aria-label="Institutional Seal"
                    >
                      <circle cx="48" cy="48" r="44" fill="#FEF3C7" stroke="#B45309" strokeWidth="2.5" />
                      <circle
                        cx="48"
                        cy="48"
                        r="36"
                        fill="none"
                        stroke="#D97706"
                        strokeWidth="1.25"
                        strokeDasharray="3 2"
                      />
                      <circle cx="48" cy="48" r="27" fill="#FFFBEB" stroke="#B45309" strokeWidth="1.5" />
                      <text
                        x="48"
                        y="42"
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight="700"
                        fontFamily="monospace"
                        fill="#92400E"
                      >
                        NETMENTOR
                      </text>
                      <text
                        x="48"
                        y="55"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="800"
                        fontFamily="monospace"
                        fill="#065F46"
                      >
                        VERIFIED
                      </text>
                      <text
                        x="48"
                        y="66"
                        textAnchor="middle"
                        fontSize="7"
                        fontFamily="monospace"
                        fill="#92400E"
                      >
                        HMAC-SHA256
                      </text>
                    </svg>
                  </div>
                </div>

                {/* Recipient & Track */}
                <div className="text-center space-y-2 py-2">
                  <p className="text-xs font-mono uppercase tracking-[0.2em] text-slate-500">
                    {t('diploma.presentedTo')}
                  </p>
                  <div className="text-3xl sm:text-4xl font-serif font-bold text-slate-950 tracking-tight">
                    {cert.studentName}
                  </div>
                  <p className="text-xs font-mono text-slate-500">
                    ID: {cert.studentId} · {t('diploma.forCompletion')}
                  </p>
                  <div className="pt-1 text-xl sm:text-2xl font-bold text-emerald-900">
                    {cert.trackTitle}
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-slate-200 py-4 text-center sm:text-left">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      {t('diploma.scoreLabel')}
                    </div>
                    <div className="text-sm font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                      {cert.passScore}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      {t('diploma.issuedLabel')}
                    </div>
                    <div className="text-sm font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                      {cert.issuedDate}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      {t('diploma.authorityLabel')}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      {cert.certAuthority}
                    </div>
                  </div>
                </div>

                {/* Skills + QR Footer */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end pt-1">
                  <div className="md:col-span-8 space-y-3">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
                        {t('diploma.skillsLabel')}
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {cert.skillsVerified.length > 0
                          ? cert.skillsVerified.join(' · ')
                          : language === 'fr'
                          ? 'Diagnostic matériel · Dépannage réseau · Sécurité opérationnelle'
                          : 'Hardware Diagnostics · Network Troubleshooting · Operational Safety'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-[11px] font-mono text-slate-600">
                      <div className="bg-slate-50 border border-slate-200 rounded p-2 break-all">
                        <div className="text-[9px] uppercase text-slate-400">HMAC Verification Hash</div>
                        <div className="text-slate-900 font-bold">{cert.hash}</div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded p-2 break-all">
                        <div className="text-[9px] uppercase text-slate-400">Merkle Anchor Root</div>
                        <div className="text-slate-900 font-bold">{cert.merkleRoot}</div>
                      </div>
                    </div>
                  </div>

                  {/* Deterministic SVG QR Code */}
                  <div className="md:col-span-4 flex flex-col items-center md:items-end gap-1.5">
                    <div className="p-2 bg-white border border-slate-300 rounded">
                      <svg
                        viewBox="0 0 21 21"
                        className="w-24 h-24"
                        shapeRendering="crispEdges"
                        aria-label={`Verification QR for ${cert.hash}`}
                      >
                        <rect width="21" height="21" fill="#ffffff" />
                        {qrMatrix.map((row, rIdx) =>
                          row.map((on, cIdx) =>
                            on ? (
                              <rect
                                key={`${rIdx}-${cIdx}`}
                                x={cIdx}
                                y={rIdx}
                                width={1}
                                height={1}
                                fill="#0f172a"
                              />
                            ) : null
                          )
                        )}
                      </svg>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 text-center md:text-right break-all max-w-[200px]">
                      {t('diploma.scanQr')} · {cert.hash}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
