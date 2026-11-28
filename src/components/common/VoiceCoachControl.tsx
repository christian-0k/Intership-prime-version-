import React from 'react';
import { Loader2, Mic, Square, Volume2, VolumeX, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import {
  useVoiceCoach,
  type VoiceCoachContext,
  type VoiceCoachTurnResponse,
} from '../../hooks/useVoiceCoach';

interface VoiceCoachControlProps {
  isOnline: boolean;
  context: VoiceCoachContext;
  variant?: 'toolbar' | 'compact';
  onTurnComplete?: (turn: VoiceCoachTurnResponse) => void;
}

export const VoiceCoachControl: React.FC<VoiceCoachControlProps> = ({
  isOnline,
  context,
  variant = 'toolbar',
  onTurnComplete,
}) => {
  const { language, t } = useLanguage();
  const {
    isRecording,
    isProcessing,
    isPlaying,
    isMuted,
    elapsedMs,
    lastResult,
    error,
    clearError,
    startRecording,
    stopAndSend,
    cancelRecording,
    stopPlayback,
    toggleMute,
    replayLastAudio,
  } = useVoiceCoach({
    language,
    isOnline,
    context,
    onTurnComplete,
  });

  const elapsedSec = Math.floor(elapsedMs / 1000);
  const timerLabel = `0:${String(elapsedSec).padStart(2, '0')}`;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 flex-wrap">
        {!isRecording ? (
          <button
            type="button"
            disabled={isProcessing || !isOnline}
            onClick={() => void startRecording()}
            title={!isOnline ? t('voice.offlineDisabled') : t('voice.holdToAsk')}
            className={`inline-flex items-center gap-1.5 rounded-lg border font-mono font-semibold transition whitespace-nowrap shrink-0 disabled:opacity-45 ${
              variant === 'compact'
                ? 'px-2.5 py-1 text-[11px] border-cyan-500/40 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-900/70'
                : 'px-2.5 py-1.5 text-xs border-cyan-500/35 bg-cyan-950/50 text-cyan-300 hover:bg-cyan-900/60'
            }`}
          >
            {isProcessing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-cyan-400" />
            )}
            <span>{isProcessing ? t('voice.thinking') : t('voice.holdToAsk')}</span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-950/70 px-2 py-1 font-mono text-[11px] text-rose-200 whitespace-nowrap shrink-0">
            <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
            <span className="tabular-nums font-bold">{timerLabel}</span>
            <button
              type="button"
              onClick={stopAndSend}
              className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold transition"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>{t('voice.recording')}</span>
            </button>
            <button
              type="button"
              onClick={cancelRecording}
              title={language === 'fr' ? 'Annuler' : 'Cancel'}
              className="p-0.5 text-rose-300 hover:text-white transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={toggleMute}
          title={isMuted ? t('voice.enableAudio') : t('voice.muteAudio')}
          className={`p-1.5 rounded-lg border transition shrink-0 ${
            isMuted
              ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
              : 'border-slate-700/80 bg-slate-900 text-emerald-400 hover:bg-slate-800'
          }`}
        >
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        {isPlaying && (
          <button
            type="button"
            onClick={stopPlayback}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/40 bg-emerald-950/60 text-emerald-300 font-mono text-[10px] font-bold whitespace-nowrap shrink-0"
          >
            <span>{t('voice.speaking')}</span>
            <Square className="w-2.5 h-2.5 fill-current" />
          </button>
        )}

        {!isPlaying && lastResult?.audioBase64 && !isMuted && (
          <button
            type="button"
            onClick={replayLastAudio}
            className="px-2 py-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-mono text-[10px] whitespace-nowrap shrink-0"
          >
            {language === 'fr' ? 'Réécouter' : 'Replay'}
          </button>
        )}
      </div>

      {variant === 'compact' && lastResult && !error && (
        <div className="rounded-lg border border-slate-700/80 bg-slate-950/90 px-2.5 py-2 text-[11px] space-y-1">
          <div className="font-mono text-slate-400 truncate">
            <span className="text-cyan-400 font-bold">You:</span> {lastResult.transcript}
          </div>
          <div className="text-slate-200 leading-snug">{lastResult.reply}</div>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/60 px-2.5 py-1.5 font-mono text-[11px] text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={clearError}
            className="text-rose-300 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
