import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  DEFAULT_BILINGUAL_CATALOG_COURSES,
  firestoreService,
  StudioClipRecord,
  StudioMotionPreset,
} from '../../services/firestoreService';

type BuiltinSchematicId = 'vlan_fabric' | 'atx_rails' | 'bgp_spine_leaf';

const BUILTIN_SCHEMATICS: Array<{
  id: BuiltinSchematicId;
  title: string;
  subtitle: string;
  defaultPreset: StudioMotionPreset;
  defaultPrompt: string;
}> = [
  {
    id: 'vlan_fabric',
    title: 'Campus 3-Tier 802.1Q VLAN Trunk',
    subtitle: 'Core R1 <-> SW-Trunk <-> Edge Access',
    defaultPreset: 'packet_flow',
    defaultPrompt: 'Trace VLAN 10/20 tagged frames across Gi0/1 802.1Q trunking links',
  },
  {
    id: 'atx_rails',
    title: 'ATX 24-Pin Power Rail Schematic',
    subtitle: '+5VSB Standby -> PS_ON# -> +12V / +5V / +3.3V',
    defaultPreset: 'power_rail',
    defaultPrompt: 'Verify +12.04V DC tolerance (+/-5%) before VRM core activation',
  },
  {
    id: 'bgp_spine_leaf',
    title: 'Dual-Homed BGP Spine-Leaf Fabric',
    subtitle: 'ASN 65001 Spine <-> 10GbE SFP+ Leaves',
    defaultPreset: 'spotlight_pan',
    defaultPrompt: 'Inspect redundant 10GBASE-SR optical paths and ECMP failover',
  },
];

const MOTION_PRESETS: Array<{
  id: StudioMotionPreset;
  label: string;
  desc: string;
}> = [
  {
    id: 'packet_flow',
    label: 'Packet Flow',
    desc: 'Animated Cyan/Emerald data pulses along network paths',
  },
  {
    id: 'power_rail',
    label: 'Power Rail',
    desc: 'High-contrast voltage rail traces & multimeter probe sweep',
  },
  {
    id: 'thermal_airflow',
    label: 'Thermal Airflow',
    desc: 'Intake-to-exhaust convection streamlines & temperature callouts',
  },
  {
    id: 'spotlight_pan',
    label: 'Spotlight Pan',
    desc: 'Slow Ken Burns camera pan with moving diagnostic reticle',
  },
];

function drawBuiltinSchematicBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  schematicId: BuiltinSchematicId
) {
  // Technical blueprint background
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#060c18');
  bg.addColorStop(1, '#0c162b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle grid lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  const step = Math.round(Math.min(w, h) / 14);
  for (let x = 0; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const drawNode = (x: number, y: number, bw: number, bh: number, label: string, sub: string, border: string) => {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold ${Math.round(Math.min(w, h) * 0.028)}px monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y - 4);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `${Math.round(Math.min(w, h) * 0.019)}px monospace`;
    ctx.fillText(sub, x, y + 20);
  };

  if (schematicId === 'vlan_fabric') {
    const cx = w / 2;
    const topY = h * 0.25;
    const midY = h * 0.5;
    const botY = h * 0.74;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, topY + 38);
    ctx.lineTo(cx, midY - 38);
    ctx.moveTo(cx, midY + 38);
    ctx.lineTo(w * 0.28, botY - 38);
    ctx.moveTo(cx, midY + 38);
    ctx.lineTo(w * 0.72, botY - 38);
    ctx.stroke();

    drawNode(cx, topY, w * 0.28, 76, 'R1-CORE (ROAS)', 'Gi0/0.10 & .20 Gateway', '#10b981');
    drawNode(cx, midY, w * 0.3, 76, 'SW-TRUNK (9300)', '802.1Q Native VLAN 99', '#38bdf8');
    drawNode(w * 0.28, botY, w * 0.26, 72, 'EDGE-SW1', 'VLAN 10 Engineering', '#06b6d4');
    drawNode(w * 0.72, botY, w * 0.26, 72, 'EDGE-SW2', 'VLAN 20 Lab Pods', '#f59e0b');
  } else if (schematicId === 'atx_rails') {
    const yMid = h * 0.5;
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, yMid);
    ctx.lineTo(w * 0.5, yMid);
    ctx.lineTo(w * 0.8, yMid - h * 0.16);
    ctx.moveTo(w * 0.5, yMid);
    ctx.lineTo(w * 0.8, yMid + h * 0.16);
    ctx.stroke();

    drawNode(w * 0.2, yMid, w * 0.24, 92, 'NM-650G PSU', '+5VSB & PS_ON#', '#f59e0b');
    drawNode(w * 0.5, yMid, w * 0.24, 92, '24-PIN ATX', 'Pin 10/11 +12.04V', '#38bdf8');
    drawNode(w * 0.8, yMid - h * 0.16, w * 0.24, 78, '12-PH VRM', '1.24V Core Clean', '#10b981');
    drawNode(w * 0.8, yMid + h * 0.16, w * 0.24, 78, 'DDR4 / NVMe', '3.3V & 1.2V VDD', '#a855f7');
  } else {
    const sY = h * 0.3;
    const lY = h * 0.68;
    const spines = [w * 0.33, w * 0.67];
    const leaves = [w * 0.22, w * 0.5, w * 0.78];

    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 3;
    for (const sx of spines) {
      for (const lx of leaves) {
        ctx.beginPath();
        ctx.moveTo(sx, sY + 34);
        ctx.lineTo(lx, lY - 34);
        ctx.stroke();
      }
    }

    drawNode(spines[0], sY, w * 0.24, 68, 'SPINE-01', 'ASN 65001 · ECMP', '#38bdf8');
    drawNode(spines[1], sY, w * 0.24, 68, 'SPINE-02', 'ASN 65001 · ECMP', '#38bdf8');
    drawNode(leaves[0], lY, w * 0.2, 68, 'LEAF-A', '10G SFP+ Pod 1', '#10b981');
    drawNode(leaves[1], lY, w * 0.2, 68, 'LEAF-B', '10G SFP+ Pod 2', '#10b981');
    drawNode(leaves[2], lY, w * 0.2, 68, 'LEAF-C', '10G SFP+ Pod 3', '#f59e0b');
  }
}

