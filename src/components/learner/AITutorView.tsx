import React, { useState, useRef, useEffect } from 'react';
import {
  Terminal,
  Cpu,
  RefreshCw,
  Send,
  Paperclip,
  Code2,
  CheckCircle2,
  AlertTriangle,
  PlayCircle,
  HelpCircle,
  Zap,
  Headphones,
  FlaskConical,
  Copy,
  Check,
  Eye,
  X,
  History,
  GraduationCap,
  Sparkles,
  ShieldCheck,
  Network,
  Activity,
  RotateCcw,
  Wrench,
  ShieldAlert,
  Radio,
  Pause,
  Play,
  HardDrive,
  WifiOff,
  Plus,
  SearchCode,
  ImagePlus,
  Trash2,
  ArrowRight,
  Stethoscope,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { getAuthHeaders } from '../../lib/firebase';
import {
  AiChatThreadRecord,
  AiModelPreference,
  firestoreService,
} from '../../services/firestoreService';
import { VoiceCoachControl } from '../common/VoiceCoachControl';

interface DiagFindingItem {
  layerOrComponent: string;
  observation: string;
  evidence?: string;
  nextCheck: string;
}

interface DiagAnalysisResult {
  analysis: string;
  severity: 'critical' | 'warning' | 'info';
  subsystem: string;
  rootCauseSummary: string;
  findings: DiagFindingItem[];
  verificationCommands: string[];
  recommendedLabId?: string | null;
  socraticQuestions: string[];
  hasImage?: boolean;
  modelUsed?: string;
  offlineFallback?: boolean;
}

interface ChatEntry {
  id: string;
  sender: 'student' | 'tutor';
  timestamp: string;
  authorName: string;
  text: string;
  attachmentNote?: string;
  modelUsed?: string;
  offlineFallback?: boolean;
  isInitialMock?: boolean;
}

interface MaintenanceScenario {
  id: string;
  title: string;
  category: 'network' | 'hardware' | 'security';
  description: string;
  prompt: string;
  iconName: 'rotate' | 'activity' | 'shield' | 'zap' | 'wrench' | 'cpu';
  severity: 'Critical' | 'Warning' | 'Routine';
}

const MAINTENANCE_SCENARIOS: MaintenanceScenario[] = [
  {
    id: 'reset-router',
    title: 'Reset router configuration',
    category: 'network',
    description: 'Safe NVRAM erase, config-register 0x2142 ROMmon password recovery, and running-config backup safeguards',
    prompt: 'Scenario: Reset router configuration. How do I safely wipe untracked configs or perform a password recovery on a Cisco router while preserving running-config backups?',
    iconName: 'rotate',
    severity: 'Warning'
  },
  {
    id: 'port-flap',
    title: 'Analyze port flap',
    category: 'network',
    description: 'Carrier transitions, optical transceiver dBm thresholds, and link debounce timers',
    prompt: 'Scenario: Analyze port flap. Switchport Gi0/1 is experiencing intermittent carrier transitions. What Layer 1 and Layer 2 commands should I execute to isolate transceiver faults from duplex mismatches?',
    iconName: 'activity',
    severity: 'Critical'
  },
  {
    id: 'errdisable-recovery',
    title: 'Recover err-disabled port',
    category: 'security',
    description: 'BPDU Guard violations, port security MAC locks, and auto-recovery timers',
    prompt: 'Scenario: Recover err-disabled port. An edge access port entered err-disabled state after a student connected an unmanaged switch with BPDU Guard enabled. How do I clear the fault and set up errdisable recovery?',
    iconName: 'shield',
    severity: 'Warning'
  },
  {
    id: 'mtu-mismatch',
    title: 'Diagnose MTU mismatch',
    category: 'network',
    description: 'OSPF adjacency stuck in EXSTART/EXCHANGE due to packet size disparity',
    prompt: 'Scenario: Diagnose MTU mismatch. OSPF neighbor adjacency is stuck in EXSTART state between R1 and R2. How do I verify interface MTU and resolve Database Description packet drops?',
    iconName: 'zap',
    severity: 'Warning'
  },
  {
    id: 'power-rail-test',
    title: 'Test ATX power supply rails',
    category: 'hardware',
    description: 'Multimeter DC voltage verification (+12V, +5V, +3.3V, +5VSB standby rail)',
    prompt: 'Scenario: Test 24-Pin ATX power supply rails with a multimeter. A workstation fails to POST and shows no fan spin. How do I test +5VSB and bridge PS_ON# to verify all DC voltage rails within ±5% tolerance?',
    iconName: 'wrench',
    severity: 'Routine'
  },
  {
    id: 'ram-beep-codes',
    title: 'Inspect RAM POST beep codes',
    category: 'hardware',
    description: 'BIOS 3-beep memory failure, DIMM channel isolation, and gold contact cleaning',
    prompt: 'Scenario: Inspect RAM POST beep codes. A lab PC produces 1 long and 2 short beeps on boot. What memory channel isolation steps should I follow to identify faulty DDR4 DIMM modules or socket corrosion?',
    iconName: 'cpu',
    severity: 'Routine'
  }
];

export const AITutorView: React.FC = () => {
  const { user, navigateTo, setSelectedLabId } = useAuth();
  const { isOnline } = useOffline();
  const { language, t } = useLanguage();
  const { settings } = usePlatformConfig();
  
  // Chat state (persisted locally & in Firestore ai_chat_threads)
  const chatStorageKey = `netmentor_tutor_msgs_${user?.id || 'guest'}`;
  const defaultInitialMessage: ChatEntry = {
    id: 'init-student',
    sender: 'student',
    timestamp: '14:38:02',
    authorName: user?.name || 'Alex Mercer (Learner)',
    text: "Why is my VLAN not pinging across switch trunk links? I set up VLAN 10 and VLAN 20 on SW-Trunk and Edge-SW1, but hosts on VLAN 20 can't reach the default gateway on the core router.",
    attachmentNote: 'Telemetry attached: Pod #04 Running-Config Snapshot',
    isInitialMock: true,
  };

  const [messages, setMessages] = useState<ChatEntry[]>(() => {
    try {
      const saved = localStorage.getItem(chatStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return [defaultInitialMessage];
  });

  useEffect(() => {
    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore storage quota errors
    }
  }, [chatStorageKey, messages]);

  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [autoSanitize, setAutoSanitize] = useState(true);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [isSyncingTelemetry, setIsSyncingTelemetry] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [isTopologyModalOpen, setIsTopologyModalOpen] = useState(false);
  const [isEscalateModalOpen, setIsEscalateModalOpen] = useState(false);
  const [escalated, setEscalated] = useState(false);
  const [isEscalating, setIsEscalating] = useState(false);
  const [escalateError, setEscalateError] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState(`tutor-${Date.now().toString(36)}`);
  const [savedThreads, setSavedThreads] = useState<AiChatThreadRecord[]>([]);
  const [modelPreference, setModelPreference] = useState<AiModelPreference>('auto');
  const [selectedScenarioCategory, setSelectedScenarioCategory] = useState<'all' | 'network' | 'hardware' | 'security'>('all');
  const [isGeneratingScenario, setIsGeneratingScenario] = useState(false);

  // Multimodal Diagnostic Dump & Screenshot Analyzer State
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagEnv, setDiagEnv] = useState('Cisco IOS-XE');
  const [diagLog, setDiagLog] = useState('');
  const [diagRedact, setDiagRedact] = useState(true);
  const [diagImageBase64, setDiagImageBase64] = useState<string | null>(null);
  const [diagImageMime, setDiagImageMime] = useState<'image/png' | 'image/jpeg' | 'image/webp' | null>(null);
  const [diagImageName, setDiagImageName] = useState<string | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [diagResult, setDiagResult] = useState<DiagAnalysisResult | null>(null);
  const [diagEscalatedOk, setDiagEscalatedOk] = useState(false);
  const [copiedCmdIdx, setCopiedCmdIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!user || user.isDemoPersona || !isOnline) return;
    let cancelled = false;
    firestoreService
      .listUserChatThreads(user.id, 'tutor')
      .then((threads) => {
        if (!cancelled) setSavedThreads(threads);
      })
      .catch(() => {
        // Ignore offline/rules errors
      });
    return () => {
      cancelled = true;
    };
  }, [user, isOnline]);

  const persistTutorThread = async (nextMessages: ChatEntry[], targetId: string) => {
    if (!user || user.isDemoPersona || !isOnline) return;
    const firstUserMsg =
      nextMessages.find((m) => m.sender === 'student' && !m.isInitialMock)?.text ||
      nextMessages[0]?.text ||
      'Pod #04 Diagnostic Thread';
    const lastTutor = [...nextMessages].reverse().find((m) => m.sender === 'tutor');
    try {
      const saved = await firestoreService.saveChatThread({
        id: targetId,
        userId: user.id,
        surface: 'tutor',
        title: firstUserMsg.slice(0, 90),
        modelPreference,
        lastModelUsed: lastTutor?.modelUsed || 'gemini-4-hydrogen',
        messages: nextMessages.map((m) => ({
          id: m.id,
          role: m.sender === 'student' ? 'user' : 'assistant',
          text: m.text,
          modelUsed: m.modelUsed,
          timestamp: m.timestamp,
        })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setSavedThreads((prev) => [saved, ...prev.filter((t) => t.id !== saved.id)].slice(0, 12));
    } catch {
      // Non-fatal
    }
  };

  const renderScenarioIcon = (iconName: string) => {
    switch (iconName) {
      case 'rotate': return <RotateCcw className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
      case 'activity': return <Activity className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case 'shield': return <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
      case 'zap': return <Zap className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
      case 'wrench': return <Wrench className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case 'cpu': return <Cpu className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
      default: return <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
    }
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Simulated Live Pod Telemetry State
  const [isTelemetryStreaming, setIsTelemetryStreaming] = useState(true);
  const [isSpikeSimulated, setIsSpikeSimulated] = useState(false);
  const [telemetry, setTelemetry] = useState({
    cpu: 24.8,
    cpuCore0: 28.2,
    cpuCore1: 21.4,
    memoryUsedGB: 1.84,
    memoryTotalGB: 4.00,
    latencyMs: 1.4,
    jitterMs: 0.18,
    packetLossPct: 0.0,
    throughputTxKbps: 148,
    throughputRxKbps: 92,
    historyLatency: [1.2, 1.4, 1.3, 1.5, 1.2, 1.4, 1.6, 1.3, 1.4, 1.2, 1.5, 1.4, 1.3, 1.4, 1.2]
  });

  // Real-time simulated telemetry oscillation
  useEffect(() => {
    if (!isTelemetryStreaming) return;

    const interval = setInterval(() => {
      setTelemetry((prev) => {
        if (isSpikeSimulated) {
          const newLat = +(12.5 + Math.random() * 4.2).toFixed(1);
          return {
            ...prev,
            cpu: +(82.0 + Math.random() * 8.5).toFixed(1),
            cpuCore0: +(88.0 + Math.random() * 6.0).toFixed(1),
            cpuCore1: +(76.0 + Math.random() * 8.0).toFixed(1),
            memoryUsedGB: +(3.24 + Math.random() * 0.15).toFixed(2),
            latencyMs: newLat,
            jitterMs: +(1.4 + Math.random() * 0.8).toFixed(2),
            packetLossPct: +(1.8 + Math.random() * 1.5).toFixed(1),
            throughputTxKbps: Math.floor(820 + Math.random() * 210),
            throughputRxKbps: Math.floor(640 + Math.random() * 180),
            historyLatency: [...prev.historyLatency.slice(1), newLat]
          };
        } else {
          const latJitter = +(1.1 + Math.random() * 0.8).toFixed(1);
          const cpuFluct = +(21.0 + Math.random() * 6.5).toFixed(1);
          return {
            ...prev,
            cpu: cpuFluct,
            cpuCore0: +(cpuFluct * 1.15).toFixed(1),
            cpuCore1: +(cpuFluct * 0.85).toFixed(1),
            memoryUsedGB: +(1.80 + Math.random() * 0.08).toFixed(2),
            latencyMs: latJitter,
            jitterMs: +(0.12 + Math.random() * 0.09).toFixed(2),
            packetLossPct: 0.0,
            throughputTxKbps: Math.floor(130 + Math.random() * 35),
            throughputRxKbps: Math.floor(85 + Math.random() * 25),
            historyLatency: [...prev.historyLatency.slice(1), latJitter]
          };
        }
      });
    }, 1500);

    return () => clearInterval(interval);
  }, [isTelemetryStreaming, isSpikeSimulated]);

  const handleSimulateLoadSpike = () => {
    setIsSpikeSimulated(true);
    setSyncFeedback('WARNING: Injected 85% synthetic load & link packet buffer saturation into Pod #04!');
    setTimeout(() => {
      setIsSpikeSimulated(false);
      setSyncFeedback('Pod #04 load stabilized to nominal baseline.');
      setTimeout(() => setSyncFeedback(null), 3000);
    }, 8000);
  };

  const handleSendTelemetryToAI = () => {
    const diagnosticReport = `[LIVE TELEMETRY SNAPSHOT - Pod #04]
• CPU Load: ${telemetry.cpu}% (Core 0: ${telemetry.cpuCore0}%, Core 1: ${telemetry.cpuCore1}%)
• Memory Usage: ${telemetry.memoryUsedGB} GB / ${telemetry.memoryTotalGB} GB (${Math.round((telemetry.memoryUsedGB/telemetry.memoryTotalGB)*100)}%)
• RTT Latency: ${telemetry.latencyMs} ms (Jitter: ${telemetry.jitterMs} ms, Packet Loss: ${telemetry.packetLossPct}%)
• Throughput: Tx ${telemetry.throughputTxKbps} Kbps / Rx ${telemetry.throughputRxKbps} Kbps
• Active Node: SW-Trunk (vIOS-L2)
Can you analyze this telemetry snapshot and tell me if the resource consumption indicates buffer congestion or control-plane packet storm?`;
    handleSendMessage(diagnosticReport);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  // Handle Copy Config Snippet
  const handleCopySnippet = () => {
    const snippet = `! Cisco IOS VLAN 20 Remediation
enable
configure terminal
vlan 20
 name ENGINEERING_DATA
 state active
exit
interface GigabitEthernet0/1
 switchport trunk encapsulation dot1q
 switchport mode trunk
 switchport trunk allowed vlan add 20
 no shutdown
end
write memory`;
    navigator.clipboard.writeText(snippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2000);
  };

  // Sync Telemetry Action
  const handleSyncTelemetry = () => {
    setIsSyncingTelemetry(true);
    setSyncFeedback('Querying Pod #04 telemetry daemon...');
    setTimeout(() => {
      setIsSyncingTelemetry(false);
      setSyncFeedback('Pod #04 Telemetry Synchronized • Latency 1.2ms');
      setTimeout(() => setSyncFeedback(null), 3000);
    }, 1200);
  };

  // Reset Thread Action (creates a fresh Firestore thread id)
  const handleResetThread = () => {
    const nextId = `tutor-${Date.now().toString(36)}`;
    setActiveThreadId(nextId);
    setMessages([
      {
        id: 'init-student',
        sender: 'student',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        authorName: user?.name || 'Alex Mercer (Learner)',
        text: "Why is my VLAN not pinging across switch trunk links? I set up VLAN 10 and VLAN 20 on SW-Trunk and Edge-SW1, but hosts on VLAN 20 can't reach the default gateway on the core router.",
        attachmentNote: 'Telemetry attached: Pod #04 Running-Config Snapshot',
        isInitialMock: true,
      },
    ]);
  };

  // Sanitize input if toggle is enabled
  const sanitizeText = (raw: string, forceEnable?: boolean) => {
    if (!(forceEnable ?? autoSanitize)) return raw;
    return raw
      .replace(/password\s+\S+/gi, 'password [SANITIZED_SECRET]')
      .replace(/secret\s+\S+/gi, 'secret [SANITIZED_HASH]')
      .replace(/enable\s+secret\s+\S+/gi, 'enable secret [SANITIZED_HASH]')
      .replace(/snmp-server\s+community\s+\S+/gi, 'snmp-server community [SANITIZED_COMMUNITY]');
  };

  const handleDiagImageFile = (file: File | null | undefined) => {
    if (!file) return;
    setDiagError(null);
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setDiagError(
        language === 'fr'
          ? 'Format non supporté. Utilisez PNG, JPEG ou WebP.'
          : 'Unsupported image format. Use PNG, JPEG, or WebP.'
      );
      return;
    }
    if (file.size === 0 || file.size > 3 * 1024 * 1024) {
      setDiagError(
        language === 'fr'
          ? 'La capture d’écran doit faire moins de 3 Mo.'
          : 'Screenshot must be 3 MB or smaller.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      const base64Only = commaIdx >= 0 ? res.slice(commaIdx + 1) : res;
      setDiagImageBase64(base64Only);
      setDiagImageMime(file.type as 'image/png' | 'image/jpeg' | 'image/webp');
      setDiagImageName(file.name || 'clipboard-screenshot');
    };
    reader.onerror = () => {
      setDiagError(
        language === 'fr' ? 'Impossible de lire le fichier image.' : 'Could not read image file.'
      );
    };
    reader.readAsDataURL(file);
  };

  const handleLoadSampleFault = () => {
    setDiagError(null);
    setDiagEnv('Cisco IOS-XE');
    setDiagLog(`SW-Trunk# show interfaces trunk
Port        Mode             Encapsulation  Status        Native vlan
Gi0/1       on               802.1q         trunking      1

Port        Vlans in spanning tree forwarding state and not pruned
Gi0/1       1,10

%CDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch discovered on GigabitEthernet0/1 (1), with R1-CORE GigabitEthernet0/0 (99).
%SPANTREE-2-RECV_PVID_ERR: Received BPDU with inconsistent peer vlan id 99 on GigabitEthernet0/1 VLAN1.`);
  };

  const handleRunMultimodalDiag = async () => {
    setDiagError(null);
    setDiagEscalatedOk(false);

    if (!isOnline) {
      setDiagError(t('offline.bannerOffline'));
      return;
    }
    if (!settings.aiTutorEnabled) {
      setDiagError(t('diag.adminPaused'));
      return;
    }
    if (!diagLog.trim() && !diagImageBase64) {
      setDiagError(
        language === 'fr'
          ? 'Fournissez un extrait CLI/syslog ou joignez une capture d’écran.'
          : 'Provide a CLI/syslog dump or attach a diagnostic screenshot.'
      );
      return;
    }

    setDiagLoading(true);
    try {
      const headers = await getAuthHeaders();
      const cleanedLog = diagLog.trim()
        ? sanitizeText(diagLog.trim().slice(0, 8000), diagRedact)
        : '';
      const response = await fetch('/api/tutor/analyze-cli', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          logDump: cleanedLog,
          environmentType: diagEnv,
          ...(diagImageBase64 && diagImageMime
            ? { imageBase64: diagImageBase64, imageMimeType: diagImageMime }
            : {}),
          language,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | (DiagAnalysisResult & { error?: string; code?: string })
        | null;

      if (!response.ok || !payload) {
        if (response.status === 503 || payload?.code === 'AI_DISABLED_BY_ADMIN') {
          setDiagError(t('diag.adminPaused'));
        } else if (response.status === 401) {
          setDiagError(
            language === 'fr'
              ? 'Authentification requise pour lancer l’analyse multimodale.'
              : 'Sign in with a registered Firebase account to run multimodal analysis.'
          );
        } else {
          setDiagError(
            payload?.error ||
              (language === 'fr'
                ? 'Erreur lors de l’analyse diagnostique.'
                : 'Diagnostic analysis failed.')
          );
        }
        return;
      }

      setDiagResult(payload);
    } catch (err) {
      setDiagError(
        err instanceof Error
          ? err.message
          : language === 'fr'
          ? 'Impossible de joindre le service diagnostique.'
          : 'Unable to reach diagnostic service.'
      );
    } finally {
      setDiagLoading(false);
    }
  };

  const handleSubmitEscalation = async (topic: string, question: string, aiDraftContext?: string) => {
    setEscalateError(null);
    if (!user || user.isDemoPersona) {
      setEscalated(true);
      setDiagEscalatedOk(true);
      return;
    }
    setIsEscalating(true);
    try {
      await firestoreService.createAiEscalation({
        studentId: user.id,
        studentName: user.name,
        topic: topic.slice(0, 160),
        question: question.slice(0, 1000),
        ...(aiDraftContext ? { aiDraftContext: aiDraftContext.slice(0, 1000) } : {}),
        track: user.track === 'maintenance' ? 'maintenance' : user.track === 'networking' ? 'networking' : 'dual',
      });
      setEscalated(true);
      setDiagEscalatedOk(true);
    } catch (err) {
      setEscalateError(
        err instanceof Error
          ? err.message
          : language === 'fr'
          ? 'Impossible de créer le ticket d’escalade.'
          : 'Unable to submit escalation ticket.'
      );
    } finally {
      setIsEscalating(false);
    }
  };

  // Send message to server-side Gemini tutor with multi-turn history & modelPreference
  const handleSendMessage = async (textToSend?: string) => {
    const raw = textToSend || inputText;
    if (!raw.trim() || isLoading) return;

    const cleaned = sanitizeText(raw.trim());
    const studentEntry: ChatEntry = {
      id: `msg-${Date.now()}`,
      sender: 'student',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      authorName: user?.name || 'Alex Mercer (Learner)',
      text: cleaned,
      attachmentNote: autoSanitize ? 'Auto-Sanitized: Secrets & Hashes Protected' : undefined,
    };

    const withStudent = [...messages, studentEntry];
    setMessages(withStudent);
    setInputText('');

    if (!isOnline || !settings.aiTutorEnabled) {
      const policyNote = !settings.aiTutorEnabled
        ? 'Live AI Tutor is currently paused by System Administrator policy. Falling back to offline Socratic hint guidance: check "show interfaces trunk", inspect "switchport trunk allowed vlan", and run "vlan 20" in global config.'
        : `${t('dl.hintFallback')} For VLAN & Trunk diagnostics offline, run "show interfaces trunk", check "switchport trunk native vlan 99", or open any of the 8 cached Offline Labs to inspect the 3-tier hint ladder.`;
      setMessages((prev) => [
        ...prev,
        {
          id: `tutor-offline-${Date.now()}`,
          sender: 'tutor',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          authorName: !settings.aiTutorEnabled
            ? 'NetOps AI Tutor (Admin Policy Fallback)'
            : 'NetOps AI Tutor (Offline Cache)',
          modelUsed: 'offline-fallback',
          offlineFallback: true,
          text: policyNote,
        },
      ]);
      return;
    }

    setIsLoading(true);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/tutor/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: cleaned,
          history: messages.map((m) => ({
            sender: m.sender === 'student' ? 'user' : 'assistant',
            text: m.text,
          })),
          modelPreference,
          podContext: 'Pod #04 (CCNA Lab Track)',
          activeNode: 'SW-Trunk (vIOS-L2)',
          lessonContext: 'VLAN Trunking & 802.1Q Encapsulation Diagnostics',
          topic: 'Cisco IOS & Hardware Maintenance',
          activeTimestamp: '14:32',
        }),
      });

      const data = await response.json();

      if (response.status === 401) {
        setMessages((prev) => [
          ...prev,
          {
            id: `tutor-auth-${Date.now()}`,
            sender: 'tutor',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            authorName: 'NetOps AI Tutor',
            text: 'Live AI Tutor requests require an authenticated Firebase session. Sign in with a registered Firebase account to unlock server-verified Gemini tutoring.',
          },
        ]);
        return;
      }

      if (response.status === 503 || data?.code === 'AI_DISABLED_BY_ADMIN') {
        setMessages((prev) => [
          ...prev,
          {
            id: `tutor-policy-${Date.now()}`,
            sender: 'tutor',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            authorName: 'NetOps AI Tutor (Policy Notice)',
            text: `${data?.error || 'Live AI Tutor is disabled by System Administrator policy.'} You can continue practicing with the offline 3-tier Socratic hint ladder inside the Labs view.`,
          },
        ]);
        return;
      }

      if (response.status === 429) {
        setMessages((prev) => [
          ...prev,
          {
            id: `tutor-rl-${Date.now()}`,
            sender: 'tutor',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            authorName: 'NetOps AI Tutor',
            text: data.error || 'Rate limit reached for AI tutor requests. Please wait a moment before sending another query.',
          },
        ]);
        return;
      }

      const replyText =
        data.reply || "Let's isolate this issue methodically. Which interface status command can reveal the link state?";

      const tutorEntry: ChatEntry = {
        id: `tutor-${Date.now()}`,
        sender: 'tutor',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        authorName: 'NetOps AI Tutor',
        modelUsed: data.modelUsed || 'gemini-4-hydrogen',
        offlineFallback: Boolean(data.offlineFallback),
        text: replyText,
      };

      const updated = [...withStudent, tutorEntry];
      setMessages(updated);
      void persistTutorThread(updated, activeThreadId);
    } catch (err) {
      console.error('Failed to contact AI tutor:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: `tutor-err-${Date.now()}`,
          sender: 'tutor',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          authorName: 'NetOps AI Tutor (Fallback)',
          modelUsed: 'offline-fallback',
          offlineFallback: true,
          text: "Let's isolate this methodically. In an 802.1Q multi-switch fabric, if a VLAN is missing from the Spanning Tree forwarding list, inspect whether the VLAN database was created in global config mode using 'vlan <id>'.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="w-full space-y-6">
      
      {/* Top Telemetry Header Bar */}
      <div className="px-6 py-4 bg-slate-900/90 border border-slate-800 rounded-2xl flex flex-wrap items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20 shrink-0">
            <Cpu className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-lg font-bold text-white tracking-tight truncate">
                Socratic AI Engineering Mentor
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/30 text-emerald-400 font-mono text-xs font-semibold">
                Free Tier · Hydrogen + Flash Lite
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate mt-0.5 font-sans">
              Telemetry-aware pedagogical feedback for Cisco IOS, Junos, and Arista topologies & hardware diagnostics
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl font-mono text-xs">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'hydrogen', label: 'Hydrogen' },
                { id: 'flash_lite', label: 'Flash Lite' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setModelPreference(opt.id)}
                className={`px-2.5 py-1 rounded-lg transition ${
                  modelPreference === opt.id
                    ? 'bg-blue-600 text-white font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDiagOpen((o) => !o)}
            className={`px-3.5 py-1.5 rounded-xl font-mono text-xs font-semibold transition flex items-center gap-1.5 border ${
              diagOpen
                ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border-slate-700/60'
            }`}
          >
            <SearchCode className="w-3.5 h-3.5" />
            <span>{t('diag.button')}</span>
          </button>

          <button
            onClick={handleResetThread}
            className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-mono text-xs font-semibold transition flex items-center gap-1.5 border border-slate-700/60"
            title="Start a new diagnostic thread"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{language === 'fr' ? 'Nouveau Fil' : 'New Thread'}</span>
          </button>

          <button
            onClick={handleSyncTelemetry}
            disabled={isSyncingTelemetry}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-mono text-xs font-semibold shadow-md shadow-blue-600/20 transition flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingTelemetry ? 'animate-spin' : ''}`} />
            <span>{isSyncingTelemetry ? 'Syncing...' : 'Sync Lab Telemetry'}</span>
          </button>
        </div>
      </div>

      {/* Multimodal CLI Dump & Screenshot Diagnostic Analyzer Drawer */}
      {diagOpen && (
        <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-2 text-cyan-400 font-mono text-xs font-bold uppercase tracking-wider">
                <Stethoscope className="w-4 h-4" />
                <span>{t('diag.title')}</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">{t('diag.subtitle')}</p>
            </div>

            <div className="flex items-center gap-2 font-mono text-xs">
              <button
                type="button"
                onClick={handleLoadSampleFault}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-200 hover:border-cyan-500 transition"
              >
                {t('diag.loadSample')}
              </button>
              <button
                type="button"
                onClick={() => setDiagOpen(false)}
                className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Inputs Column */}
            <div className="lg:col-span-6 space-y-4 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-400 block">{t('diag.envLabel')}</label>
                  <select
                    value={diagEnv}
                    onChange={(e) => setDiagEnv(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="Cisco IOS-XE">Cisco IOS-XE</option>
                    <option value="Multi-Switch VLAN">Multi-Switch VLAN</option>
                    <option value="Linux/Ubuntu">Linux/Ubuntu</option>
                    <option value="Hardware PSU/POST">Hardware PSU/POST</option>
                    <option value="Firewall/Routing">Firewall/Routing</option>
                  </select>
                </div>

                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={diagRedact}
                      onChange={(e) => setDiagRedact(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 accent-emerald-500"
                    />
                    <span>{t('diag.redactToggle')}</span>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-slate-400">
                  <label>{t('diag.cliLabel')}</label>
                  <span className="tabular-nums text-[11px]">{diagLog.length} / 8000</span>
                </div>
                <textarea
                  rows={7}
                  maxLength={8000}
                  value={diagLog}
                  onChange={(e) => setDiagLog(e.target.value)}
                  onPaste={(e) => {
                    const items = e.clipboardData?.items;
                    if (!items) return;
                    for (let i = 0; i < items.length; i++) {
                      if (items[i].type.startsWith('image/')) {
                        const pastedFile = items[i].getAsFile();
                        if (pastedFile) handleDiagImageFile(pastedFile);
                      }
                    }
                  }}
                  placeholder="SW-Trunk# show interfaces trunk&#10;%CDP-4-NATIVE_VLAN_MISMATCH..."
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Screenshot Dropzone / Paste / Picker */}
              <div className="space-y-1.5">
                <label className="text-slate-400 block">{t('diag.imageLabel')}</label>
                {diagImageBase64 && diagImageMime ? (
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={`data:${diagImageMime};base64,${diagImageBase64}`}
                        alt="Diagnostic preview"
                        className="w-16 h-12 object-cover rounded border border-slate-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-slate-200 font-bold truncate">{diagImageName}</div>
                        <div className="text-[11px] text-emerald-400">{diagImageMime}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDiagImageBase64(null);
                        setDiagImageMime(null);
                        setDiagImageName(null);
                      }}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-400"
                      title="Remove image"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDiagImageFile(e.dataTransfer.files?.[0]);
                    }}
                    className="flex items-center justify-center gap-2 p-4 rounded-xl border border-dashed border-slate-700 hover:border-cyan-500 bg-slate-950 text-slate-400 cursor-pointer transition"
                  >
                    <ImagePlus className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>{t('diag.imageHint')}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleDiagImageFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {diagError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{diagError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleRunMultimodalDiag}
                disabled={diagLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Sparkles className={`w-4 h-4 ${diagLoading ? 'animate-spin' : ''}`} />
                <span>{diagLoading ? t('diag.analyzing') : t('diag.analyzeBtn')}</span>
              </button>
            </div>

            {/* Structured Findings Result Column */}
            <div className="lg:col-span-6 rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-4">
              {!diagResult ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center text-slate-500 font-mono text-xs px-6 space-y-2">
                  <SearchCode className="w-8 h-8 text-slate-700" />
                  <p>
                    {language === 'fr'
                      ? 'Les constats structurés par couche OSI/matérielle et les commandes de vérification s’afficheront ici.'
                      : 'Structured layer-by-layer root cause triage, verification commands, and lab launcher will appear here.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3 font-mono">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-bold uppercase ${
                          diagResult.severity === 'critical'
                            ? 'text-rose-400'
                            : diagResult.severity === 'warning'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        [{diagResult.severity}]
                      </span>
                      <span className="text-slate-200 font-bold">{diagResult.subsystem}</span>
                    </div>
                    <span className="text-[11px] text-cyan-400">
                      {diagResult.modelUsed || 'gemini-4-hydrogen'}
                    </span>
                  </div>

                  <div>
                    <div className="text-[11px] font-mono uppercase text-slate-400 mb-1">
                      {t('diag.rootCause')}
                    </div>
                    <p className="text-slate-200 leading-relaxed">{diagResult.rootCauseSummary}</p>
                  </div>

                  {diagResult.findings.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono uppercase text-slate-400">
                        {t('diag.findings')}
                      </div>
                      {diagResult.findings.map((f, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                          <div className="font-mono font-bold text-cyan-300">{f.layerOrComponent}</div>
                          <div className="text-slate-200">{f.observation}</div>
                          {f.evidence && (
                            <div className="font-mono text-[11px] text-slate-400">{f.evidence}</div>
                          )}
                          <div className="text-emerald-400 font-mono text-[11px]">→ {f.nextCheck}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {diagResult.verificationCommands.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-mono uppercase text-slate-400">
                        {t('diag.verifyCmds')}
                      </div>
                      <div className="space-y-1">
                        {diagResult.verificationCommands.map((cmd, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-cyan-300"
                          >
                            <code className="truncate">{cmd}</code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(cmd);
                                setCopiedCmdIdx(idx);
                                setTimeout(() => setCopiedCmdIdx(null), 1500);
                              }}
                              className="text-slate-400 hover:text-white shrink-0"
                            >
                              {copiedCmdIdx === idx ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800 font-mono">
                    <button
                      type="button"
                      onClick={() => {
                        const summaryPrompt = `Diagnostic Summary (${diagResult.subsystem}): ${diagResult.rootCauseSummary}\n${
                          diagResult.socraticQuestions[0] || ''
                        }`;
                        setDiagOpen(false);
                        void handleSendMessage(summaryPrompt);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5"
                    >
                      <span>{t('diag.discussChat')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    {diagResult.recommendedLabId && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLabId(diagResult.recommendedLabId!);
                          navigateTo('labs');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 font-bold flex items-center gap-1.5"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>{t('diag.launchRecLab')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isEscalating}
                      onClick={() =>
                        handleSubmitEscalation(
                          `[${diagEnv}] ${diagResult.subsystem}`,
                          diagResult.rootCauseSummary,
                          diagResult.analysis
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Headphones className="w-3.5 h-3.5" />
                      <span>{t('diag.escalateInst')}</span>
                    </button>
                  </div>

                  {diagEscalatedOk && (
                    <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-mono text-[11px]">
                      ✓ {t('diag.escalatedOk')}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Offline / Admin Policy AI Fallback Banner */}
      {(!isOnline || !settings.aiTutorEnabled) && (
        <div className="p-3 bg-amber-950/80 border border-amber-500/40 rounded-xl text-amber-200 font-mono text-xs flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            {!settings.aiTutorEnabled ? (
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>
              {!settings.aiTutorEnabled
                ? 'AI Tutor is paused by System Administrator policy — offline Socratic hint guidance active.'
                : t('dl.hintFallback')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('labs')}
            className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 transition"
          >
            {t('nav.labs')}
          </button>
        </div>
      )}

      {/* Sync Toast Feedback */}
      {syncFeedback && (
        <div className="p-3 bg-emerald-950/80 border border-emerald-500/40 rounded-xl text-emerald-300 font-mono text-xs flex items-center gap-2 transition animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{syncFeedback}</span>
        </div>
      )}

      {/* Main Two-Pane Split Layout (8-col Left Chat + 4-col Right Rail) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        
        {/* Left Chat & Diagnostic Pane (xl:col-span-8) */}
        <section className="xl:col-span-8 flex flex-col rounded-2xl bg-slate-900 border border-slate-800 shadow-xl overflow-hidden min-h-[720px] justify-between">
          
          {/* Thread Meta Bar */}
          <div className="px-6 py-3.5 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 font-mono text-xs text-slate-300">
              <span className="text-blue-400 font-bold">●</span>
              <span>Thread {activeThreadId.slice(0, 14)} • Multi-Turn Diagnostic Session</span>
            </div>
            <div className="flex items-center gap-4 font-mono text-xs text-slate-400">
              <span className="text-blue-400">Pod #04 Attached</span>
              <span className="text-emerald-400 font-medium">Firestore Sync Ready</span>
            </div>
          </div>

          {/* Chat Messages Stream */}
          <div className="flex-1 p-6 overflow-y-auto space-y-6">
            
            {/* Student initial issue bubble */}
            <div className="flex justify-end gap-3.5">
              <div className="max-w-2xl flex flex-col items-end">
                <div className="flex items-center gap-2 mb-1.5 font-mono text-xs">
                  <span className="text-slate-500">14:38:02</span>
                  <span className="font-semibold text-white">{user?.name || 'Alex Mercer'} (Learner)</span>
                </div>
                <div className="p-4 rounded-2xl rounded-tr-none bg-blue-600 text-white shadow-md font-sans text-sm leading-relaxed">
                  Why is my VLAN not pinging across switch trunk links? I set up VLAN 10 and VLAN 20 on SW-Trunk and Edge-SW1, but hosts on VLAN 20 can't reach the default gateway on the core router.
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-slate-400 font-mono text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Telemetry attached: Pod #04 Running-Config Snapshot</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-950 border border-blue-500/40 flex items-center justify-center text-blue-300 font-mono font-bold text-xs shrink-0 mt-1">
                {(user?.name || 'AM').slice(0, 2).toUpperCase()}
              </div>
            </div>

            {/* Socratic AI Mentor Curated Response Breakdown */}
            <div className="flex gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-400 shrink-0 shadow mt-1">
                <Terminal className="w-5 h-5 text-blue-400" />
              </div>
              <div className="flex-1 max-w-3xl space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white text-sm">NetOps AI Tutor</span>
                    <span className="px-2 py-0.5 rounded bg-blue-950/80 border border-blue-500/30 text-blue-300 font-mono text-xs">
                      Socratic Diagnostic Mode
                    </span>
                  </div>
                  <span className="font-mono text-xs text-emerald-400">
                    gemini-4-hydrogen
                  </span>
                </div>

                <div className="p-5 rounded-2xl rounded-tl-none bg-slate-950/80 border border-slate-800 text-slate-200 space-y-4 shadow-inner">
                  <p className="text-sm text-slate-300 leading-relaxed font-sans">
                    Let’s isolate this methodically before applying changes. In an 802.1Q multi-switch fabric, connectivity across a trunk link requires alignment along three critical control-plane checkpoints:
                  </p>

                  {/* 3 Checkpoint Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="font-mono text-xs text-blue-400 uppercase font-bold">1. Encapsulation</div>
                      <div className="text-xs text-slate-400 mt-1 font-sans">Tagging validation via standard 802.1Q framing on both ends.</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="font-mono text-xs text-emerald-400 uppercase font-bold">2. Allowed Lists</div>
                      <div className="text-xs text-slate-400 mt-1 font-sans">Pruning filters excluding target broadcast domains across trunks.</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="font-mono text-xs text-rose-400 uppercase font-bold">3. Native VLAN</div>
                      <div className="text-xs text-slate-400 mt-1 font-sans">CDP native VLAN mismatch warnings leaking untagged traffic.</div>
                    </div>
                  </div>

                  {/* Curriculum Jump Link */}
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                    <PlayCircle className="w-5 h-5 text-blue-400 shrink-0" />
                    <span className="text-xs text-slate-300 flex-1 font-sans">
                      <strong className="text-white">Curriculum Link:</strong> CCNA 200-301 • Mod 2.4 "VLAN Trunking & Native Mismatch"
                    </span>
                    <button
                      onClick={() => navigateTo('learn')}
                      className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-mono text-xs font-semibold shadow transition flex items-center gap-1"
                    >
                      <span>Jump to [14:32]</span>
                    </button>
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed font-sans">
                    I pulled telemetry directly from your active <code className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-xs text-cyan-400">Pod #04 (SW-Trunk)</code>. Inspect the output below closely. What do you observe in the <span className="font-semibold text-white">Vlans in spanning tree forwarding state</span> list for GigabitEthernet0/1?
                  </p>

                  {/* Live IOS Terminal Output Window */}
                  <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl font-mono text-xs">
                    <div className="px-3.5 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-slate-400">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span>
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                        <span className="ml-2 text-slate-300">SW-Trunk# show interfaces trunk</span>
                      </div>
                      <span className="text-emerald-400 font-semibold text-[11px]">Live IOS Output</span>
                    </div>
                    <div className="p-4 space-y-1.5 overflow-x-auto leading-relaxed text-slate-300">
                      <div className="text-slate-500">Port        Mode             Encapsulation  Status        Native vlan</div>
                      <div>Gi0/1       on               802.1q         trunking      <span className="text-amber-400 font-bold">1</span></div>
                      <div className="text-slate-500 pt-1.5">Port        Vlans allowed on trunk</div>
                      <div>Gi0/1       <span className="text-cyan-400 font-bold">1-10,20,99</span></div>
                      <div className="text-slate-500 pt-1.5">Port        Vlans allowed and active in management domain</div>
                      <div>Gi0/1       1,10,20,99</div>
                      <div className="text-slate-500 pt-1.5">Port        Vlans in spanning tree forwarding state and not pruned</div>
                      <div className="bg-rose-950/70 border border-rose-500/30 p-1.5 rounded text-rose-200">
                        Gi0/1       <span className="underline decoration-wavy decoration-rose-500 font-bold text-amber-300">1,10</span> 
                        <span className="text-rose-400 text-xs ml-3">// NOTE: Notice VLAN 20 is completely missing here!</span>
                      </div>
                    </div>
                  </div>

                  {/* Socratic Question Box */}
                  <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start gap-2.5">
                    <HelpCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-300 font-sans leading-relaxed">
                      <strong className="text-white">Socratic Question for you:</strong> If VLAN 20 is configured in the allowed list, but omitted from the Spanning Tree forwarding state on that switchport, has the VLAN database actually been created with the <code className="px-1 py-0.5 bg-slate-950 rounded font-mono text-cyan-300">vlan 20</code> command in global config mode?
                    </div>
                  </div>
                </div>

                {/* Quick Action Buttons Deck */}
                <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-xs">
                  <button
                    onClick={() => handleSendMessage("Can you explain line-by-line why VLAN 20 is excluded from Spanning Tree forwarding state?")}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition flex items-center gap-1.5 border border-slate-700/60"
                  >
                    <Zap className="w-3.5 h-3.5 text-blue-400" />
                    <span>Explain CLI Output</span>
                  </button>

                  <button
                    onClick={() => setIsEscalateModalOpen(true)}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition flex items-center gap-1.5 border border-slate-700/60"
                  >
                    <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Escalate to Marcus Vance</span>
                  </button>

                  <button
                    onClick={() => {
                      setSelectedLabId('lab-vlan-trunking-01');
                      navigateTo('labs');
                    }}
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold transition flex items-center gap-1.5 shadow-md shadow-blue-600/20"
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>Spin Up Diagnostic Sandbox Pod</span>
                  </button>

                  <button
                    onClick={handleCopySnippet}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition flex items-center gap-1.5 border border-slate-700/60"
                  >
                    {copiedSnippet ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSnippet ? 'Copied to Clipboard!' : 'Copy Verified Config Snippet'}</span>
                  </button>
                </div>

              </div>
            </div>

            {/* Dynamic Conversation Items (beyond initial mock) */}
            {messages.slice(1).map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3.5 ${msg.sender === 'student' ? 'justify-end' : ''}`}
              >
                {msg.sender === 'tutor' && (
                  <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-400 shrink-0 shadow mt-1">
                    <Terminal className="w-5 h-5 text-blue-400" />
                  </div>
                )}

                <div className={`max-w-2xl flex flex-col ${msg.sender === 'student' ? 'items-end' : ''}`}>
                  <div className="flex items-center gap-2 mb-1.5 font-mono text-xs flex-wrap">
                    <span className="text-slate-500">{msg.timestamp}</span>
                    <span className="font-semibold text-white">{msg.authorName}</span>
                    {msg.sender === 'tutor' && msg.modelUsed && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-300 text-[10px]">
                        {msg.modelUsed}
                        {msg.offlineFallback ? ' (offline)' : ''}
                      </span>
                    )}
                  </div>

                  <div
                    className={`p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap font-sans ${
                      msg.sender === 'student'
                        ? 'rounded-tr-none bg-blue-600 text-white shadow-md'
                        : 'rounded-tl-none bg-slate-950/90 border border-slate-800 text-slate-200 shadow-inner'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {msg.attachmentNote && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-slate-400 font-mono text-xs">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{msg.attachmentNote}</span>
                    </div>
                  )}
                </div>

                {msg.sender === 'student' && (
                  <div className="w-10 h-10 rounded-xl bg-blue-950 border border-blue-500/40 flex items-center justify-center text-blue-300 font-mono font-bold text-xs shrink-0 mt-1">
                    {(user?.name || 'AM').slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
            ))}

            {/* Live Inference Indicator */}
            {isLoading && (
              <div className="flex gap-3.5 items-center text-slate-400 font-mono text-xs">
                <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-400 shrink-0">
                  <Terminal className="w-5 h-5 text-blue-400 animate-spin" />
                </div>
                <div className="flex items-center gap-2 p-3 bg-slate-950 rounded-xl border border-slate-800 text-slate-300">
                  <span>
                    NetOps AI Mentor is analyzing telemetry ({modelPreference === 'flash_lite' ? 'Flash Lite' : modelPreference === 'hydrogen' ? 'Hydrogen' : 'Auto Router'})...
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Prompt Deck & Quick-Action Suggestion Bar */}
          <div className="p-5 bg-slate-950/90 border-t border-slate-800 space-y-4">
            
            {/* Quick-Action Suggestion Bar Header */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-cyan-400" />
                  <span className="font-mono text-xs font-bold text-white uppercase tracking-wider">
                    Quick-Action Maintenance Scenarios
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
                    (Free Tier · Auto / Hydrogen / Flash Lite)
                  </span>
                </div>

                {/* Scenario Category Filters & Dynamic Generator */}
                <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
                  <div className="p-0.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center gap-1">
                    <button
                      onClick={() => setSelectedScenarioCategory('all')}
                      className={`px-2 py-0.5 rounded-md transition ${
                        selectedScenarioCategory === 'all'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      All
                    </button>
                    <button
                      onClick={() => setSelectedScenarioCategory('network')}
                      className={`px-2 py-0.5 rounded-md transition ${
                        selectedScenarioCategory === 'network'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Network
                    </button>
                    <button
                      onClick={() => setSelectedScenarioCategory('hardware')}
                      className={`px-2 py-0.5 rounded-md transition ${
                        selectedScenarioCategory === 'hardware'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Hardware
                    </button>
                  </div>

                  <button
                    onClick={async () => {
                      setIsGeneratingScenario(true);
                      await handleSendMessage("Generate a new unexpected dynamic IT maintenance scenario for Pod #04 (e.g. broadcast storm, BGP routing blackhole, or PSU ripple voltage). Give me the symptom, the CLI command to verify it, and ask a Socratic troubleshooting question.");
                      setIsGeneratingScenario(false);
                    }}
                    disabled={isGeneratingScenario || isLoading}
                    className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-bold transition flex items-center gap-1.5 shadow-sm shadow-blue-500/20 disabled:opacity-50"
                    title="Generate a brand new randomized maintenance scenario with Gemini"
                  >
                    <Sparkles className={`w-3.5 h-3.5 text-amber-300 ${isGeneratingScenario ? 'animate-spin' : ''}`} />
                    <span>{isGeneratingScenario ? 'Generating...' : 'Dynamic Scenario'}</span>
                  </button>
                </div>
              </div>

              {/* Maintenance Scenarios Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 font-mono text-xs">
                {MAINTENANCE_SCENARIOS
                  .filter((s) => selectedScenarioCategory === 'all' || s.category === selectedScenarioCategory)
                  .map((scenario) => (
                    <button
                      key={scenario.id}
                      onClick={() => handleSendMessage(scenario.prompt)}
                      className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-blue-500/60 hover:bg-slate-850 text-left transition group space-y-1 relative shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {renderScenarioIcon(scenario.iconName)}
                          <span className="font-bold text-white group-hover:text-cyan-300 transition-colors truncate">
                            {scenario.title}
                          </span>
                        </div>
                        <span className={`px-1.5 py-0.2 rounded text-[9px] font-black shrink-0 ${
                          scenario.severity === 'Critical' ? 'bg-rose-950 text-rose-400 border border-rose-500/30' :
                          scenario.severity === 'Warning' ? 'bg-amber-950 text-amber-400 border border-amber-500/30' :
                          'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                        }`}>
                          {scenario.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 font-sans line-clamp-1">
                        {scenario.description}
                      </p>
                    </button>
                  ))}
              </div>
            </div>

            {/* Input Box Container */}
            <div className="relative bg-slate-900 rounded-2xl border border-slate-800 p-2 focus-within:border-blue-500/70 transition shadow-inner">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a diagnostic question or paste CLI commands (e.g., 'show ip interface brief')..."
                rows={3}
                className="w-full bg-transparent resize-none p-2 font-sans text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />

              <div className="flex items-center justify-between pt-1 px-1 flex-wrap gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    onClick={() => {
                      setInputText((prev) => prev ? `${prev}\n[Snapshot Attached: Pod #04 GigabitEthernet0/1 Config]` : `[Snapshot Attached: Pod #04 GigabitEthernet0/1 Config]`);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                    title="Attach Packet Capture or Running Config"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => {
                      setInputText((prev) => `${prev}\n\`\`\`cisco\nSW-Trunk# show vlan brief\n\`\`\``);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                    title="Terminal Snippet Mode"
                  >
                    <Code2 className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => setAutoSanitize(!autoSanitize)}
                    className={`flex items-center gap-1 ml-1.5 px-2.5 py-1 rounded-lg font-mono text-[11px] transition ${
                      autoSanitize
                        ? 'bg-emerald-950/70 border border-emerald-500/30 text-emerald-400'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                    title="Toggle auto-sanitization of secret passwords and cryptographic hashes"
                  >
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    <span>Auto-Sanitize Passwords</span>
                  </button>

                  <VoiceCoachControl
                    isOnline={isOnline}
                    variant="toolbar"
                    context={{
                      surface: 'tutor',
                      podContext: 'Pod #04 (CCNA Lab Track) · SW-Trunk (vIOS-L2)',
                    }}
                    onTurnComplete={(turn) => {
                      const nowStr = new Date().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      });
                      setMessages((prev) => [
                        ...prev,
                        {
                          id: `voice-stu-${Date.now()}`,
                          sender: 'student',
                          timestamp: nowStr,
                          authorName: user?.name || 'Alex Mercer (Voice)',
                          text: `🎙️ ${turn.transcript}`,
                        },
                        {
                          id: `voice-tut-${Date.now() + 1}`,
                          sender: 'tutor',
                          timestamp: nowStr,
                          authorName: 'NetOps AI Voice Coach',
                          modelUsed: turn.modelUsed || 'gemini-4-hydrogen',
                          text: turn.reply,
                        },
                      ]);
                    }}
                  />
                </div>

                <div className="flex items-center gap-3">
                  <span className="hidden md:inline font-mono text-[11px] text-slate-500">
                    Press Enter to send, Shift+Enter for newline
                  </span>
                  <button
                    onClick={() => handleSendMessage()}
                    disabled={isLoading || !inputText.trim()}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-mono text-xs font-semibold transition flex items-center gap-1.5 shadow-md shadow-blue-600/20"
                  >
                    <span>Send</span>
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

          </div>

        </section>

        {/* Right Side Telemetry & Context Rail (xl:col-span-4) */}
        <aside className="xl:col-span-4 space-y-6">
          
          {/* Card 0: Live Pod Status Panel (Real-Time Telemetry Monitor) */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4 relative overflow-hidden">
            {/* Top Bar with Live Indicator & Action Controls */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Radio className={`w-4 h-4 ${isTelemetryStreaming ? 'text-emerald-400' : 'text-slate-500'}`} />
                <div>
                  <h3 className="font-bold text-white text-sm tracking-tight flex items-center gap-1.5 font-mono">
                    Live Pod Status
                    <span className="text-[10px] text-cyan-400 px-1.5 py-0.2 rounded bg-cyan-950/60 border border-cyan-500/30">
                      Pod #04
                    </span>
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-1.5 font-mono text-[11px]">
                <button
                  onClick={() => setIsTelemetryStreaming(!isTelemetryStreaming)}
                  className={`px-2 py-1 rounded-lg border transition flex items-center gap-1 ${
                    isTelemetryStreaming
                      ? 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'
                      : 'bg-amber-950/80 border-amber-500/30 text-amber-400'
                  }`}
                  title={isTelemetryStreaming ? 'Pause live telemetry stream' : 'Resume live stream'}
                >
                  {isTelemetryStreaming ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{isTelemetryStreaming ? 'Live' : 'Paused'}</span>
                </button>

                <button
                  onClick={handleSimulateLoadSpike}
                  disabled={isSpikeSimulated}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-750 text-amber-300 font-bold border border-amber-500/30 transition flex items-center gap-1 disabled:opacity-50"
                  title="Simulate transient 85% CPU load spike & buffer congestion"
                >
                  <Zap className="w-3 h-3 text-amber-400" />
                  <span className="hidden sm:inline">Simulate Spike</span>
                </button>
              </div>
            </div>

            {/* Simulated Telemetry Cards Grid */}
            <div className="grid grid-cols-2 gap-2.5 font-mono text-xs">
              
              {/* CPU Utilization Metric Card */}
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-slate-400 text-[11px]">
                  <span className="flex items-center gap-1">
                    <Cpu className="w-3 h-3 text-blue-400" />
                    <span>CPU Load</span>
                  </span>
                  <span className={`font-bold text-[10px] ${telemetry.cpu > 75 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {telemetry.cpu > 75 ? 'ELEVATED' : 'NOMINAL'}
                  </span>
                </div>
                <div className="text-xl font-black text-white tracking-tight flex items-baseline justify-between">
                  <span>{telemetry.cpu}%</span>
                  <span className="text-[10px] text-slate-500 font-normal">vIOS Dual-Core</span>
                </div>
                {/* Visual CPU Fill Bar */}
                <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      telemetry.cpu > 75 ? 'bg-rose-500' : 'bg-gradient-to-r from-blue-500 to-cyan-400'
                    }`}
                    style={{ width: `${Math.min(telemetry.cpu, 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[9px] text-slate-500 pt-0.5">
                  <span>Core 0: {telemetry.cpuCore0}%</span>
                  <span>Core 1: {telemetry.cpuCore1}%</span>
                </div>
              </div>

              {/* Memory (RAM) Metric Card */}
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-slate-400 text-[11px]">
                  <span className="flex items-center gap-1">
                    <HardDrive className="w-3 h-3 text-purple-400" />
                    <span>RAM Usage</span>
                  </span>
                  <span className="font-bold text-slate-400 text-[10px]">
                    {Math.round((telemetry.memoryUsedGB / telemetry.memoryTotalGB) * 100)}%
                  </span>
                </div>
                <div className="text-xl font-black text-white tracking-tight flex items-baseline justify-between">
                  <span>{telemetry.memoryUsedGB} <span className="text-xs font-normal text-slate-400">GB</span></span>
                  <span className="text-[10px] text-slate-500 font-normal">/ {telemetry.memoryTotalGB.toFixed(1)} GB</span>
                </div>
                {/* Visual Memory Fill Bar */}
                <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-400 transition-all duration-500"
                    style={{ width: `${(telemetry.memoryUsedGB / telemetry.memoryTotalGB) * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-[9px] text-slate-500 pt-0.5">
                  <span>Buffers: 412 MB</span>
                  <span>14 Daemons</span>
                </div>
              </div>

            </div>

            {/* Network Latency & Live Sparkline */}
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 font-mono text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="font-bold text-white text-[11px]">RTT Latency & Jitter</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className={`font-bold ${telemetry.latencyMs > 8 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {telemetry.latencyMs} ms
                  </span>
                  <span className="text-slate-500">Jitter: {telemetry.jitterMs}ms</span>
                </div>
              </div>

              {/* Rolling SVG Sparkline */}
              <div className="h-8 w-full pt-1 flex items-end">
                <svg className="w-full h-7 overflow-visible" viewBox="0 0 140 28" preserveAspectRatio="none">
                  <line x1="0" y1="26" x2="140" y2="26" stroke="#1e293b" strokeWidth="1" strokeDasharray="2,2" />
                  <polyline
                    fill="none"
                    stroke={telemetry.latencyMs > 8 ? '#f43f5e' : '#06b6d4'}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={telemetry.historyLatency
                      .map((val, i) => {
                        const x = (i / (telemetry.historyLatency.length - 1)) * 140;
                        const y = Math.max(2, Math.min(26, 26 - ((val - 1.0) / 16.0) * 24));
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                </svg>
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 border-t border-slate-900 pt-1.5">
                <span>Packet Loss: <strong className="text-white">{telemetry.packetLossPct}%</strong></span>
                <span>Throughput: <strong className="text-cyan-400">Tx {telemetry.throughputTxKbps} / Rx {telemetry.throughputRxKbps} Kbps</strong></span>
              </div>
            </div>

            {/* Quick Action Button: Dispatch Snapshot to AI Chat */}
            <button
              onClick={handleSendTelemetryToAI}
              className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700/80 text-cyan-300 hover:text-white font-mono text-xs font-semibold transition flex items-center justify-center gap-2 shadow-sm"
              title="Send this real-time CPU, RAM, and Latency snapshot directly into AI Chat for Socratic inspection"
            >
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              <span>Send Pod Telemetry to AI Mentor →</span>
            </button>
          </div>

          {/* Card 1: Active Lab Context */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Network className="w-5 h-5 text-blue-400" />
                <span className="font-bold text-white text-sm">Active Lab Context</span>
              </div>
              <span className="px-2.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/30 text-emerald-400 font-mono text-xs font-semibold">
                Synchronized
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 uppercase">Allocated Pod</span>
                <span className="text-blue-400 font-bold">Pod #04 (CCNA Lab Track)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 uppercase">Lab Topology</span>
                <span className="text-white font-medium">VLAN 10/20 Inter-VLAN Routing</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 uppercase">Active Node</span>
                <span className="text-emerald-400 font-semibold">SW-Trunk (vIOS-L2)</span>
              </div>
            </div>

            {/* Link Telemetry Matrix */}
            <div className="rounded-xl overflow-hidden bg-slate-950/70 border border-slate-800 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="font-bold text-white">Link Telemetry Matrix</span>
                <span className="text-slate-400">RTT: 1.2ms</span>
              </div>

              <div className="space-y-2 font-mono text-xs">
                <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
                    <span className="text-slate-200 font-semibold truncate">R1-Core [Gi0/0.10] &lt;-&gt; SW-Trunk</span>
                  </div>
                  <span className="text-emerald-400 font-semibold">UP / UP</span>
                </div>

                <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
                    <span className="text-slate-200 font-semibold truncate">R1-Core [Gi0/0.20] &lt;-&gt; SW-Trunk</span>
                  </div>
                  <span className="text-rose-400 font-semibold">ERR-DISABLED</span>
                </div>

                <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
                    <span className="text-slate-200 font-semibold truncate">SW-Trunk [Gi0/2] &lt;-&gt; Edge-SW1</span>
                  </div>
                  <span className="text-emerald-400 font-semibold">TRUNKING</span>
                </div>
              </div>
            </div>

            {/* Topology Blueprint Image Card */}
            <div className="rounded-xl overflow-hidden relative group border border-slate-800 shadow-lg">
              <img
                className="w-full h-44 object-cover rounded-xl group-hover:scale-105 transition duration-300"
                src="/src/assets/images/network_topology_datacenter_1793441725094.jpg"
                alt="Interactive network topology diagram"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent flex items-end p-3">
                <button
                  onClick={() => setIsTopologyModalOpen(true)}
                  className="w-full py-2 rounded-lg bg-slate-900/90 backdrop-blur border border-slate-700 text-blue-400 font-mono text-xs font-semibold hover:bg-slate-800 transition flex items-center justify-center gap-1.5 shadow"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Expand Full Interactive Topology</span>
                </button>
              </div>
            </div>

          </div>

          {/* Card 2: Recent Diagnostic Threads */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-slate-400" />
                <span className="font-bold text-white text-sm">Saved & Recent Threads</span>
              </div>
              <button
                onClick={handleResetThread}
                className="font-mono text-xs text-blue-400 hover:underline"
              >
                New Thread
              </button>
            </div>

            <div className="space-y-2.5 font-mono text-xs">
              {savedThreads.map((th) => (
                <div
                  key={th.id}
                  onClick={() => {
                    setActiveThreadId(th.id);
                    setModelPreference(th.modelPreference || 'auto');
                    setMessages(
                      th.messages.map((m, idx) => ({
                        id: m.id || `th-${idx}`,
                        sender: m.role === 'user' ? 'student' : 'tutor',
                        timestamp: m.timestamp,
                        authorName:
                          m.role === 'user'
                            ? user?.name || 'Alex Mercer (Learner)'
                            : 'NetOps AI Tutor',
                        modelUsed: m.modelUsed,
                        text: m.text,
                      }))
                    );
                  }}
                  className={`p-3 rounded-xl border transition cursor-pointer space-y-1 ${
                    activeThreadId === th.id
                      ? 'bg-slate-800 border-blue-500/50'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white truncate">{th.title}</span>
                    <span className="text-slate-500 shrink-0">
                      {new Date(th.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-cyan-400">
                    <span>{th.lastModelUsed || 'gemini-4-hydrogen'}</span>
                    <span>•</span>
                    <span>{th.messages.length} turns</span>
                  </div>
                </div>
              ))}

              <div
                onClick={() => {
                  setActiveThreadId('091');
                  handleSendMessage("Can you review my BGP Route Reflector Loop thread findings regarding ORIGINATOR_ID?");
                }}
                className={`p-3 rounded-xl border transition cursor-pointer space-y-1 ${
                  activeThreadId === '091' ? 'bg-slate-800 border-blue-500/50' : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">BGP Route Reflector Loop</span>
                  <span className="text-slate-500">Sample</span>
                </div>
                <p className="text-slate-400 font-sans text-xs line-clamp-1">
                  Resolved: Missing ORIGINATOR_ID attribute on iBGP peer group
                </p>
              </div>
            </div>
          </div>

          {/* Card 3: Assigned Instructor Office Hours */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 shadow-xl space-y-3">
            <div className="flex items-center gap-2 text-blue-400">
              <GraduationCap className="w-5 h-5 text-blue-400" />
              <span className="font-bold text-white text-sm">Assigned Instructor Office Hours</span>
            </div>
            <p className="text-xs text-slate-400 font-sans leading-relaxed">
              Marcus Vance (Principal CCIE #49121) is live in the Academy lab channel right now.
            </p>
            <div className="flex items-center gap-3 pt-1">
              <div className="w-10 h-10 rounded-full bg-emerald-950 border border-emerald-500/40 flex items-center justify-center text-emerald-300 font-mono font-bold text-xs shrink-0">
                MV
              </div>
              <div className="flex-1 min-w-0 font-mono text-xs">
                <div className="font-semibold text-white truncate">Marcus Vance</div>
                <div className="text-emerald-400 truncate">
                  Available for 1:1 Pod Screen Share
                </div>
              </div>
            </div>

            <button
              onClick={() => setIsEscalateModalOpen(true)}
              className="w-full mt-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-400 hover:text-white font-mono text-xs font-semibold transition border border-slate-700/60"
            >
              Request 1:1 Lab Escalation →
            </button>
          </div>

        </aside>

      </div>

      {/* Interactive Topology Modal */}
      {isTopologyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-6 space-y-4 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Network className="w-5 h-5 text-blue-400" />
                <h3 className="text-lg font-bold text-white font-mono">
                  Pod #04 • Full Interactive Network Blueprint
                </h3>
              </div>
              <button
                onClick={() => setIsTopologyModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 p-2">
              <img
                className="w-full h-96 object-contain rounded-lg"
                src="/src/assets/images/network_topology_datacenter_1793441725094.jpg"
                alt="Full Network Topology Diagram"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-slate-500 uppercase">Core Node</div>
                <div className="text-white font-bold">R1-Core (Cisco CSR1000v)</div>
                <div className="text-emerald-400 text-[10px]">Gi0/0.10, Gi0/0.20 Subinterfaces</div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-slate-500 uppercase">Trunk Distribution</div>
                <div className="text-blue-400 font-bold">SW-Trunk (vIOS-L2)</div>
                <div className="text-amber-400 text-[10px]">VLAN 20 Missing STP Forwarding</div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-slate-500 uppercase">Access Layer</div>
                <div className="text-white font-bold">Edge-SW1 (Catalyst 2960)</div>
                <div className="text-emerald-400 text-[10px]">FastEthernet0/1-24 Access Ports</div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setIsTopologyModalOpen(false);
                  setSelectedLabId('lab-vlan-trunking-01');
                  navigateTo('labs');
                }}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-mono text-xs font-semibold shadow transition"
              >
                Launch Active Lab Terminal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Escalate to Instructor Modal */}
      {isEscalateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Headphones className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-bold text-white font-mono">
                  Escalate to Instructor (Marcus Vance)
                </h3>
              </div>
              <button
                onClick={() => setIsEscalateModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {escalated ? (
              <div className="text-center py-6 space-y-3 font-mono">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <h4 className="text-white font-bold text-base">Screen Share Request Dispatched</h4>
                <p className="text-slate-400 text-xs font-sans">
                  Marcus Vance has been notified. When he joins Pod #04, a terminal split-screen invitation will appear on your dashboard.
                </p>
                <button
                  onClick={() => {
                    setIsEscalateModalOpen(false);
                    setEscalated(false);
                  }}
                  className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition"
                >
                  Return to AI Tutor
                </button>
              </div>
            ) : (
              <div className="space-y-4 font-sans text-xs">
                <p className="text-slate-300">
                  Marcus will receive a snapshot of your current Pod #04 terminal output, Spanning Tree states, and this Socratic AI conversation thread.
                </p>

                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-xs space-y-1">
                  <div className="text-slate-500">Target Session: <span className="text-white">Pod #04 • SW-Trunk</span></div>
                  <div className="text-slate-500">Student: <span className="text-white">{user?.name || 'Alex Mercer'}</span></div>
                  <div className="text-slate-500">Objective: <span className="text-amber-400">VLAN 20 Trunk Forwarding</span></div>
                </div>

                {escalateError && (
                  <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 font-mono text-[11px]">
                    {escalateError}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    onClick={() => setIsEscalateModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-xs transition"
                  >
                    {language === 'fr' ? 'Annuler' : 'Cancel'}
                  </button>
                  <button
                    disabled={isEscalating}
                    onClick={() =>
                      handleSubmitEscalation(
                        'Pod #04 · VLAN 20 Trunk Forwarding',
                        messages[messages.length - 1]?.text ||
                          'Learner requested 1:1 instructor intervention on Pod #04.',
                        messages
                          .filter((m) => m.sender === 'tutor')
                          .slice(-1)[0]?.text
                      )
                    }
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-semibold transition shadow disabled:opacity-50"
                  >
                    {isEscalating
                      ? language === 'fr'
                        ? 'Envoi...'
                        : 'Sending...'
                      : language === 'fr'
                      ? 'Envoyer la Demande'
                      : 'Send 1:1 Request'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
