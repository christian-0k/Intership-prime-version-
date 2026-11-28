import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  Eye,
  Flame,
  Gauge,
  Layers,
  LogIn,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import {
  firestoreService,
  HardwareAssemblyId,
} from '../../services/firestoreService';
import {
  CameraPreset,
  GUIDED_SCENARIOS,
  HARDWARE_ASSEMBLIES,
  Hardware3dActionEvent,
  MaintenanceTool,
  PART_TELEMETRY,
  evaluateHardware3dAttempt,
  evaluateScenarioProgress,
  getLocalizedAssembly,
  getLocalizedPartTelemetry,
  getLocalizedScenario,
  getLocalizedScenarioStep,
} from './hardwareSimTypes';
import { HardwareMaintenanceCanvas } from './HardwareMaintenanceCanvas';
import { VoiceCoachControl } from '../common/VoiceCoachControl';

const TOOL_ITEMS: Array<{
  id: MaintenanceTool;
  labelEn: string;
  labelFr: string;
  hintEn: string;
  hintFr: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'inspect',
    labelEn: 'Inspect',
    labelFr: 'Inspecter',
    hintEn: 'Read specs & diagnostics',
    hintFr: 'Lire spécifications & télémétrie',
    icon: <Eye className="w-3.5 h-3.5" />,
  },
  {
    id: 'esd_strap',
    labelEn: 'ESD Strap',
    labelFr: 'Bracelet ESD',
    hintEn: 'Bond wrist ground to chassis',
    hintFr: 'Relier la masse ESD au châssis',
    icon: <ShieldCheck className="w-3.5 h-3.5" />,
  },
  {
    id: 'multimeter',
    labelEn: 'Multimeter',
    labelFr: 'Multimètre',
    hintEn: 'Probe DC rails / optical Rx',
    hintFr: 'Sonder rails DC / Rx optique',
    icon: <Gauge className="w-3.5 h-3.5" />,
  },
  {
    id: 'swap_reseat',
    labelEn: 'Swap / Reseat',
    labelFr: 'Remplacer',
    hintEn: 'Replace or reseat module',
    hintFr: 'Remplacer ou réenficher le module',
    icon: <Wrench className="w-3.5 h-3.5" />,
  },
  {
    id: 'fault_inject',
    labelEn: 'Inject Fault',
    labelFr: 'Injecter Panne',
    hintEn: 'Toggle fault in Sandbox',
    hintFr: 'Simuler une panne en Sandbox',
    icon: <Flame className="w-3.5 h-3.5" />,
  },
];

function getInitialFaultsForScenario(scenarioId: string): Set<string> {
  switch (scenarioId) {
    case 'psu_12v_sag':
      return new Set(['psu_unit', 'atx_harness']);
    case 'dimm_post_55':
      return new Set(['dimm_b2', 'post_display']);
    case 'thermal_throttle':
      return new Set(['cpu_cooler']);
    case 'sfp_port_flap':
      return new Set(['sfp_transceiver_1', 'sfp_cages']);
    case 'rack_patch_recovery':
      return new Set(['patch_cables', 'rack_pdu', 'tor_switch']);
    default:
      return new Set();
  }
}