export const DiagramAnimatorStudioView: React.FC = () => {
  const { user, navigateTo } = useAuth();
  const { language, t } = useLanguage();
  const canPublishToCourse =
    user?.role === 'instructor' || user?.role === 'admin' || user?.role === 'system_admin';

  const [title, setTitle] = useState<string>('Campus 3-Tier 802.1Q VLAN Trunk');
  const [prompt, setPrompt] = useState<string>(
    'Trace VLAN 10/20 tagged frames across Gi0/1 802.1Q trunking links'
  );
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [preset, setPreset] = useState<StudioMotionPreset>('packet_flow');
  const [durationSeconds, setDurationSeconds] = useState<number>(6);
  const [linkedTrack, setLinkedTrack] = useState<'networking' | 'maintenance' | 'dual'>('networking');
  const [linkedCourseSlug, setLinkedCourseSlug] = useState<string>(
    DEFAULT_BILINGUAL_CATALOG_COURSES[0].slug
  );
  const [publishedToCourse, setPublishedToCourse] = useState<boolean>(false);
  const [activeBuiltin, setActiveBuiltin] = useState<BuiltinSchematicId>('vlan_fabric');
  const [uploadedImage, setUploadedImage] = useState<HTMLImageElement | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [progress, setProgress] = useState<number>(0);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [savedClips, setSavedClips] = useState<StudioClipRecord[]>([]);
  const [isSavingMeta, setIsSavingMeta] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animStateRef = useRef({
    progress: 0,
    isPlaying: true,
    lastTs: performance.now(),
  });

  const canvasW = aspectRatio === '16:9' ? 1280 : 720;
  const canvasH = aspectRatio === '16:9' ? 720 : 1280;

  // Load saved Studio clip metadata from Firestore or local fallback
  const loadClipHistory = useCallback(async () => {
    if (user && !user.isDemoPersona) {
      try {
        const list = await firestoreService.listUserStudioClips(user.id);
        setSavedClips(list);
        return;
      } catch {
        // fallback below
      }
    }
    try {
      const local = JSON.parse(localStorage.getItem('netmentor_studio_clips') || '[]');
      if (Array.isArray(local)) setSavedClips(local);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadClipHistory();
  }, [loadClipHistory]);

  useEffect(() => {
    animStateRef.current.isPlaying = isPlaying;
  }, [isPlaying]);

  // Revoke previous WebM Blob URL on change/unmount
  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, tNorm: number) => {
      const w = canvasW;
      const h = canvasH;
      ctx.save();
      ctx.clearRect(0, 0, w, h);

      // Camera Pan / Zoom base for spotlight_pan preset
      if (preset === 'spotlight_pan') {
        const zoom = 1.04 + Math.sin(tNorm * Math.PI) * 0.04;
        const panX = Math.sin(tNorm * Math.PI * 2) * (w * 0.015);
        const panY = Math.cos(tNorm * Math.PI * 2) * (h * 0.012);
        ctx.translate(w / 2 + panX, h / 2 + panY);
        ctx.scale(zoom, zoom);
        ctx.translate(-w / 2, -h / 2);
      }

      if (uploadedImage) {
        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, w, h);
        const imgAspect = uploadedImage.width / uploadedImage.height;
        const boxAspect = w / h;
        let dw = w;
        let dh = h;
        if (imgAspect > boxAspect) {
          dh = w / imgAspect;
        } else {
          dw = h * imgAspect;
        }
        ctx.drawImage(uploadedImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        drawBuiltinSchematicBase(ctx, w, h, activeBuiltin);
      }
      ctx.restore();

      // Overlay Motion Layer
      if (preset === 'packet_flow') {
        const lanes = [0.28, 0.5, 0.72];
        lanes.forEach((lx, idx) => {
          const phase = (tNorm * 2.2 + idx * 0.33) % 1;
          const px = w * lx;
          const py = h * (0.2 + phase * 0.58);
          ctx.fillStyle = idx % 2 === 0 ? '#22d3ee' : '#10b981';
          ctx.beginPath();
          ctx.arc(px, py, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, py, 16 + Math.sin(tNorm * Math.PI * 6) * 4, 0, Math.PI * 2);
          ctx.stroke();
        });
      } else if (preset === 'power_rail') {
        const sweepX = w * ((tNorm * 1.4) % 1);
        const grad = ctx.createLinearGradient(sweepX - 90, 0, sweepX + 90, 0);
        grad.addColorStop(0, 'rgba(245, 158, 11, 0)');
        grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.24)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 20px monospace';
        ctx.fillText(`+12.04V DC RAIL VERIFIED · t=${(tNorm * durationSeconds).toFixed(1)}s`, 36, h * 0.14);
      } else if (preset === 'thermal_airflow') {
        for (let row = 0; row < 5; row++) {
          const y = h * (0.22 + row * 0.13);
          const x = w * ((tNorm * 1.5 + row * 0.18) % 1);
          const streamGrad = ctx.createLinearGradient(x - 140, y, x + 20, y);
          streamGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
          streamGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.45)');
          streamGrad.addColorStop(1, 'rgba(249, 115, 22, 0.7)');
          ctx.strokeStyle = streamGrad;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(x - 140, y);
          ctx.lineTo(x + 20, y);
          ctx.stroke();
        }
      } else {
        // spotlight_pan reticle
        const rx = w * (0.28 + 0.44 * (0.5 + 0.5 * Math.sin(tNorm * Math.PI * 2)));
        const ry = h * (0.35 + 0.25 * (0.5 + 0.5 * Math.cos(tNorm * Math.PI * 2)));
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rx, ry, 58, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Clean Title & Prompt Caption Banner at bottom
      ctx.fillStyle = 'rgba(7, 11, 20, 0.86)';
      ctx.fillRect(24, h - 108, w - 48, 84);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, h - 108, w - 48, 84);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(title.slice(0, 64) || 'NetMentor Diagram Study', 42, h - 72);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '15px sans-serif';
      ctx.fillText(prompt.slice(0, 96) || '', 42, h - 42);

      // Subtle timeline bar along bottom edge
      ctx.fillStyle = '#10b981';
      ctx.fillRect(24, h - 26, (w - 48) * tNorm, 3);
    },
    [activeBuiltin, canvasH, canvasW, durationSeconds, preset, prompt, title, uploadedImage]
  );

  // Canvas animation loop
  useEffect(() => {
    let rafId = 0;
    const renderLoop = (now: number) => {
      const dt = Math.min(0.1, (now - animStateRef.current.lastTs) / 1000);
      animStateRef.current.lastTs = now;
      if (animStateRef.current.isPlaying) {
        animStateRef.current.progress =
          (animStateRef.current.progress + dt / durationSeconds) % 1;
        setProgress(animStateRef.current.progress);
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        drawFrame(ctx, animStateRef.current.progress);
      }
      rafId = requestAnimationFrame(renderLoop);
    };
    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [drawFrame, durationSeconds]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploadedImage(img);
      setUploadedName(file.name);
      if (!title || title === BUILTIN_SCHEMATICS[0].title) {
        setTitle(file.name.replace(/\.[^/.]+$/, ''));
      }
      setStatusNote(`Loaded schematic "${file.name}" (${img.width}x${img.height}).`);
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setStatusNote('Could not decode image file. Use PNG, JPEG, or WebP.');
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleExportWebM = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      setStatusNote('WebM recording is not supported in this browser environment.');
      return;
    }

    setIsRecording(true);
    setStatusNote(`Rendering ${durationSeconds}s WebM study clip at 30 FPS...`);
    animStateRef.current.progress = 0;
    setIsPlaying(true);

    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const nextUrl = URL.createObjectURL(blob);
      setRecordedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setIsRecording(false);
      setStatusNote(
        `Export ready (${(blob.size / 1024).toFixed(1)} KB WebM). Preview or download below, or save metadata to Firestore.`
      );
    };

    recorder.start(200);
    setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    }, durationSeconds * 1000);
  };

  const handleSaveMetadata = async () => {
    setIsSavingMeta(true);
    setStatusNote(null);

    if (!user || user.isDemoPersona) {
      const localRecord: StudioClipRecord = {
        id: `clip-${Date.now().toString(36)}`,
        userId: user?.id || 'demo',
        userRole: user?.role || 'student',
        title: title.trim() || 'Animated Schematic',
        prompt: prompt.trim(),
        preset,
        aspectRatio,
        durationSeconds,
        mimeType: 'video/webm',
        linkedTrack,
        ...(linkedCourseSlug ? { linkedCourseSlug } : {}),
        published: false,
        createdAt: new Date().toISOString(),
      };
      const updated = [localRecord, ...savedClips].slice(0, 20);
      setSavedClips(updated);
      try {
        localStorage.setItem('netmentor_studio_clips', JSON.stringify(updated));
      } catch {
        // ignore
      }
      setStatusNote(
        language === 'fr'
          ? 'Métadonnées enregistrées dans l’historique local du Studio.'
          : 'Saved clip metadata to local studio history.'
      );
      setIsSavingMeta(false);
      return;
    }

    try {
      const created = await firestoreService.saveStudioClip({
        userId: user.id,
        userRole: user.role || 'student',
        title,
        prompt,
        preset,
        aspectRatio,
        durationSeconds,
        mimeType: 'video/webm',
        linkedTrack,
        ...(linkedCourseSlug ? { linkedCourseSlug } : {}),
        published: canPublishToCourse ? publishedToCourse : false,
      });
      setSavedClips((prev) => [created, ...prev]);
      setStatusNote(
        created.published
          ? language === 'fr'
            ? 'Clip publié sur la fiche formation et enregistré dans Firestore.'
            : 'Clip published to Course Visual Walkthroughs and saved in Firestore.'
          : language === 'fr'
          ? 'Métadonnées enregistrées dans Firestore.'
          : 'Clip metadata saved to Firestore studio_clips collection.'
      );
    } catch (err) {
      console.error('Failed to save studio clip metadata:', err);
      setStatusNote(
        language === 'fr'
          ? 'Firestore indisponible ; le fichier WebM reste téléchargeable.'
          : 'Unable to reach Firestore right now; clip export remains downloadable.'
      );
    } finally {
      setIsSavingMeta(false);
    }
  };

  const handleDeleteClip = async (clipId: string) => {
    setSavedClips((prev) => prev.filter((c) => c.id !== clipId));
    if (user && !user.isDemoPersona) {
      try {
        await firestoreService.deleteStudioClip(clipId);
      } catch (err) {
        console.error('Delete studio clip failed:', err);
      }
    } else {
      try {
        const next = savedClips.filter((c) => c.id !== clipId);
        localStorage.setItem('netmentor_studio_clips', JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="text-cyan-400 font-mono text-xs font-bold mb-1 flex items-center gap-2">
              <Film className="w-3.5 h-3.5" />
              <span>{t('studio.title')}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {language === 'fr'
                ? 'Studio de Schémas & Topologies Animés'
                : 'Schematic & Topology Motion Studio'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              {language === 'fr'
                ? 'Animez vos schémas matériels et réseaux en clips .webm directement dans votre navigateur.'
                : 'Animate uploaded hardware/network diagrams or built-in blueprints into downloadable .webm study clips right in your browser.'}
            </p>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs">
            <button
              type="button"
              onClick={() => navigateTo('hardware_labs')}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-cyan-300 hover:text-white transition"
            >
              {t('hardware3d.title')}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:text-white transition flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Retour' : 'Back'}</span>
            </button>
          </div>
        </div>

        {statusNote && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{statusNote}</span>
            </span>
            <button type="button" onClick={() => setStatusNote(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Controls Column */}
          <div className="lg:col-span-5 space-y-5">
            {/* Source Diagram */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-xs font-bold uppercase text-cyan-400 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4" />
                  <span>1. Source Diagram</span>
                </h2>
                {uploadedImage && (
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedImage(null);
                      setUploadedName(null);
                    }}
                    className="text-xs font-mono text-amber-400 hover:underline"
                  >
                    Use Built-In Schematic
                  </button>
                )}
              </div>

              <label className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-slate-700 hover:border-cyan-500 bg-slate-950 cursor-pointer font-mono text-xs text-slate-300 transition">
                <Upload className="w-4 h-4 text-cyan-400" />
                <span>{uploadedName ? `Loaded: ${uploadedName}` : 'Upload PNG / JPEG / WebP Diagram'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              <div className="space-y-2">
                <span className="text-[11px] font-mono text-slate-500 uppercase block">
                  Or Pick Built-In Engineering Blueprint:
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {BUILTIN_SCHEMATICS.map((sch) => (
                    <button
                      key={sch.id}
                      type="button"
                      onClick={() => {
                        setUploadedImage(null);
                        setUploadedName(null);
                        setActiveBuiltin(sch.id);
                        setTitle(sch.title);
                        setPreset(sch.defaultPreset);
                        setPrompt(sch.defaultPrompt);
                      }}
                      className={`p-3 rounded-xl border text-left transition ${
                        !uploadedImage && activeBuiltin === sch.id
                          ? 'bg-cyan-950/40 border-cyan-500/60 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-mono text-xs font-bold">{sch.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{sch.subtitle}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Motion Preset & Captions */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <h2 className="font-mono text-xs font-bold uppercase text-emerald-400 flex items-center gap-1.5">
                <Layers className="w-4 h-4" />
                <span>2. Motion Overlay & Export Settings</span>
              </h2>

              <div className="space-y-2">
                <label className="block text-xs font-mono text-slate-400">Clip Title</label>
                <input
                  type="text"
                  value={title}
                  maxLength={160}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-mono text-slate-400">Annotation Caption</label>
                <textarea
                  rows={2}
                  value={prompt}
                  maxLength={500}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {MOTION_PRESETS.map((mp) => (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() => setPreset(mp.id)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      preset === mp.id
                        ? 'bg-emerald-950/40 border-emerald-500/60 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">{mp.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{mp.desc}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                <div className="space-y-1">
                  <span className="text-slate-400 block">Aspect Ratio</span>
                  <div className="flex gap-1.5">
                    {(['16:9', '9:16'] as const).map((ar) => (
                      <button
                        key={ar}
                        type="button"
                        onClick={() => setAspectRatio(ar)}
                        className={`flex-1 py-1.5 rounded-lg border font-bold ${
                          aspectRatio === ar
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-950 text-slate-400 border-slate-800'
                        }`}
                      >
                        {ar}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-slate-400 block">Duration</span>
                  <div className="flex gap-1.5">
                    {[4, 6, 10].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDurationSeconds(sec)}
                        className={`flex-1 py-1.5 rounded-lg border font-bold ${
                          durationSeconds === sec
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-950 text-slate-400 border-slate-800'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Course & Track Attachment Metadata */}
              <div className="space-y-3 pt-2 border-t border-slate-800 font-mono text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-slate-400">{t('studio.linkedTrack')}</label>
                    <select
                      value={linkedTrack}
                      onChange={(e) =>
                        setLinkedTrack(e.target.value as 'networking' | 'maintenance' | 'dual')
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-cyan-500"
                    >
                      <option value="networking">Networking / CCNA</option>
                      <option value="maintenance">Hardware / CompTIA A+</option>
                      <option value="dual">Dual Track</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-slate-400">{t('studio.linkedCourse')}</label>
                    <select
                      value={linkedCourseSlug}
                      onChange={(e) => setLinkedCourseSlug(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-cyan-500"
                    >
                      {DEFAULT_BILINGUAL_CATALOG_COURSES.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {language === 'fr' ? c.titleFr || c.titleEn : c.titleEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {canPublishToCourse ? (
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={publishedToCourse}
                      onChange={(e) => setPublishedToCourse(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 accent-emerald-500"
                    />
                    <span>{t('studio.publishToggle')}</span>
                  </label>
                ) : (
                  <p className="text-[11px] text-slate-500">{t('studio.staffOnlyPublish')}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 font-mono text-xs">
                <button
                  type="button"
                  onClick={handleExportWebM}
                  disabled={isRecording}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Video className="w-4 h-4" />
                  <span>
                    {isRecording
                      ? language === 'fr'
                        ? 'Enregistrement WebM...'
                        : 'Recording WebM...'
                      : `${t('studio.exportWebm')} (${durationSeconds}s)`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveMetadata}
                  disabled={isSavingMeta}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {isSavingMeta
                      ? language === 'fr'
                        ? 'Enregistrement...'
                        : 'Saving...'
                      : t('studio.saveClip')}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Preview & Saved History Column */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-slate-300 font-bold">
                  Live Canvas Preview ({canvasW}x{canvasH})
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 tabular-nums">
                    {(progress * durationSeconds).toFixed(1)}s / {durationSeconds}.0s
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center gap-1"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      animStateRef.current.progress = 0;
                      setProgress(0);
                    }}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                    title="Restart timeline"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#070b14] flex items-center justify-center max-h-[520px]">
                <canvas
                  ref={canvasRef}
                  width={canvasW}
                  height={canvasH}
                  className={
                    aspectRatio === '16:9'
                      ? 'w-full h-auto max-h-[500px] object-contain'
                      : 'h-[480px] w-auto object-contain'
                  }
                />
              </div>

              {recordedUrl && (
                <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
                  <div className="flex items-center gap-2 text-emerald-300">
                    <Film className="w-4 h-4" />
                    <span>Rendered WebM Study Clip Ready</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={recordedUrl}
                      download={`${(title || 'netmentor-clip').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webm`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .webm</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Saved Clips History (Firestore studio_clips) */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Plus className="w-4 h-4 text-cyan-400" />
                  <span>Saved Studio Clips ({savedClips.length})</span>
                </span>
                <span className="text-slate-500">Metadata synced via Firestore</span>
              </div>

              {savedClips.length === 0 ? (
                <p className="text-xs text-slate-500 font-mono py-3">
                  No saved studio clips yet. Customize a schematic and click "Save to Firestore".
                </p>
              ) : (
                <div className="space-y-2">
                  {savedClips.map((clip) => (
                    <div
                      key={clip.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 font-mono text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setTitle(clip.title);
                          if (clip.prompt) setPrompt(clip.prompt);
                          setPreset(clip.preset);
                          setAspectRatio(clip.aspectRatio);
                          setDurationSeconds(clip.durationSeconds);
                        }}
                        className="text-left min-w-0 flex-1 hover:text-cyan-300 transition"
                      >
                        <div className="font-bold text-white truncate">{clip.title}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {clip.preset} • {clip.aspectRatio} • {clip.durationSeconds}s • {new Date(clip.createdAt).toLocaleDateString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClip(clip.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-900 transition"
                        title="Delete clip metadata"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
