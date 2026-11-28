import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Bot,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FileCheck,
  Flame,
  HardDriveDownload,
  Network,
  RotateCcw,
  Terminal as TerminalIcon,
  WifiOff,
  Wrench,
  Clock,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  OFFLINE_LAB_PACK,
  OfflineLabDefinition,
  T568B_CANONICAL_ORDER,
  evaluateLabAttempt,
  getOfflineLabById,
} from '../../../shared/offlineLabs';
import {
  authoredLabToOfflineDefinition,
  evaluateAuthoredYamlAttempt,
  simulateAuthoredCliOutput,
} from '../../../shared/authoredLabRunner';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { auth } from '../../lib/firebase';
import { AuthoredLabRecord, firestoreService } from '../../services/firestoreService';

const PIN_STYLE: Record<string, { label: string; color: string }> = {
  WO: { label: 'W/Orange', color: 'bg-orange-200 text-orange-950 border-orange-400' },
  O: { label: 'Orange', color: 'bg-orange-500 text-white border-orange-600' },
  WG: { label: 'W/Green', color: 'bg-emerald-200 text-emerald-950 border-emerald-400' },
  B: { label: 'Blue', color: 'bg-blue-600 text-white border-blue-700' },
  WB: { label: 'W/Blue', color: 'bg-blue-200 text-blue-950 border-blue-400' },
  G: { label: 'Green', color: 'bg-emerald-600 text-white border-emerald-700' },
  WBr: { label: 'W/Brown', color: 'bg-amber-200 text-amber-950 border-amber-400' },
  Br: { label: 'Brown', color: 'bg-amber-800 text-white border-amber-900' },
};

const INITIAL_FAULTY_PINS = ['WO', 'O', 'WB', 'B', 'WG', 'G', 'WBr', 'Br'];