export const HardwareLab3DView: React.FC = () => {
  const { user, navigateTo } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline, enqueueHardware3dRun, lastIssuedCertificates } = useOffline();
  const navigate = useNavigate();

  const [assemblyId, setAssemblyId] = useState<HardwareAssemblyId>('atx_bench');
  const [mode, setMode] = useState<'guided_challenge' | 'sandbox'>('guided_challenge');
  const [scenarioId, setScenarioId] = useState<string>('psu_12v_sag');
  const [activeTool, setActiveTool] = useState<MaintenanceTool>('esd_strap');
  const [explodedPercent, setExplodedPercent] = useState<number>(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [cameraTrigger, setCameraTrigger] = useState<number>(0);

  const [selectedPartId, setSelectedPartId] = useState<string | null>('psu_unit');
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [esdGrounded, setEsdGrounded] = useState<boolean>(false);
  const [completedStepIds, setCompletedStepIds] = useState<string[]>([]);
  const [actionsLog, setActionsLog] = useState<Hardware3dActionEvent[]>([]);
  const runStartRef = useRef<number>(Date.now());

  const [faultedParts, setFaultedParts] = useState<Set<string>>(() =>
    getInitialFaultsForScenario('psu_12v_sag')
  );
  const [repairedParts, setRepairedParts] = useState<Set<string>>(() => new Set());
  const [actionFeed, setActionFeed] = useState<string>(
    language === 'fr'
      ? 'Sélectionnez Bracelet ESD et reliez-le au châssis avant toute manipulation.'
      : 'Select ESD Strap and bond to chassis before probing or swapping parts.'
  );
  const [dockExpanded, setDockExpanded] = useState<boolean>(true);
  const [isSavingRun, setIsSavingRun] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Hotkey 'H' toggles single bottom control dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setDockExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const assemblyScenarios = useMemo(
    () => GUIDED_SCENARIOS.filter((s) => s.assembly === assemblyId),
    [assemblyId]
  );

  const activeScenario = useMemo(
    () => GUIDED_SCENARIOS.find((s) => s.id === scenarioId) || assemblyScenarios[0],
    [scenarioId, assemblyScenarios]
  );

  const localizedActiveScenario = useMemo(
    () => getLocalizedScenario(activeScenario, language),
    [activeScenario, language]
  );

  const evalResult = useMemo(
    () => evaluateScenarioProgress(activeScenario.id, completedStepIds),
    [activeScenario.id, completedStepIds]
  );

  const serverGradePreview = useMemo(() => {
    if (mode !== 'guided_challenge') return null;
    return evaluateHardware3dAttempt({
      scenarioId: activeScenario.id,
      actions: actionsLog,
    });
  }, [activeScenario.id, actionsLog, mode]);

  const localizedNextStep = useMemo(
    () => (evalResult.nextStep ? getLocalizedScenarioStep(evalResult.nextStep, language) : null),
    [evalResult.nextStep, language]
  );

  const resetSessionActionTracking = () => {
    setCompletedStepIds([]);
    setActionsLog([]);
    runStartRef.current = Date.now();
  };

  const switchAssembly = (nextAssembly: HardwareAssemblyId) => {
    setAssemblyId(nextAssembly);
    const matching = GUIDED_SCENARIOS.find((s) => s.assembly === nextAssembly);
    if (matching) {
      setScenarioId(matching.id);
      setFaultedParts(
        mode === 'guided_challenge' ? getInitialFaultsForScenario(matching.id) : new Set()
      );
      setSelectedPartId(matching.steps[1]?.targetPartIds[0] || null);
    } else {
      setFaultedParts(new Set());
      setSelectedPartId(null);
    }
    setRepairedParts(new Set());
    resetSessionActionTracking();
    setEsdGrounded(false);
    setExplodedPercent(0);
    setCameraPreset('iso');
    setCameraTrigger((n) => n + 1);
    setSaveMessage(null);
    const rawAsm = HARDWARE_ASSEMBLIES.find((a) => a.id === nextAssembly);
    const asmName = rawAsm ? getLocalizedAssembly(rawAsm, language).displayName : nextAssembly;
    setActionFeed(language === 'fr' ? `Banc chargé : ${asmName}.` : `Loaded ${asmName}.`);
  };

  const selectScenario = (nextId: string) => {
    const sc = GUIDED_SCENARIOS.find((s) => s.id === nextId);
    if (!sc) return;
    const loc = getLocalizedScenario(sc, language);
    setAssemblyId(sc.assembly);
    setScenarioId(sc.id);
    setMode('guided_challenge');
    resetSessionActionTracking();
    setFaultedParts(getInitialFaultsForScenario(sc.id));
    setRepairedParts(new Set());
    setEsdGrounded(false);
    setActiveTool('esd_strap');
    setSelectedPartId(sc.steps[1]?.targetPartIds[0] || null);
    setSaveMessage(null);
    setActionFeed(
      language === 'fr'
        ? `Scénario démarré : ${loc.displayTitle} — ${loc.displaySymptom}`
        : `Challenge started: ${loc.displayTitle} — ${loc.displaySymptom}`
    );
  };

  const handleReset = () => {
    resetSessionActionTracking();
    setRepairedParts(new Set());
    setFaultedParts(
      mode === 'guided_challenge' ? getInitialFaultsForScenario(activeScenario.id) : new Set()
    );
    setEsdGrounded(false);
    setExplodedPercent(0);
    setSaveMessage(null);
    setCameraPreset('iso');
    setCameraTrigger((n) => n + 1);
    setActionFeed(
      language === 'fr'
        ? 'Banc matériel réinitialisé à l’état initial.'
        : 'Workbench reset to initial state.'
    );
  };

  const handlePartClick = (partId: string) => {
    setSelectedPartId(partId);
    const rawSpec = PART_TELEMETRY[partId];
    const spec = rawSpec ? getLocalizedPartTelemetry(rawSpec, language) : null;
    const partName = spec?.displayLabel || partId;
    const isFaulted = faultedParts.has(partId) && !repairedParts.has(partId);

    // Record every action in Guided Challenge (including ungrounded swap_reseat for ESD penalty evaluation)
    if (mode === 'guided_challenge' && activeTool !== 'fault_inject') {
      const stepMatch =
        evalResult.nextStep &&
        evalResult.nextStep.requiredTool === activeTool &&
        evalResult.nextStep.targetPartIds.includes(partId)
          ? evalResult.nextStep.id
          : undefined;
      const evt: Hardware3dActionEvent = {
        ...(stepMatch ? { stepId: stepMatch } : {}),
        toolUsed: activeTool,
        partId,
        elapsedMs: Math.max(0, Date.now() - runStartRef.current),
      };
      setActionsLog((prev) => [...prev.slice(-79), evt]);
    }

    if (activeTool === 'esd_strap') {
      setEsdGrounded(true);
      setActionFeed(
        language === 'fr'
          ? `Bracelet ESD relié à ${partName} (protection <1 MOhm active).`
          : `ESD wrist strap bonded to ${partName} (<1 MOhm safety path active).`
      );
    } else if (activeTool === 'fault_inject') {
      const nextFaults = new Set(faultedParts);
      const nextRepaired = new Set(repairedParts);
      if (isFaulted) {
        nextFaults.delete(partId);
        setActionFeed(
          language === 'fr' ? `Panne effacée sur ${partName}.` : `Cleared injected fault on ${partName}.`
        );
      } else {
        nextFaults.add(partId);
        nextRepaired.delete(partId);
        setActionFeed(
          language === 'fr'
            ? `Panne injectée sur ${partName} — inspectez ou testez au multimètre !`
            : `Fault injected on ${partName} — inspect or probe with multimeter!`
        );
      }
      setFaultedParts(nextFaults);
      setRepairedParts(nextRepaired);
      return;
    } else if (activeTool === 'swap_reseat') {
      if (mode === 'guided_challenge' && !esdGrounded) {
        setActionFeed(
          language === 'fr'
            ? `BLOCAGE ESD : Reliez d’abord le bracelet ESD au châssis avant de manipuler ${partName} (-10 pts).`
            : `ESD SAFETY BLOCK: Bond ESD Strap to the chassis before reseating or swapping ${partName} (-10 pts)!`
        );
        return;
      }
      const nextRepaired = new Set(repairedParts);
      nextRepaired.add(partId);
      if (partId === 'psu_unit') nextRepaired.add('atx_harness');
      if (partId === 'dimm_b2' || partId === 'dimm_a2') {
        nextRepaired.add('dimm_b2');
        nextRepaired.add('post_display');
      }
      if (partId === 'sfp_transceiver_1' || partId === 'sfp_cages') {
        nextRepaired.add('sfp_transceiver_1');
        nextRepaired.add('sfp_cages');
      }
      if (partId === 'patch_cables' || partId === 'patch_panel') {
        nextRepaired.add('patch_cables');
        nextRepaired.add('tor_switch');
      }
      setRepairedParts(nextRepaired);
      setActionFeed(
        language === 'fr'
          ? `Intervention réussie (${partName}) : ${spec?.displayRepaired || 'Composant réenfiché.'}`
          : `Serviced ${partName}: ${spec?.displayRepaired || 'Component reseated and latched.'}`
      );
    } else if (activeTool === 'multimeter') {
      const reading = isFaulted
        ? spec?.displayFaulted
        : repairedParts.has(partId)
        ? spec?.displayRepaired
        : spec?.displayNominal;
      setActionFeed(
        language === 'fr'
          ? `Mesure Multimètre [${partName}] : ${reading || 'Continuité nominale'}`
          : `Multimeter Probe [${partName}]: ${reading || 'Nominal continuity'}`
      );
    } else {
      const reading = isFaulted
        ? spec?.displayFaulted
        : repairedParts.has(partId)
        ? spec?.displayRepaired
        : spec?.displayNominal;
      setActionFeed(
        language === 'fr'
          ? `Inspection ${partName} — ${reading || 'OK'}`
          : `Inspected ${partName} — ${reading || 'OK'}`
      );
    }

    // Advance Guided Challenge if click satisfies current step
    if (mode === 'guided_challenge') {
      const nextStep = evalResult.nextStep;
      if (
        nextStep &&
        nextStep.requiredTool === activeTool &&
        nextStep.targetPartIds.includes(partId)
      ) {
        const locStep = getLocalizedScenarioStep(nextStep, language);
        setCompletedStepIds((prev) =>
          prev.includes(nextStep.id) ? prev : [...prev, nextStep.id]
        );
        setActionFeed(`✓ ${locStep.displaySuccess}`);
      }
    }
  };

  const handleSaveRun = async () => {
    setIsSavingRun(true);
    setSaveMessage(null);
    const localGrade = serverGradePreview;
    const passed = mode === 'sandbox' ? true : localGrade ? localGrade.passed : evalResult.passed;
    const score = mode === 'sandbox' ? 100 : localGrade ? localGrade.score : evalResult.score;
    const maxScore = 100;

    if (!user || user.isDemoPersona) {
      try {
        const key = 'netmentor_3d_freepass_runs';
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        existing.unshift({
          assembly: assemblyId,
          scenarioId: activeScenario.id,
          score,
          maxScore,
          passed,
          esdViolations: localGrade?.esdViolationCount || 0,
          completedAt: new Date().toISOString(),
        });
        localStorage.setItem(key, JSON.stringify(existing.slice(0, 15)));
      } catch {
        // ignore storage quota errors
      }
      setSaveMessage(
        language === 'fr'
          ? `Enregistré en mode Accès Libre (${score}/${maxScore} pts). Connectez-vous pour obtenir la validation serveur.`
          : `Saved to Free Pass browser log (${score}/${maxScore} pts). Sign in anytime for server grading.`
      );
      setIsSavingRun(false);
      return;
    }

    // Live signed-in Guided Mode -> server-graded sync pipeline + auto-certificate check
    if (mode === 'guided_challenge') {
      try {
        await enqueueHardware3dRun({
          scenarioId: activeScenario.id,
          scenarioTitle: localizedActiveScenario.displayTitle,
          assemblyId,
          actions: actionsLog,
          localScore: score,
          maxScore,
          passed,
        });
        setSaveMessage(
          isOnline
            ? language === 'fr'
              ? `Soumission 3D validée par le serveur (${score}/${maxScore} pts · ${
                  localGrade?.esdViolationCount || 0
                } violation ESD).`
              : `Submitted for server grading (${score}/${maxScore} pts · ${
                  localGrade?.esdViolationCount || 0
                } ESD violations).`
            : `${t('hardware3d.queuedOffline')} (${score}/${maxScore} pts).`
        );
      } catch (err) {
        console.error('Failed to enqueue 3D graded run:', err);
        setSaveMessage(
          language === 'fr'
            ? 'Échec de l’envoi serveur; réessayez une fois reconnecté.'
            : 'Unable to submit graded run right now; retry once reconnected.'
        );
      } finally {
        setIsSavingRun(false);
      }
      return;
    }

    // Sandbox exploration snapshot save
    try {
      await firestoreService.saveHardwareSimRun({
        userId: user.id,
        assembly: assemblyId,
        scenarioId: 'exploded_sandbox',
        mode: 'sandbox',
        score: 100,
        maxScore: 100,
        passed: true,
        stepsCompleted: completedStepIds,
        notes: actionFeed.slice(0, 220),
      });
      setSaveMessage(
        language === 'fr'
          ? 'Capture Sandbox enregistrée dans Firestore.'
          : 'Sandbox snapshot saved to Firestore.'
      );
    } catch (err) {
      console.error('Failed to save 3D sandbox run:', err);
      setSaveMessage(
        language === 'fr'
          ? 'Sauvegardé localement; synchronisation Firestore indisponible.'
          : 'Saved locally; Firestore sync unavailable right now.'
      );
    } finally {
      setIsSavingRun(false);
    }
  };

  const activeSpec = useMemo(() => {
    const raw = selectedPartId ? PART_TELEMETRY[selectedPartId] : null;
    return raw ? getLocalizedPartTelemetry(raw, language) : null;
  }, [selectedPartId, language]);

  const activePartFaulted =
    selectedPartId !== null &&
    faultedParts.has(selectedPartId) &&
    !repairedParts.has(selectedPartId);
  const activePartReading = activeSpec
    ? activePartFaulted
      ? activeSpec.displayFaulted
      : repairedParts.has(activeSpec.partId)
      ? activeSpec.displayRepaired
      : activeSpec.displayNominal
    : null;

  const hoverSpec = useMemo(() => {
    const raw = hoveredPartId ? PART_TELEMETRY[hoveredPartId] : null;
    return raw ? getLocalizedPartTelemetry(raw, language) : null;
  }, [hoveredPartId, language]);

  const displayScore =
    mode === 'guided_challenge' ? serverGradePreview?.score ?? evalResult.score : 100;
  const esdViolations = serverGradePreview?.esdViolationCount ?? 0;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#070b14] text-slate-100 flex flex-col font-sans">
      {/* Compact Top Hardware Lab Header */}
      <header className="h-14 shrink-0 border-b border-slate-800 bg-slate-950 px-3 sm:px-5 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigateTo(user ? 'dashboard' : 'landing')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-mono shrink-0 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {user ? t('nav.dashboard') : t('nav.home')}
            </span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="font-mono font-bold text-xs sm:text-sm text-white truncate">
              {t('hardware3d.title')}
            </span>
            {!user && (
              <span className="hidden md:inline text-[11px] font-mono text-emerald-400 shrink-0">
                · {language === 'fr' ? 'ACCÈS LIBRE' : 'FREE PASS'}
              </span>
            )}
          </div>
        </div>

        {/* Model Switcher */}
        <div className="hidden md:flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-lg font-mono text-[11px]">
          {HARDWARE_ASSEMBLIES.map((asm) => {
            const locAsm = getLocalizedAssembly(asm, language);
            return (
              <button
                key={asm.id}
                type="button"
                onClick={() => switchAssembly(asm.id)}
                className={`px-2.5 py-1 rounded transition ${
                  assemblyId === asm.id
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {locAsm.displayShortLabel}
              </button>
            );
          })}
        </div>

        {/* Mode, Score & Free Pass Auth CTA */}
        <div className="flex items-center gap-2 font-mono text-xs shrink-0">
          <div className="flex items-center bg-slate-900 border border-slate-800 p-0.5 rounded-lg text-[11px]">
            <button
              type="button"
              onClick={() => {
                setMode('guided_challenge');
                setFaultedParts(getInitialFaultsForScenario(activeScenario.id));
                setRepairedParts(new Set());
                resetSessionActionTracking();
              }}
              className={`px-2 py-1 rounded transition ${
                mode === 'guided_challenge'
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t('hardware3d.guidedMode')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('sandbox');
                setActionFeed(
                  language === 'fr'
                    ? 'Mode Inspection Libre actif — démontez et injectez des pannes.'
                    : 'Sandbox Mode active — rotate, explode layers, and inject faults freely.'
                );
              }}
              className={`px-2 py-1 rounded transition ${
                mode === 'sandbox'
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t('hardware3d.sandboxMode')}
            </button>
          </div>

          {mode === 'guided_challenge' && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300 font-bold tabular-nums">
              {displayScore}/100
            </span>
          )}

          {!user && (
            <button
              type="button"
              onClick={() => navigateTo('login')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-[11px] transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('nav.login')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Auto-Issued Maintenance Certificate Notice Banner */}
      {lastIssuedCertificates.length > 0 && (
        <div className="shrink-0 bg-emerald-950/90 border-b border-emerald-500/40 px-4 py-2 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-emerald-200 z-20">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-bold">{t('hardware3d.certAwarded')}</span>
            <span className="text-emerald-400/70">·</span>
            <span>{lastIssuedCertificates[0].title}</span>
            <span className="text-emerald-400/70">·</span>
            <span className="text-emerald-300">{lastIssuedCertificates[0].certHash}</span>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/verify/${encodeURIComponent(lastIssuedCertificates[0].certHash)}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px]"
          >
            <span>{t('cert.verifyNow')}</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Main Unobstructed 3D Spatial Viewport */}
      <div className="relative flex-1 min-h-0">
        <HardwareMaintenanceCanvas
          assemblyId={assemblyId}
          explodedPercent={explodedPercent}
          cameraPreset={cameraPreset}
          cameraTrigger={cameraTrigger}
          selectedPartId={selectedPartId}
          hoveredPartId={hoveredPartId}
          faultedParts={faultedParts}
          repairedParts={repairedParts}
          onPartHover={setHoveredPartId}
          onPartClick={handlePartClick}
        />

        {/* Minimal corner readout chip (top-left only) */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-lg space-y-1 font-mono text-[11px]">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-slate-800 text-slate-200">
            {esdGrounded ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span className={esdGrounded ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
              {esdGrounded ? t('hardware3d.esdGrounded') : t('hardware3d.esdUngrounded')}
            </span>
            {mode === 'guided_challenge' && esdViolations > 0 && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-rose-400 font-bold tabular-nums">
                  {t('hardware3d.esdPenaltyCount')}: {esdViolations}
                </span>
              </>
            )}
            <span className="text-slate-600">·</span>
            <span className="text-cyan-300 truncate">
              {hoverSpec
                ? hoverSpec.displayLabel
                : activeSpec
                ? activeSpec.displayLabel
                : language === 'fr'
                ? 'Cliquez un composant'
                : 'Click any 3D part'}
            </span>
          </div>

          {activeSpec && activePartReading && (
            <div className="px-2.5 py-1 rounded-lg bg-slate-950/90 border border-slate-800 text-slate-300 flex items-center gap-2">
              <Zap
                className={`w-3.5 h-3.5 shrink-0 ${
                  activePartFaulted ? 'text-amber-400' : 'text-emerald-400'
                }`}
              />
              <span className="truncate">{activePartReading}</span>
            </div>
          )}
        </div>
      </div>

      {/* Single Collapsible Bottom Control Dock */}
      <section className="shrink-0 border-t border-slate-800 bg-slate-950 z-20">
        <div className="px-3 sm:px-5 py-1.5 flex items-center justify-between gap-3 border-b border-slate-900 font-mono text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {evalResult.passed && mode === 'guided_challenge' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            )}
            <span className="text-slate-200 truncate">{actionFeed}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {saveMessage && (
              <span className="hidden lg:inline text-[11px] text-emerald-400">{saveMessage}</span>
            )}
            <button
              type="button"
              onClick={handleSaveRun}
              disabled={isSavingRun}
              className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 disabled:opacity-50"
            >
              <Save className="w-3 h-3" />
              <span>
                {isSavingRun
                  ? language === 'fr'
                    ? 'Envoi...'
                    : 'Saving...'
                  : mode === 'guided_challenge' && user && !user.isDemoPersona
                  ? t('hardware3d.submitGraded')
                  : t('hardware3d.saveSandbox')}
              </span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
              title={t('hardware3d.resetWorkbench')}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDockExpanded((v) => !v)}
              className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300 hover:text-white text-[11px] flex items-center gap-1"
              title="Toggle Controls (H)"
            >
              {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {dockExpanded
                  ? language === 'fr'
                    ? 'Masquer (H)'
                    : 'Hide (H)'
                  : language === 'fr'
                  ? 'Outils (H)'
                  : 'Show (H)'}
              </span>
            </button>
          </div>
        </div>

        {dockExpanded && (
          <div className="px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px]">
            {/* Mobile Assembly Switcher */}
            <div className="flex md:hidden items-center gap-1">
              {HARDWARE_ASSEMBLIES.map((asm) => {
                const locAsm = getLocalizedAssembly(asm, language);
                return (
                  <button
                    key={asm.id}
                    type="button"
                    onClick={() => switchAssembly(asm.id)}
                    className={`px-2 py-1 rounded border ${
                      assemblyId === asm.id
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                    }`}
                  >
                    {locAsm.displayShortLabel}
                  </button>
                );
              })}
            </div>

            {/* Maintenance Tools */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-slate-500 uppercase text-[10px] mr-0.5">
                {language === 'fr' ? 'Outil :' : 'Tool:'}
              </span>
              {TOOL_ITEMS.filter((item) => mode === 'sandbox' || item.id !== 'fault_inject').map(
                (tool) => {
                  const active = activeTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => setActiveTool(tool.id)}
                      title={language === 'fr' ? tool.hintFr : tool.hintEn}
                      className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 transition ${
                        active
                          ? 'bg-blue-600 border-blue-400 text-white font-bold'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {tool.icon}
                      <span>{language === 'fr' ? tool.labelFr : tool.labelEn}</span>
                    </button>
                  );
                }
              )}
            </div>

            {/* Scenario Selector + Next Guided Step */}
            {mode === 'guided_challenge' && (
              <div className="flex items-center gap-2 min-w-0 max-w-lg">
                <select
                  value={activeScenario.id}
                  onChange={(e) => selectScenario(e.target.value)}
                  aria-label="Select guided maintenance scenario"
                  className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  {GUIDED_SCENARIOS.map((sc) => {
                    const locSc = getLocalizedScenario(sc, language);
                    return (
                      <option key={sc.id} value={sc.id}>
                        {locSc.displayTitle}
                      </option>
                    );
                  })}
                </select>
                <span className="text-cyan-300 truncate hidden xl:inline" title={localizedActiveScenario.displayBrief}>
                  {localizedNextStep
                    ? `${language === 'fr' ? 'Suivant :' : 'Next:'} ${localizedNextStep.displayLabel}`
                    : language === 'fr'
                    ? 'Toutes étapes validées — Soumettez !'
                    : 'All steps verified — Submit run!'}
                </span>
              </div>
            )}

            {/* Exploded View Slider & Camera Presets */}
            <div className="flex items-center gap-3 flex-wrap">
              <label className="flex items-center gap-2 text-slate-400">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                <span>{language === 'fr' ? 'Éclaté' : 'Explode'}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={explodedPercent}
                  onChange={(e) => setExplodedPercent(Number(e.target.value))}
                  className="w-20 accent-cyan-400"
                />
                <span className="w-8 text-right text-white tabular-nums">{explodedPercent}%</span>
              </label>

              <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-0.5 rounded-lg">
                <Box className="w-3.5 h-3.5 text-slate-500 mx-1" />
                {(['iso', 'front', 'top', 'close'] as CameraPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setCameraPreset(p);
                      setCameraTrigger((n) => n + 1);
                    }}
                    className={`px-2 py-1 rounded uppercase text-[10px] transition ${
                      cameraPreset === p
                        ? 'bg-slate-700 text-white font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="w-full pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                {language === 'fr' ? 'Coach Vocal Mains-Libres :' : 'Hands-Free Voice Coach:'}
              </span>
              <VoiceCoachControl
                isOnline={isOnline}
                variant="compact"
                context={{
                  surface: 'hardware_3d',
                  assembly: assemblyId,
                  scenarioTitle:
                    mode === 'guided_challenge' ? localizedActiveScenario.displayTitle : '3D Free Sandbox',
                  selectedPart: selectedPartId || undefined,
                  esdGrounded,
                  faultedParts: Array.from(faultedParts),
                }}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
