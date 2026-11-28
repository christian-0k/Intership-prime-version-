import { useCallback, useEffect, useRef, useState } from 'react';
import { auth, getAuthHeaders } from '../lib/firebase';

export interface VoiceCoachContext {
  surface: 'tutor' | 'hardware_3d';
  assembly?: string;
  scenarioTitle?: string;
  selectedPart?: string;
  esdGrounded?: boolean;
  faultedParts?: string[];
  podContext?: string;
}

export interface VoiceCoachTurnResponse {
  transcript: string;
  reply: string;
  audioBase64?: string;
  audioMimeType?: 'audio/wav';
  modelUsed?: string;
  sttModelUsed?: string;
  ttsModelUsed?: string;
  latencyMs?: number;
}

const MAX_AUDIO_BYTES = 3 * 1024 * 1024;
const MAX_RECORDING_MS = 30_000;

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/wav',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceCoach(options: {
  language: 'en' | 'fr';
  isOnline: boolean;
  context: VoiceCoachContext;
  onTurnComplete?: (turn: VoiceCoachTurnResponse) => void;
}) {
  const { language, isOnline, context, onTurnComplete } = options;

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [lastResult, setLastResult] = useState<VoiceCoachTurnResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const cancelledRef = useRef<boolean>(false);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  const stopPlayback = useCallback(() => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
      stopPlayback();
    };
  }, [cleanupMedia, stopPlayback]);

  const playWavBase64 = useCallback(
    (b64: string) => {
      if (isMuted) return;
      stopPlayback();
      try {
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        const wavBlob = new Blob([bytes], { type: 'audio/wav' });
        const url = URL.createObjectURL(wavBlob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioPlayerRef.current = audio;
        setIsPlaying(true);
        audio.onended = () => {
          setIsPlaying(false);
        };
        audio.onerror = () => {
          setIsPlaying(false);
        };
        void audio.play().catch(() => {
          setIsPlaying(false);
        });
      } catch {
        setIsPlaying(false);
      }
    },
    [isMuted, stopPlayback]
  );

  const submitAudioBlob = useCallback(
    async (blob: Blob, rawMime: string) => {
      if (blob.size === 0) {
        setError('Recording was empty. Speak clearly while recording.');
        return;
      }
      if (blob.size > MAX_AUDIO_BYTES) {
        setError('Voice clip exceeded 3 MB limit. Keep questions under 30 seconds.');
        return;
      }
      if (!auth.currentUser) {
        setError(
          language === 'fr'
            ? 'Connectez-vous avec un compte actif pour utiliser le coach vocal.'
            : 'Sign in with an active account to use the Voice Socratic Coach.'
        );
        return;
      }

      setIsProcessing(true);
      setError(null);
      try {
        const audioBase64 = await blobToBase64(blob);
        const normalizedMime = (rawMime || blob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/tutor/voice-turn', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            audioBase64,
            audioMimeType: normalizedMime,
            language,
            voiceReply: !isMuted,
            context,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as VoiceCoachTurnResponse & {
          error?: string;
          code?: string;
        };
        if (!resp.ok) {
          setError(data.error || `Voice coaching request failed (${resp.status}).`);
          return;
        }
        setLastResult(data);
        onTurnComplete?.(data);
        if (data.audioBase64 && !isMuted) {
          playWavBase64(data.audioBase64);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach voice coaching API.');
      } finally {
        setIsProcessing(false);
      }
    },
    [context, isMuted, language, onTurnComplete, playWavBase64]
  );

  const startRecording = useCallback(async () => {
    setError(null);
    if (!isOnline) {
      setError(
        language === 'fr'
          ? 'Le coach vocal nécessite une connexion Internet.'
          : 'Voice coach requires an active internet connection.'
      );
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        language === 'fr'
          ? 'Enregistrement audio non supporté par ce navigateur.'
          : 'Audio recording is not supported in this browser.'
      );
      return;
    }

    stopPlayback();
    cancelledRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setElapsedMs(0);
      setIsRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const recordedChunks = chunksRef.current;
        cleanupMedia();
        setIsRecording(false);
        if (cancelledRef.current) return;
        const blob = new Blob(recordedChunks, { type: finalMime });
        void submitAudioBlob(blob, finalMime);
      };

      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startedAtRef.current;
        setElapsedMs(elapsed);
        if (elapsed >= MAX_RECORDING_MS && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 200);
    } catch {
      cleanupMedia();
      setIsRecording(false);
      setError(
        language === 'fr'
          ? 'Permission micro refusée ou indisponible.'
          : 'Microphone permission denied or unavailable.'
      );
    }
  }, [cleanupMedia, isOnline, language, stopPlayback, submitAudioBlob]);

  const stopAndSend = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupMedia();
      setIsRecording(false);
    }
  }, [cleanupMedia]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next) stopPlayback();
      return next;
    });
  }, [stopPlayback]);

  return {
    isRecording,
    isProcessing,
    isPlaying,
    isMuted,
    elapsedMs,
    lastResult,
    error,
    clearError: () => setError(null),
    startRecording,
    stopAndSend,
    cancelRecording,
    stopPlayback,
    toggleMute,
    replayLastAudio: () => {
      if (lastResult?.audioBase64) playWavBase64(lastResult.audioBase64);
    },
  };
}
