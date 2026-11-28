import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, QrCode, RefreshCw, StopCircle, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { auth, getAuthHeaders } from '../../lib/firebase';
import { generateSessionCode, type AttendanceSessionRecord } from '../../../shared/phase5';
import { firestoreService } from '../../services/firestoreService';
import { QrMatrixSvg } from '../../utils/qrMatrix';

interface LiveQrSessionPanelProps {
  defaultCohortId?: string;
  defaultBay?: string;
  defaultReservationId?: string;
  cohortOptions?: Array<{ id: string; label: string }>;
  bayOptions?: string[];
  onSessionChanged?: (session: AttendanceSessionRecord | null) => void;
}

export const LiveQrSessionPanel: React.FC<LiveQrSessionPanelProps> = ({
  defaultCohortId = 'CCNA-2026-ALPHA',
  defaultBay = '',
  defaultReservationId = '',
  cohortOptions = [
    { id: 'CCNA-2026-ALPHA', label: 'CCNA-2026-ALPHA · Routing & Switching' },
    { id: 'APLUS-2026-BETA', label: 'APLUS-2026-BETA · Hardware Maintenance' },
  ],
  bayOptions = ['Bench A-01', 'Bench A-02', 'Bench B-01', 'Bench C-04'],
  onSessionChanged,
}) => {
  const { user } = useAuth();
  const { language, t } = useLanguage();

  const [cohortId, setCohortId] = useState(defaultCohortId);
  const [bay, setBay] = useState(defaultBay);
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [activeSession, setActiveSession] = useState<AttendanceSessionRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const onSessionChangedRef = React.useRef(onSessionChanged);
  onSessionChangedRef.current = onSessionChanged;

  useEffect(() => {
    let mounted = true;
    const loadSessions = async () => {
      try {
        const list = await firestoreService.listAttendanceSessions();
        if (!mounted) return;
        const current = list.find(
          (s) =>
            s.active &&
            new Date(s.expiresAt).getTime() > Date.now() &&
            (!defaultBay || s.bay === defaultBay || s.cohortId === cohortId)
        );
        if (current) {
          setActiveSession(current);
          onSessionChangedRef.current?.(current);
        }
      } catch {
        // Ignore if session listing unavailable
      }
    };
    void loadSessions();
    return () => {
      mounted = false;
    };
  }, [cohortId, defaultBay]);

  useEffect(() => {
    if (!activeSession?.active) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeSession?.active]);

  const checkInUrl = useMemo(() => {
    if (!activeSession) return '';
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://netmentor.ai';
    return `${origin}/check-in/${activeSession.code}`;
  }, [activeSession]);

  const remainingSeconds = useMemo(() => {
    if (!activeSession) return 0;
    return Math.max(0, Math.floor((new Date(activeSession.expiresAt).getTime() - nowMs) / 1000));
  }, [activeSession, nowMs]);

  const handleStartSession = async () => {
    if (!user?.id) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      let createdSession: AttendanceSessionRecord | null = null;
      if (auth.currentUser) {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/attendance/sessions', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            cohortId,
            bay: bay || undefined,
            reservationId: defaultReservationId || undefined,
            durationMinutes,
            hostName: user.name,
          }),
        });
        const body = await resp.json().catch(() => ({}));
        if (resp.ok && body.session) {
          createdSession = body.session as AttendanceSessionRecord;
        }
      }

      const fallbackSession: AttendanceSessionRecord = createdSession || {
        id: `atts_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        cohortId,
        hostUid: user.id,
        hostName: user.name,
        hostRole: user.role || 'instructor',
        ...(bay ? { bay } : {}),
        ...(defaultReservationId ? { reservationId: defaultReservationId } : {}),
        code: generateSessionCode(),
        active: true,
        durationMinutes,
        checkInCount: 0,
        expiresAt: new Date(Date.now() + durationMinutes * 60_000).toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const saved = await firestoreService.saveAttendanceSession(fallbackSession);
      setActiveSession(saved);
      onSessionChanged?.(saved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start live QR session');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseSession = async () => {
    if (!activeSession) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (auth.currentUser) {
        const headers = await getAuthHeaders();
        await fetch(`/api/attendance/sessions/${activeSession.id}/close`, {
          method: 'POST',
          headers,
        }).catch(() => undefined);
      }
      await firestoreService.closeAttendanceSession(activeSession);
      setActiveSession(null);
      onSessionChanged?.(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to close QR session');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    if (!checkInUrl) return;
    try {
      await navigator.clipboard.writeText(checkInUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <QrCode className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            <span>{t('qr.hostTitle')}</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {language === 'fr'
              ? 'Générez un code temporaire ou un QR code vérifiable pour le pointage en classe ou sur banc.'
              : 'Open a time-bounded QR and 6-character code window for live cohort or lab-bay check-in.'}
          </p>
        </div>

        {activeSession && (
          <button
            type="button"
            onClick={handleCloseSession}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-mono text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-950/60 transition"
          >
            <StopCircle className="w-3.5 h-3.5" />
            <span>{t('qr.closeSession')}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs font-mono text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {!activeSession ? (
        <div className="grid sm:grid-cols-4 gap-3 items-end">
          <div className="space-y-1">
            <label className="block text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {language === 'fr' ? 'Cohorte' : 'Cohort'}
            </label>
            <select
              value={cohortId}
              onChange={(e) => setCohortId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            >
              {cohortOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {language === 'fr' ? 'Banc / Baie (Optionnel)' : 'Lab Bay (Optional)'}
            </label>
            <select
              value={bay}
              onChange={(e) => setBay(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            >
              <option value="">{language === 'fr' ? 'Salle générale' : 'Classroom / General'}</option>
              {bayOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {language === 'fr' ? 'Durée' : 'Window Duration'}
            </label>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            >
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={60}>60 min</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleStartSession}
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white font-mono text-xs font-bold transition"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
            <span>{t('qr.startSession')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row items-center gap-6">
          <QrMatrixSvg value={checkInUrl} size={160} label={`Check-in QR for ${activeSession.code}`} />

          <div className="flex-1 space-y-3 w-full">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {activeSession.cohortId}
              {activeSession.bay ? ` · ${activeSession.bay}` : ''}
              {' · '}
              <span className="text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-4">
              <div className="text-3xl sm:text-4xl font-mono font-black tracking-[0.22em] text-slate-900 dark:text-white tabular-nums">
                {activeSession.code}
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                <Users className="w-4 h-4 text-cyan-500" />
                <span>
                  <strong>{activeSession.checkInCount}</strong>{' '}
                  {language === 'fr' ? 'pointages' : 'checked in'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <code className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 truncate max-w-sm">
                {checkInUrl}
              </code>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-xs font-mono font-bold text-slate-700 dark:text-slate-200"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? (language === 'fr' ? 'Copié' : 'Copied') : t('qr.copyLink')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