export const InteractiveLabsView: React.FC = () => {
  const { id: routeLabId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { navigateTo, user, selectedLabId, setSelectedLabId } = useAuth();
  const { language, t } = useLanguage();
  const {
    isOnline,
    downloadedLabIds,
    queueItems,
    enqueueLabAttempt,
    downloadSingleLab,
    lastIssuedCertificates,
    clearLastIssuedCertificates,
  } = useOffline();

  const [publishedAuthoredLabs, setPublishedAuthoredLabs] = useState<AuthoredLabRecord[]>([]);

  useEffect(() => {
    if (!isOnline || !auth.currentUser || user?.isDemoPersona) {
      setPublishedAuthoredLabs([]);
      return;
    }
    const unsub = firestoreService.subscribePublishedAuthoredLabs(
      (labs) => setPublishedAuthoredLabs(labs),
      () => {
        // Non-fatal fallback
      }
    );
    return () => unsub();
  }, [isOnline, user?.isDemoPersona]);

  const authoredDefinitions = useMemo(
    () =>
      publishedAuthoredLabs.map((rec) => ({
        raw: rec,
        def: authoredLabToOfflineDefinition(rec),
      })),
    [publishedAuthoredLabs]
  );

  const activeLabId = routeLabId || selectedLabId || OFFLINE_LAB_PACK[0].id;
  const activeAuthoredEntry = authoredDefinitions.find((a) => a.def.id === activeLabId);
  const activeLab: OfflineLabDefinition =
    getOfflineLabById(activeLabId) || activeAuthoredEntry?.def || OFFLINE_LAB_PACK[0];
  const activeAuthoredYaml = activeAuthoredEntry?.raw.yamlContent || null;

  const isLabCachedOffline = downloadedLabIds.has(activeLab.id);
  const blockedOffline =
    !isOnline && !isLabCachedOffline && !activeAuthoredYaml && downloadedLabIds.size > 0;

  // Interactive simulator state
  const [terminalLines, setTerminalLines] = useState<string[]>(activeLab.initialTerminalLines);
  const [cliInput, setCliInput] = useState('');
  const [commandMode, setCommandMode] = useState<'exec' | 'priv' | 'config' | 'config-if' | 'config-router'>('priv');
  const [executedCommands, setExecutedCommands] = useState<string[]>([]);
  const [executedActions, setExecutedActions] = useState<string[]>([]);
  const [pinOrder, setPinOrder] = useState<string[]>([...INITIAL_FAULTY_PINS]);
  const [selectedPinIdx, setSelectedPinIdx] = useState<number | null>(null);

  // Socratic Hint Ladder (3 tiers bundled offline)
  const [hintTier, setHintTier] = useState<number>(0);

  // Grading & Sync Result
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionModal, setSubmissionModal] = useState<{
    attemptId: string;
    localScore: number;
    maxScore: number;
    passed: boolean;
    syncStatus: string;
    officialScore?: number;
  } | null>(null);

  const terminalEndRef = useRef<HTMLDivElement>(null);

  // Reset simulator state cleanly whenever activeLab switches
  useEffect(() => {
    setTerminalLines(activeLab.initialTerminalLines);
    setCliInput('');
    setCommandMode('priv');
    setExecutedCommands([]);
    setExecutedActions([]);
    setPinOrder([...INITIAL_FAULTY_PINS]);
    setSelectedPinIdx(null);
    setHintTier(0);
    setSubmissionModal(null);
  }, [activeLab.id]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [terminalLines]);

  const evaluation = useMemo(
    () =>
      activeAuthoredYaml
        ? evaluateAuthoredYamlAttempt(
            activeAuthoredYaml,
            {
              commands: executedCommands,
              actions: executedActions,
              pinOrder,
            },
            activeLab.id
          )
        : evaluateLabAttempt(activeLab.id, {
            commands: executedCommands,
            actions: executedActions,
            pinOrder,
          }),
    [activeAuthoredYaml, activeLab.id, executedCommands, executedActions, pinOrder]
  );

  // Reflect latest queue state for active submission modal if background sync finishes
  useEffect(() => {
    if (!submissionModal) return;
    const matched = queueItems.find((q) => q.id === submissionModal.attemptId);
    if (matched && matched.status !== submissionModal.syncStatus) {
      setSubmissionModal((prev) =>
        prev
          ? {
              ...prev,
              syncStatus: matched.status,
              officialScore: matched.officialScore,
            }
          : null
      );
    }
  }, [queueItems, submissionModal]);

  const getPrompt = () => {
    const host = activeLab.cliHostname || 'Device';
    if (commandMode === 'exec') return `${host}>`;
    if (commandMode === 'priv') return `${host}#`;
    if (commandMode === 'config') return `${host}(config)#`;
    if (commandMode === 'config-router') return `${host}(config-router)#`;
    return `${host}(config-if)#`;
  };

  const handleResetLab = () => {
    setTerminalLines(activeLab.initialTerminalLines);
    setCliInput('');
    setCommandMode('priv');
    setExecutedCommands([]);
    setExecutedActions([]);
    setPinOrder([...INITIAL_FAULTY_PINS]);
    setSelectedPinIdx(null);
    setSubmissionModal(null);
  };

  const runCliCommand = (rawCmd: string) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;
    const lower = cmd.toLowerCase();

    if (lower === 'clear') {
      setTerminalLines([]);
      setCliInput('');
      return;
    }

    const nextCommands = [...executedCommands, cmd];
    setExecutedCommands(nextCommands);

    const nextLines = [...terminalLines, `${getPrompt()} ${cmd}`];

    if (lower === 'help' || lower === '?') {
      nextLines.push(
        'Supported offline simulator commands:',
        ...(activeLab.cliSupportedCommands || ['enable', 'configure terminal', 'exit']).map(
          (c) => `  ${c}`
        ),
        '  exit / end / clear'
      );
    } else if (lower === 'enable') {
      setCommandMode('priv');
    } else if (lower === 'configure terminal' || lower === 'conf t') {
      setCommandMode('config');
    } else if (lower.startsWith('interface ') || lower.startsWith('int ')) {
      setCommandMode('config-if');
    } else if (lower === 'router ospf 1') {
      setCommandMode('config-router');
    } else if (lower === 'end') {
      setCommandMode('priv');
    } else if (lower === 'exit') {
      if (commandMode === 'config-if' || commandMode === 'config-router') setCommandMode('config');
      else if (commandMode === 'config') setCommandMode('priv');
      else setCommandMode('exec');
    } else if (activeAuthoredYaml) {
      const authoredOut = simulateAuthoredCliOutput(
        activeAuthoredYaml,
        cmd,
        nextCommands,
        activeLab.id
      );
      nextLines.push(...authoredOut);
    } else if (lower === 'switchport mode trunk') {
      nextLines.push('%LINEPROTO-5-UPDOWN: Interface Gi0/1 trunk encapsulation 802.1Q enabled.');
    } else if (lower.includes('native vlan 99')) {
      nextLines.push('%CDP-4-NATIVE_VLAN_RESTORED: Native VLAN mismatch resolved (VLAN 99).');
    } else if (lower.includes('ip address 192.168.10.65 255.255.255.192')) {
      nextLines.push('%IP-6-ADDR_SET: Gi0/0 assigned 192.168.10.65/26 (255.255.255.192).');
    } else if (lower === 'shutdown' || lower === 'shut') {
      nextLines.push('%LINK-5-CHANGED: Interface Gi0/2, changed state to administratively down.');
    } else if (lower === 'no shutdown' || lower === 'no shut') {
      nextLines.push('%LINK-3-UPDOWN: Interface state changed to UP / Line protocol UP.');
    } else if (lower === 'switchport port-security') {
      nextLines.push('%PORTSEC-6-ENABLED: Port security active on interface Gi0/2.');
    } else if (lower === 'switchport port-security maximum 2') {
      nextLines.push('%PORTSEC-6-MAX_MAC: Maximum learned MAC limit set to 2.');
    } else if (lower.includes('no network 10.10.0.0 0.0.0.3 area 1')) {
      nextLines.push('%OSPF-5-CFG: Removed Area 1 network advertisement for 10.10.0.0/30.');
    } else if (lower === 'network 10.10.0.0 0.0.0.3 area 0') {
      nextLines.push('%OSPF-5-ADJCHG: Process 1, Nbr 2.2.2.2 on Serial0/0/0 from LOADING to FULL!');
    } else if (lower.startsWith('show ') || lower.startsWith('sh ')) {
      const liveEval = evaluateLabAttempt(activeLab.id, { commands: nextCommands });
      nextLines.push(
        `--- Device Verification Output (${activeLab.cliHostname || 'Node'}) ---`,
        `Verified Objectives Passed: ${liveEval.rubricResults.filter((r) => r.passed).length}/${liveEval.rubricResults.length}`,
        `Current Configuration Score: ${liveEval.score}/${liveEval.maxScore}%`
      );
    } else if (lower.startsWith('ping ')) {
      const liveEval = evaluateLabAttempt(activeLab.id, { commands: nextCommands });
      const fixed = liveEval.score >= 70;
      nextLines.push(
        'Sending 5, 100-byte ICMP Echos, timeout is 2 seconds:',
        fixed ? '!!!!!' : '.!...',
        fixed
          ? 'Success rate is 100 percent (5/5), round-trip min/avg/max = 1/2/3 ms'
          : 'Success rate is 20 percent (1/5) — verify configuration first.'
      );
    } else {
      nextLines.push(`% Invalid command: "${cmd}". Type "help" for supported offline commands.`);
    }

    setTerminalLines(nextLines);
    setCliInput('');
  };

  const handlePinClick = (idx: number) => {
    if (selectedPinIdx === null) {
      setSelectedPinIdx(idx);
      return;
    }
    if (selectedPinIdx === idx) {
      setSelectedPinIdx(null);
      return;
    }
    const updated = [...pinOrder];
    const tmp = updated[selectedPinIdx];
    updated[selectedPinIdx] = updated[idx];
    updated[idx] = tmp;
    setPinOrder(updated);
    setSelectedPinIdx(null);
    setTerminalLines((prev) => [
      ...prev,
      `[CABLE BENCH] Swapped Pin ${selectedPinIdx + 1} <-> Pin ${idx + 1}: [${updated.join(' | ')}]`,
    ]);
  };

  const handleCablingAction = (actionId: 'crimp_rj45' | 'test_wiremap' | 'run_icmp_ping') => {
    const nextActions = executedActions.includes(actionId)
      ? executedActions
      : [...executedActions, actionId];
    setExecutedActions(nextActions);
    const t568bMatch = T568B_CANONICAL_ORDER.every((c, i) => pinOrder[i] === c);

    if (actionId === 'crimp_rj45') {
      setTerminalLines((prev) => [
        ...prev,
        `[CRIMP TOOL] RJ-45 plug terminated cleanly. Current pin map: ${pinOrder.join('-')}`,
      ]);
    } else if (actionId === 'test_wiremap') {
      setTerminalLines((prev) => [
        ...prev,
        t568bMatch
          ? '[WIREMAP PASS] Straight-through T568B verified across Pins 1–8. Zero crosstalk.'
          : '[WIREMAP FAIL] Split-pair fault still present! Expected: WO-O-WG-B-WB-G-WBr-Br.',
      ]);
    } else {
      setTerminalLines((prev) => [
        ...prev,
        t568bMatch
          ? '[ICMP PING] 5/5 replies from Switch-01 Gi0/4 (0% loss, 1ms RTT).'
          : '[ICMP PING] Request timed out (60% loss) due to wiremap mismatch.',
      ]);
    }
  };

  const handleHardwareAction = (actionId: string, outputLine: string) => {
    const nextActions = executedActions.includes(actionId)
      ? executedActions
      : [...executedActions, actionId];
    setExecutedActions(nextActions);
    setTerminalLines((prev) => [...prev, outputLine]);
  };

  const handleSubmitLab = async () => {
    setIsSubmitting(true);
    clearLastIssuedCertificates();
    try {
      const queued = await enqueueLabAttempt({
        labId: activeLab.id,
        labTitle: activeLab.title.en,
        contentVersion: activeLab.contentVersion,
        ...(activeAuthoredYaml ? { authoredYamlContent: activeAuthoredYaml } : {}),
        commands: executedCommands,
        actions: executedActions,
        pinOrder,
        localScore: evaluation.score,
        maxScore: evaluation.maxScore,
        passed: evaluation.passed,
      });

      // Also record draft status in Firestore local cache when authenticated cleanly (never official 'graded')
      if (isOnline && user && !user.isDemoPersona) {
        try {
          await firestoreService.saveLabSubmission({
            id: queued.id,
            studentId: user.id,
            studentName: user.name,
            labId: activeLab.id,
            labTitle: activeLab.title.en,
            score: evaluation.score,
            maxScore: evaluation.maxScore,
            status: evaluation.passed ? 'submitted' : 'in_progress',
          });
        } catch {
          // Non-fatal; encrypted sync queue retains authoritative attempt
        }
      }

      setSubmissionModal({
        attemptId: queued.id,
        localScore: evaluation.score,
        maxScore: evaluation.maxScore,
        passed: evaluation.passed,
        syncStatus: queued.status,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/95 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 font-mono text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="flex items-center gap-1.5 text-slate-400 hover:text-white transition shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">
              {language === 'fr' ? 'Tableau de bord' : 'Dashboard'}
            </span>
          </button>
          <span className="text-slate-700">|</span>

          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 font-bold border border-cyan-500/30 shrink-0">
              {activeLab.code}
            </span>
            <span className="text-white font-bold truncate max-w-xs sm:max-w-md">
              {activeLab.title[language]}
            </span>

            {isLabCachedOffline ? (
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                <span>{t('dl.availableOffline')}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => downloadSingleLab(activeLab)}
                className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] shrink-0"
              >
                <HardDriveDownload className="w-3 h-3 text-cyan-400" />
                <span>{language === 'fr' ? 'Mettre en cache' : 'Cache Offline'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTo('hardware_labs')}
            className="px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/50 text-cyan-300 hover:bg-cyan-950 transition flex items-center gap-1.5"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Open 3D Bench</span>
            <span className="sm:hidden">3D</span>
          </button>
          <button
            type="button"
            onClick={handleResetLab}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-300 hover:text-white transition flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{language === 'fr' ? 'Réinitialiser' : 'Reset'}</span>
          </button>
          <button
            type="button"
            onClick={handleSubmitLab}
            disabled={isSubmitting || blockedOffline}
            className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileCheck className="w-4 h-4" />
            <span>
              {isSubmitting
                ? language === 'fr'
                  ? 'Enregistrement...'
                  : 'Submitting...'
                : language === 'fr'
                ? 'Valider & Synchroniser'
                : 'Submit & Verify'}
            </span>
          </button>
        </div>
      </header>

      {/* 8-Lab Pack + Published Authored Labs Switcher Strip */}
      <div className="bg-slate-950 border-b border-slate-800 px-4 py-2 overflow-x-auto">
        <div className="flex items-center gap-2 font-mono text-[11px] min-w-max">
          <span className="text-slate-500 uppercase tracking-wider mr-1">
            {language === 'fr' ? 'Pack 8 Labs :' : '8-Lab Pack:'}
          </span>
          {OFFLINE_LAB_PACK.map((lab) => {
            const active = lab.id === activeLab.id;
            const cached = downloadedLabIds.has(lab.id);
            return (
              <button
                key={lab.id}
                type="button"
                onClick={() => {
                  setSelectedLabId(lab.id);
                  navigateTo('labs', { labId: lab.id });
                }}
                className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 font-bold'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {lab.category === 'network' ? (
                  <Network className="w-3 h-3 text-cyan-400" />
                ) : (
                  <Cpu className="w-3 h-3 text-amber-400" />
                )}
                <span>{lab.code}</span>
                {cached && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
              </button>
            );
          })}

          {authoredDefinitions.length > 0 && (
            <>
              <span className="text-slate-600 mx-1">|</span>
              <span className="text-emerald-400 uppercase tracking-wider mr-1">
                {t('labs.authoredSection')}:
              </span>
              {authoredDefinitions.map(({ def }) => {
                const active = def.id === activeLab.id;
                return (
                  <button
                    key={def.id}
                    type="button"
                    onClick={() => {
                      setSelectedLabId(def.id);
                      navigateTo('labs', { labId: def.id });
                    }}
                    className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold'
                        : 'bg-slate-900 border-emerald-500/30 text-emerald-300/80 hover:text-white'
                    }`}
                  >
                    <Network className="w-3 h-3 text-emerald-400" />
                    <span>{def.code}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* Main Two-Zone Workspace */}
      {blockedOffline ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-4">
            <WifiOff className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="text-lg font-bold text-white">
              {language === 'fr'
                ? 'Ce laboratoire n’est pas téléchargé hors-ligne'
                : 'This lab is not downloaded for offline use'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {language === 'fr'
                ? 'Sélectionnez un laboratoire déjà en cache ci-dessus ou ouvrez le Gestionnaire Hors-Ligne une fois connecté.'
                : 'Choose one of your cached labs from the 8-Lab Pack strip above, or visit the Download Manager when online.'}
            </p>
            <button
              type="button"
              onClick={() => navigateTo('downloads')}
              className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-mono text-xs font-bold"
            >
              {t('offline.openManager')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Deck (340px): Fault, Rubrics, Bundled 3-Tier Hint Ladder */}
          <aside className="w-full lg:w-88 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900/60 p-4 space-y-4 overflow-y-auto text-xs">
            {/* Scenario & Fault */}
            <div className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-500/30 space-y-1.5">
              <div className="flex items-center gap-2 text-amber-400 font-mono font-bold uppercase text-[11px]">
                <Flame className="w-4 h-4 shrink-0" />
                <span>{activeLab.faultName[language]}</span>
              </div>
              <p className="text-amber-100/90 text-xs leading-relaxed">
                {activeLab.faultDescription[language]}
              </p>
              <p className="text-slate-300 text-[11px] leading-relaxed pt-1 border-t border-amber-500/20">
                {activeLab.scenarioBrief[language]}
              </p>
            </div>

            {/* Topology Node Map */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 font-mono">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                {language === 'fr' ? 'Topologie / Banc Actif' : 'Active Topology / Bench'}
              </span>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300 font-bold">
                {activeLab.topologySummary.localNode}
              </div>
              <div className="text-center text-[10px] text-slate-500">
                ↕ {activeLab.topologySummary.linkLabel}
              </div>
              <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-purple-300 font-bold">
                {activeLab.topologySummary.peerNode}
              </div>
            </div>

            {/* Live Objective Rubric Checklist */}
            <div className="space-y-2">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span className="uppercase tracking-wider">
                  {language === 'fr' ? 'Objectifs Évalués' : 'Live Objectives'}
                </span>
                <span className="font-bold text-white tabular-nums">
                  {evaluation.score}/{evaluation.maxScore} pts
                </span>
              </div>
              <div className="space-y-1.5">
                {activeLab.rubric.map((rule) => {
                  const passed =
                    evaluation.rubricResults.find((r) => r.id === rule.id)?.passed || false;
                  return (
                    <div
                      key={rule.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                        passed
                          ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                            passed ? 'text-emerald-400' : 'text-slate-600'
                          }`}
                        />
                        <span className="text-[11px] leading-tight">
                          {rule.label[language]}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums shrink-0">
                        +{rule.points}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bundled 3-Tier Offline Hint Ladder */}
            <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30 space-y-2.5">
              <div className="flex items-center justify-between font-mono text-cyan-400 font-bold text-xs">
                <div className="flex items-center gap-1.5">
                  <Bot className="w-4 h-4" />
                  <span>
                    {isOnline
                      ? language === 'fr'
                        ? 'Échelle d’Indices'
                        : 'Socratic Hint Ladder'
                      : language === 'fr'
                      ? 'Indices Hors-Ligne'
                      : 'Offline Hint Ladder'}
                  </span>
                </div>
                <span className="text-[10px] tabular-nums">
                  {hintTier + 1}/3
                </span>
              </div>

              {!isOnline && (
                <div className="p-2 rounded-lg bg-amber-950/50 border border-amber-500/30 text-amber-200 text-[11px] leading-snug">
                  {t('dl.hintFallback')}
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[10px] font-mono uppercase text-cyan-300 font-bold">
                  Tier {activeLab.hints[hintTier].tier}: {activeLab.hints[hintTier].label[language]}
                </div>
                <p className="text-slate-200 text-xs leading-relaxed">
                  {activeLab.hints[hintTier].text[language]}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1 font-mono">
                {hintTier > 0 && (
                  <button
                    type="button"
                    onClick={() => setHintTier((h) => Math.max(0, h - 1))}
                    className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 text-[11px]"
                  >
                    ← Prev
                  </button>
                )}
                {hintTier < 2 && (
                  <button
                    type="button"
                    onClick={() => setHintTier((h) => Math.min(2, h + 1))}
                    className="flex-1 py-1 rounded bg-cyan-900/50 hover:bg-cyan-900/80 text-cyan-200 text-[11px] font-bold"
                  >
                    {language === 'fr' ? 'Indice Suivant →' : 'Next Hint Tier →'}
                  </button>
                )}
              </div>
            </div>
          </aside>

          {/* Right Stage: Interactive Simulator Canvas + Console */}
          <section className="flex-1 bg-black flex flex-col overflow-hidden">
            {/* Simulator-Specific Interactive Controls */}
            {activeLab.simulationType === 'cabling' && (
              <div className="p-4 border-b border-slate-800 bg-slate-900/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-white">
                    {language === 'fr'
                      ? 'Séquenceur RJ-45 (Cliquez deux broches pour échanger)'
                      : 'RJ-45 Pin Sequencer (Click any two pins to swap)'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    Target: T568B (WO • O • WG • B • WB • G • WBr • Br)
                  </span>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                  {pinOrder.map((code, idx) => {
                    const style = PIN_STYLE[code] || PIN_STYLE.WO;
                    const selected = selectedPinIdx === idx;
                    return (
                      <button
                        key={`${idx}-${code}`}
                        type="button"
                        onClick={() => handlePinClick(idx)}
                        className={`p-2 rounded-xl border text-center font-mono transition ${style.color} ${
                          selected ? 'ring-2 ring-cyan-400 scale-105' : ''
                        }`}
                      >
                        <div className="text-[10px] opacity-75">Pin {idx + 1}</div>
                        <div className="text-xs font-black">{code}</div>
                        <div className="text-[9px] truncate">{style.label}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-2 font-mono text-xs pt-1">
                  <button
                    type="button"
                    onClick={() => handleCablingAction('crimp_rj45')}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold"
                  >
                    1. Crimp RJ-45
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCablingAction('test_wiremap')}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                  >
                    2. Test Continuity Wiremap
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCablingAction('run_icmp_ping')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                  >
                    3. Run ICMP Ping Test
                  </button>
                </div>
              </div>
            )}

            {activeLab.simulationType === 'hardware_diag' && activeLab.hardwareControls && (
              <div className="p-4 border-b border-slate-800 bg-slate-900/70 space-y-3">
                <div className="flex items-center gap-2 font-mono text-xs font-bold text-amber-400">
                  <Wrench className="w-4 h-4" />
                  <span>
                    {language === 'fr'
                      ? 'Actions de Diagnostic & Réparation Matérielle'
                      : 'Interactive Hardware Workbench Controls'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeLab.hardwareControls.map((ctrl) => {
                    const done = executedActions.includes(ctrl.actionId);
                    return (
                      <button
                        key={ctrl.actionId}
                        type="button"
                        onClick={() => handleHardwareAction(ctrl.actionId, ctrl.outputLine)}
                        className={`p-3 rounded-xl border text-left transition flex items-start justify-between gap-2 ${
                          done
                            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                            : 'bg-slate-950 border-slate-800 hover:border-cyan-500/50 text-slate-200'
                        }`}
                      >
                        <div>
                          <div className="font-mono text-xs font-bold">{ctrl.label[language]}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {ctrl.detail[language]}
                          </div>
                        </div>
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            done ? 'text-emerald-400' : 'text-slate-600'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeLab.simulationType === 'cli' && activeLab.cliSupportedCommands && (
              <div className="px-4 py-2 border-b border-slate-800 bg-slate-900/70 flex items-center gap-1.5 overflow-x-auto font-mono text-[11px]">
                <span className="text-slate-500 shrink-0 mr-1">Quick CLI:</span>
                {activeLab.cliSupportedCommands.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => runCliCommand(cmd)}
                    className="px-2 py-1 rounded bg-slate-950 border border-slate-800 hover:border-cyan-500/50 text-cyan-300 shrink-0 transition"
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            )}

            {/* Terminal Output Stream */}
            <div className="flex-1 p-4 overflow-y-auto font-mono text-xs space-y-1 text-slate-300">
              {terminalLines.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.includes('MISMATCH') ||
                    line.includes('SWAP!') ||
                    line.includes('OUT OF SPEC') ||
                    line.includes('ERR') ||
                    line.includes('FAIL')
                      ? 'text-amber-400'
                      : line.includes('PASS') ||
                        line.includes('FULL') ||
                        line.includes('RESTORED') ||
                        line.includes('NOMINAL') ||
                        line.includes('UP')
                      ? 'text-emerald-400'
                      : line.startsWith(activeLab.cliHostname || 'Device')
                      ? 'text-cyan-300 font-bold'
                      : 'text-slate-300'
                  }
                >
                  {line}
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>

            {/* CLI Input Form (always visible for CLI labs, optional notes/diag in others) */}
            {activeLab.simulationType === 'cli' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runCliCommand(cliInput);
                }}
                className="p-3 border-t border-slate-800 bg-slate-950 flex items-center gap-2 font-mono text-xs"
              >
                <TerminalIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-emerald-400 font-bold shrink-0">{getPrompt()}</span>
                <input
                  type="text"
                  value={cliInput}
                  onChange={(e) => setCliInput(e.target.value)}
                  placeholder={
                    language === 'fr'
                      ? 'Tapez une commande IOS ou "help"...'
                      : 'Type Cisco IOS command or "help"...'
                  }
                  className="flex-1 bg-transparent text-white focus:outline-none caret-cyan-400"
                  autoFocus
                />
              </form>
            )}
          </section>
        </div>
      )}

      {/* Submission / Sync Status Modal */}
      {submissionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 font-mono text-xs space-y-5 shadow-2xl">
            <div className="text-center space-y-2">
              <div
                className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center text-2xl font-bold tabular-nums border ${
                  submissionModal.passed
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                }`}
              >
                {submissionModal.officialScore ?? submissionModal.localScore}%
              </div>

              <h3 className="text-lg font-bold text-white">
                {submissionModal.syncStatus === 'synced'
                  ? language === 'fr'
                    ? 'Note Officielle Confirmée !'
                    : 'Official Grade Verified!'
                  : submissionModal.syncStatus === 'conflict'
                  ? language === 'fr'
                    ? 'Conflit de Version Signalé'
                    : 'Content Version Conflict'
                  : language === 'fr'
                  ? 'Enregistré — En Attente de Sync'
                  : 'Saved Offline — Pending Sync'}
              </h3>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-[11px] font-bold">
                {submissionModal.syncStatus === 'synced' ? (
                  <span className="text-emerald-400 inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {t('offline.synced')} ({submissionModal.officialScore}%)
                    </span>
                  </span>
                ) : submissionModal.syncStatus === 'conflict' ? (
                  <span className="text-rose-400 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Conflict</span>
                  </span>
                ) : (
                  <span className="text-amber-300 inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4" />
                    <span>{t('offline.pendingSync')}</span>
                  </span>
                )}
              </div>

              <p className="text-slate-400 font-sans text-xs leading-relaxed">
                {submissionModal.syncStatus === 'synced'
                  ? language === 'fr'
                    ? 'Votre journal de commandes a été vérifié par le serveur et enregistré dans votre relevé officiel.'
                    : 'Your action log was deterministically verified by the server and recorded in your official grades.'
                  : language === 'fr'
                  ? 'Votre tentative est chiffrée dans IndexedDB et sera automatiquement vérifiée dès la reconnexion.'
                  : 'Your attempt is encrypted locally in IndexedDB and will sync automatically for official grading when online.'}
              </p>

              {lastIssuedCertificates.length > 0 && (
                <div className="mt-3 p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 text-left space-y-2">
                  <div className="flex items-center gap-2 text-emerald-300 font-bold text-xs">
                    <Award className="w-4 h-4 shrink-0" />
                    <span>{t('cert.earnedBannerTitle')}</span>
                  </div>
                  {lastIssuedCertificates.map((cert) => (
                    <div
                      key={cert.certHash}
                      className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-emerald-500/20"
                    >
                      <div className="min-w-0">
                        <div className="text-white font-bold truncate">{cert.title}</div>
                        <div className="text-emerald-400/80 font-mono truncate">{cert.certHash}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmissionModal(null);
                          navigate(`/verify/${encodeURIComponent(cert.certHash)}`);
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <span>{t('cert.verifyNow')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSubmissionModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold transition"
              >
                {language === 'fr' ? 'Continuer le Lab' : 'Continue Lab'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubmissionModal(null);
                  navigateTo('downloads');
                }}
                className="flex-1 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold transition"
              >
                {t('offline.openManager')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
