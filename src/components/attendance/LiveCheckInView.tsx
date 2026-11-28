import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { auth, getAuthHeaders } from '../../lib/firebase';
import { AttendanceRecord, firestoreService } from '../../services/firestoreService';

export const LiveCheckInView: React.FC = () => {
  const { code: routeCode } = useParams<{ code?: string }>();
  const { user, navigateTo } = useAuth();
  const { language, t } = useLanguage();

  const [codeInput, setCodeInput] = useState((routeCode || '').toUpperCase());
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{
    record: AttendanceRecord;
    bay?: string;
  } | null>(null);
  const [recentRecords, setRecentRecords] = useState<AttendanceRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (routeCode) {
      setCodeInput(routeCode.toUpperCase());
    }
  }, [routeCode]);

  const loadHistory = useCallback(async () => {
    if (!user?.id) return;
    try {
      const list = await firestoreService.fetchUserCohortAttendance(user.id);
      setRecentRecords(list.slice(0, 8));
    } catch {
      // Ignore if attendance collection is empty
    }
  }, [user?.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleSubmitCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    const cleanCode = codeInput.trim().toUpperCase();
    if (!cleanCode) return;

    setSubmitting(true);
    setErrorMsg(null);
    setReceipt(null);

    try {
      let completedRecord: AttendanceRecord | null = null;
      let sessionBay: string | undefined;

      if (auth.currentUser) {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/attendance/check-in', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: cleanCode,
            studentName: user.name,
          }),
        });
        const body = await resp.json().catch(() => ({}));
        if (resp.ok && body.record) {
          completedRecord = body.record as AttendanceRecord;
          sessionBay = body.session?.bay;
        } else if (body.code !== 'CLIENT_FIRESTORE_FALLBACK') {
          throw new Error(body.error || 'Check-in rejected');
        }
      }

      if (!completedRecord) {
        const clientResult = await firestoreService.submitStudentQrCheckIn({
          codeOrSessionId: cleanCode,
          studentId: user.id,
          studentName: user.name,
        });
        completedRecord = clientResult.record;
        sessionBay = clientResult.session.bay;
      }

      setReceipt({ record: completedRecord, bay: sessionBay });
      setCodeInput('');
      await loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record check-in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('nav.dashboard')}</span>
          </button>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <QrCode className="w-7 h-7 text-cyan-600 dark:text-cyan-400" />
            <span>{t('qr.checkInTitle')}</span>
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {language === 'fr'
              ? 'Scannez le QR code affiché par votre instructeur ou saisissez le code de session à 6 caractères.'
              : 'Enter the 6-character live session code shown by your instructor or lab bench host to log verified attendance.'}
          </p>
        </div>

        {/* Check-in Form Card */}
        <form
          onSubmit={handleSubmitCheckIn}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5 shadow-sm"
        >
          <div className="space-y-2">
            <label
              htmlFor="qr-code-input"
              className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold"
            >
              {t('qr.enterCode')}
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="qr-code-input"
                type="text"
                maxLength={24}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="NM7K4P"
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 font-mono text-xl font-black tracking-[0.25em] text-slate-900 dark:text-white uppercase focus:outline-none focus:ring-2 focus:ring-cyan-500 tabular-nums"
              />
              <button
                type="submit"
                disabled={submitting || !codeInput.trim()}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-xs font-bold transition shrink-0"
              >
                {submitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <CalendarCheck2 className="w-4 h-4" />
                )}
                <span>{t('qr.submitBtn')}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs font-mono text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {receipt && (
            <div className="rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  {receipt.record.status === 'late'
                    ? t('qr.successLate')
                    : t('qr.successPresent')}
                </span>
              </div>
              <p className="text-xs font-mono text-emerald-700 dark:text-emerald-300/90 tabular-nums">
                {receipt.record.cohortId}
                {receipt.bay ? ` · ${receipt.bay}` : ''}
                {' · '}
                {receipt.record.date}
                {' · '}
                QR_SCANNER
              </p>
            </div>
          )}
        </form>

        {/* Recent Check-Ins */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>
                {language === 'fr' ? 'Historique récent des pointages' : 'Recent Attendance Check-Ins'}
              </span>
            </h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {recentRecords.length}
            </span>
          </div>

          {recentRecords.length === 0 ? (
            <div className="p-6 text-xs font-mono text-slate-500 dark:text-slate-400">
              {language === 'fr'
                ? 'Aucun pointage enregistré pour le moment.'
                : 'No cohort or lab-bay check-ins recorded yet.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs font-mono"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{rec.cohortId}</div>
                    <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {rec.date} · {rec.checkInMethod === 'qr_scanner' ? 'QR Check-In' : 'Instructor Log'}
                    </div>
                  </div>
                  <span
                    className={`font-bold uppercase ${
                      rec.status === 'present'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : rec.status === 'late'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {rec.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
