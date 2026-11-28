import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  assignStepScheduleDates,
  recalculateDailyStudyGoal,
  toCalendarDateIso,
  type StudyMilestoneRecord,
  type StudyPacingStatus,
} from '../../shared/phase5';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export type FreeTierGeminiModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
export type ModelRoutingPreference = 'auto' | 'hydrogen' | 'flash_lite';
export type ReasoningDepth = 'deep' | 'standard' | 'fast';

export interface AiRouteDecision {
  modelUsed: FreeTierGeminiModel;
  routingMode: ModelRoutingPreference;
  reasoningDepth: ReasoningDepth;
}

export interface AiGeneratedReply extends AiRouteDecision {
  reply: string;
  offlineFallback: boolean;
}

export function getModelConfig() {
  return {
    tutorModel: 'gemini-4-hydrogen' as FreeTierGeminiModel,
    analysisModel: 'gemini-4-hydrogen' as FreeTierGeminiModel,
    chatbotFastModel: 'gemini-3.1-flash-lite' as FreeTierGeminiModel,
    chatbotDeepModel: 'gemini-4-hydrogen' as FreeTierGeminiModel,
  };
}

export function classifyTaskModel(params: {
  message: string;
  requestedPreference?: string;
  surface: 'tutor' | 'copilot' | 'cli';
  historyLength?: number;
}): AiRouteDecision {
  const pref = params.requestedPreference;
  if (pref === 'hydrogen') {
    return {
      modelUsed: 'gemini-4-hydrogen',
      routingMode: 'hydrogen',
      reasoningDepth: params.surface === 'cli' ? 'deep' : 'standard',
    };
  }
  if (pref === 'flash_lite') {
    return {
      modelUsed: 'gemini-3.1-flash-lite',
      routingMode: 'flash_lite',
      reasoningDepth: 'fast',
    };
  }

  // Auto task classification across free-tier models
  if (params.surface === 'cli') {
    return {
      modelUsed: 'gemini-4-hydrogen',
      routingMode: 'auto',
      reasoningDepth: 'deep',
    };
  }

  const lower = params.message.toLowerCase();
  const deepKeywords = [
    'troubleshoot',
    'diagnos',
    'analyze',
    'analyse',
    'scenario',
    'explain',
    'why',
    'ospf',
    'bgp',
    'vlan',
    'trunk',
    'spanning',
    'stp',
    'err-disabled',
    'errdisable',
    'mtu',
    'flap',
    'atx',
    'multimeter',
    'post',
    'dimm',
    'psu',
    'sfp',
    'router',
    'switch',
    'config',
    'show ',
    'ping ',
    '```',
  ];

  const hasDeepKeyword = deepKeywords.some((kw) => lower.includes(kw));
  if (params.surface === 'tutor') {
    return {
      modelUsed: hasDeepKeyword || params.message.length > 90 ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite',
      routingMode: 'auto',
      reasoningDepth: hasDeepKeyword ? 'deep' : 'fast',
    };
  }

  // Copilot surface: route navigation/short FAQs to Flash Lite, diagnostics to Hydrogen
  if (hasDeepKeyword || params.message.length > 150 || (params.historyLength ?? 0) >= 6) {
    return {
      modelUsed: 'gemini-4-hydrogen',
      routingMode: 'auto',
      reasoningDepth: 'standard',
    };
  }

  return {
    modelUsed: 'gemini-3.1-flash-lite',
    routingMode: 'auto',
    reasoningDepth: 'fast',
  };
}

export async function generateTutorReply(params: {
  message: string;
  history?: Array<{ sender: string; text: string }>;
  modelPreference?: string;
  topic?: string;
  podContext?: string;
  activeNode?: string;
  lessonContext?: string;
  activeTimestamp?: string;
}): Promise<AiGeneratedReply> {
  const decision = classifyTaskModel({
    message: params.message,
    requestedPreference: params.modelPreference,
    surface: 'tutor',
    historyLength: params.history?.length ?? 0,
  });

  const systemInstruction = `You are the NetOps Socratic AI Technical Tutor for Enterprise Networking (Cisco CCNA, Junos, Arista) and IT Systems / Hardware Maintenance (CompTIA A+).
Your pedagogical rules:
1. When asked about common maintenance scenarios (e.g. "Reset router configuration", "Analyze port flap", "Recover err-disabled port", "Diagnose MTU mismatch"):
   - Structure your response cleanly with:
     * Symptom & Risk Assessment
     * Socratic Investigation Checkpoints (Physical, Protocol, Configuration)
     * Exact Verification Commands (e.g., 'show interfaces transceiver', 'show log | include LINK', 'show vlan brief')
     * Remediation Procedure with configuration safeguards.
2. NEVER spoon-feed passive answers; ask the student targeted deductive questions.
3. If the user asks about PC hardware maintenance (multimeter rail checks, BIOS POST beep codes, thermal compound application, 3D hardware bench inspections), provide exact voltage tolerances (+12V, +5V, +3.3V) and pin references.
4. Keep explanations technically rigorous, clean, and encouraging.`;

  if (process.env.GEMINI_API_KEY) {
    try {
      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      for (const item of (params.history || []).slice(-10)) {
        contents.push({
          role: item.sender === 'student' || item.sender === 'user' ? 'user' : 'model',
          parts: [{ text: String(item.text).slice(0, 2000) }],
        });
      }
      contents.push({
        role: 'user',
        parts: [
          {
            text: `Topic: ${params.topic || 'Enterprise Networking & Hardware Maintenance'}\nActive Lab Pod: ${params.podContext || 'Pod #04 (CCNA Lab Track)'}\nActive Node: ${params.activeNode || 'SW-Trunk (vIOS-L2)'}\nLesson Context: ${params.lessonContext || 'Common Maintenance Scenarios'}\nTimestamp: ${params.activeTimestamp || 'N/A'}\nStudent Maintenance Scenario / Query: ${params.message}`,
          },
        ],
      });

      const thinkingConfig =
        decision.modelUsed === 'gemini-3.1-flash-lite'
          ? { thinkingLevel: ThinkingLevel.MINIMAL }
          : {
              thinkingLevel:
                decision.reasoningDepth === 'deep'
                  ? ThinkingLevel.HIGH
                  : ThinkingLevel.MEDIUM,
            };

      const response = await ai.models.generateContent({
        model: decision.modelUsed,
        contents,
        config: {
          systemInstruction,
          thinkingConfig,
        },
      });

      if (response.text) {
        return {
          reply: response.text,
          ...decision,
          offlineFallback: false,
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('Gemini tutor call failed, using high-fidelity fallback:', msg);
    }
  }

  return {
    reply: buildTutorFallback(params.message, params.podContext, params.activeNode),
    ...decision,
    offlineFallback: true,
  };
}

export interface DiagnosticFinding {
  layer: 'Physical' | 'Link/Switching' | 'Routing/IP' | 'OS/Hardware' | 'Configuration';
  evidence: string;
  explanation: string;
}

export interface DiagnosticAnalysisResult extends AiGeneratedReply {
  severity: 'critical' | 'high' | 'medium' | 'low';
  subsystem: string;
  rootCauseSummary: string;
  findings: DiagnosticFinding[];
  verificationCommands: string[];
  recommendedLabId: string;
  socraticQuestions: string[];
  hasImage: boolean;
}

export async function analyzeCliDump(params: {
  logDump: string;
  environmentType?: string;
  imageBase64?: string;
  imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  language?: 'en' | 'fr';
}): Promise<DiagnosticAnalysisResult> {
  const decision = classifyTaskModel({
    message: params.logDump || 'diagnostic screenshot',
    requestedPreference: 'hydrogen',
    surface: 'cli',
  });
  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);
  const langLabel = params.language === 'fr' ? 'French' : 'English';

  const systemInstruction = `You are a Principal Network & Hardware Diagnostic Engineer for IT students (Cisco CCNA & CompTIA A+).
Analyze the provided CLI output, syslog/event dump, and/or terminal or hardware screenshot.
Respond in ${langLabel}.
Requirements:
- Pinpoint the concrete failure mechanism (e.g., Native VLAN mismatch, OSPF EXSTART MTU mismatch, err-disabled port-security, +12V ATX sag, POST 0x55 DIMM fault, thermal throttling).
- Cite exact evidence visible in the text log or screenshot image.
- Provide safe, non-destructive verification commands students can execute immediately.
- Recommend the single most relevant interactive lab ID from: lab-vlan-01, lab-subnet-vlsm-02, lab-cabling-ping-03, lab-ospf-mtu-05, lab-hw-post-06, lab-hw-psu-07, lab-hw-storage-08, 3d-hw-psu-12v-sag, 3d-hw-dimm-post-55, 3d-hw-thermal-throttle, 3d-net-sfp-port-flap, 3d-net-rack-patch-recovery.
- Formulate 2 Socratic guiding questions so the learner deduces the final fix.`;

  if (process.env.GEMINI_API_KEY) {
    const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
      {
        text: `Environment: ${params.environmentType || 'Cisco IOS / Linux / Windows / Hardware Workbench'}\nDiagnostic Logs:\n${params.logDump || '(See attached screenshot image)'}`,
      },
    ];
    if (params.imageBase64 && params.imageMimeType) {
      parts.push({
        inlineData: {
          data: params.imageBase64,
          mimeType: params.imageMimeType,
        },
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            severity: {
              type: Type.STRING,
              enum: ['critical', 'high', 'medium', 'low'],
            },
            subsystem: { type: Type.STRING },
            rootCauseSummary: { type: Type.STRING },
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  layer: {
                    type: Type.STRING,
                    enum: ['Physical', 'Link/Switching', 'Routing/IP', 'OS/Hardware', 'Configuration'],
                  },
                  evidence: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['layer', 'evidence', 'explanation'],
              },
            },
            verificationCommands: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            recommendedLabId: { type: Type.STRING },
            socraticQuestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            markdownSummary: { type: Type.STRING },
          },
          required: [
            'severity',
            'subsystem',
            'rootCauseSummary',
            'findings',
            'verificationCommands',
            'recommendedLabId',
            'socraticQuestions',
            'markdownSummary',
          ],
        },
      },
    });

    if (!response.text) {
      throw new Error('Gemini returned an empty diagnostic response.');
    }

    const parsed = JSON.parse(response.text) as {
      severity?: 'critical' | 'high' | 'medium' | 'low';
      subsystem?: string;
      rootCauseSummary?: string;
      findings?: DiagnosticFinding[];
      verificationCommands?: string[];
      recommendedLabId?: string;
      socraticQuestions?: string[];
      markdownSummary?: string;
    };

    const replyText =
      parsed.markdownSummary ||
      `${parsed.rootCauseSummary || ''}\n\n${(parsed.socraticQuestions || [])
        .map((q, i) => `${i + 1}. ${q}`)
        .join('\n')}`;

    return {
      reply: replyText,
      severity: parsed.severity || 'medium',
      subsystem: parsed.subsystem || (params.environmentType || 'Network & Systems'),
      rootCauseSummary: parsed.rootCauseSummary || replyText,
      findings: Array.isArray(parsed.findings) ? parsed.findings : [],
      verificationCommands: Array.isArray(parsed.verificationCommands) ? parsed.verificationCommands : [],
      recommendedLabId: parsed.recommendedLabId || 'lab-vlan-01',
      socraticQuestions: Array.isArray(parsed.socraticQuestions) ? parsed.socraticQuestions : [],
      hasImage,
      ...decision,
      offlineFallback: false,
    };
  }

  // Deterministic structural guidance only when GEMINI_API_KEY is unconfigured in local dev/CI
  const isFr = params.language === 'fr';
  const combined = `${params.logDump} ${params.environmentType || ''}`.toLowerCase();
  const isOspf = combined.includes('ospf') || combined.includes('exstart') || combined.includes('mtu');
  const isVlan = combined.includes('vlan') || combined.includes('trunk') || combined.includes('cdp');
  const isPost = combined.includes('0x55') || combined.includes('dimm') || combined.includes('post') || combined.includes('atx');

  const recommendedLabId = isOspf
    ? 'lab-ospf-mtu-05'
    : isPost
    ? 'lab-hw-post-06'
    : isVlan
    ? 'lab-vlan-01'
    : 'lab-cabling-ping-03';

  const summary = isFr
    ? 'Mode hors-ligne (clé API Gemini non configurée côté serveur) — inspection structurelle locale.'
    : 'Gemini API key unavailable on server — showing offline protocol triage checklist.';

  return {
    reply: summary,
    severity: 'medium',
    subsystem: params.environmentType || 'Cisco IOS / Hardware',
    rootCauseSummary: summary,
    findings: [
      {
        layer: isPost ? 'OS/Hardware' : isOspf ? 'Routing/IP' : 'Link/Switching',
        evidence: (params.logDump || 'Image attachment').slice(0, 140),
        explanation: isFr
          ? 'Vérifiez la couche physique, les compteurs d’erreurs et la concordance des paramètres (VLAN natif, MTU ou tensions ATX).'
          : 'Inspect physical link/rail integrity, interface error counters, and parameter symmetry (Native VLAN, MTU, or ATX voltages).',
      },
    ],
    verificationCommands: isPost
      ? ['probe atx_harness +12V', 'inspect post_display']
      : ['show interfaces trunk', 'show ip ospf neighbor', 'show logging | include %'],
    recommendedLabId,
    socraticQuestions: isFr
      ? [
          'Quel compteur d’erreur ou code d’événement apparaît juste avant la coupure ?',
          'Les deux extrémités partagent-elles exactement le même VLAN natif et le même MTU ?',
        ]
      : [
          'Which error counter or POST code occurred immediately before the failure?',
          'Do both neighbor interfaces match on native VLAN ID and L3 MTU size?',
        ],
    hasImage,
    ...decision,
    offlineFallback: true,
  };
}

export async function generateChatbotReply(params: {
  message: string;
  history: Array<{ sender: string; text: string }>;
  verifiedRole: string;
  modelPreference?: string;
  currentView?: string;
  userName?: string;
}): Promise<AiGeneratedReply> {
  const decision = classifyTaskModel({
    message: params.message,
    requestedPreference: params.modelPreference,
    surface: 'copilot',
    historyLength: params.history.length,
  });

  const isVisitor = params.verifiedRole === 'guest';

  const systemInstruction = isVisitor
    ? `You are "NetOps Copilot", the public admissions and FAQ assistant for NetMentor.AI.
Scope for visitors:
- Explain training tracks: IT Systems Maintenance (CompTIA A+) and Enterprise Networking (Cisco CCNA 200-301).
- Explain the free-pass 3D Hardware Maintenance Lab (/3d-lab), browser CLI labs, Diagram Animator Studio (/studio), certificate verification, and how to apply/sign up.
- Do NOT claim access to private student grades, schedules, or internal portals for unauthenticated visitors.
- Answer concisely in the user's language (English or French).`
    : `You are "NetOps Copilot", the 24/7 intelligent live assistant for NetMentor.AI.
Authenticated user role: ${params.verifiedRole}.
Scope:
- IT Infrastructure Maintenance & Hardware Diagnostics (ATX rails, BIOS POST, ESD, thermal, storage, 3D hardware simulator).
- Enterprise Computer Networking (Cisco IOS, OSPF, BGP, VLANs, 802.1Q, STP, Wireshark).
- Diagram Animator Studio (/studio) for exporting animated WebM explainers.
- Guide the user across their permitted portal workflows concisely in English or French.`;

  if (process.env.GEMINI_API_KEY) {
    try {
      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      for (const item of params.history.slice(-10)) {
        contents.push({
          role: item.sender === 'user' || item.sender === 'student' ? 'user' : 'model',
          parts: [{ text: String(item.text).slice(0, 1500) }],
        });
      }
      contents.push({
        role: 'user',
        parts: [
          {
            text: `[Context: Role=${params.verifiedRole}, Page=${params.currentView || 'Home'}, User=${params.userName || 'Visitor'}]\nUser Question: ${params.message}`,
          },
        ],
      });

      const thinkingConfig =
        decision.modelUsed === 'gemini-3.1-flash-lite'
          ? { thinkingLevel: ThinkingLevel.MINIMAL }
          : { thinkingLevel: ThinkingLevel.MEDIUM };

      const response = await ai.models.generateContent({
        model: decision.modelUsed,
        contents,
        config: {
          systemInstruction,
          thinkingConfig,
        },
      });
      if (response.text) {
        return {
          reply: response.text,
          ...decision,
          offlineFallback: false,
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('Live chatbot Gemini call failed, using fallback:', msg);
    }
  }

  return {
    reply: buildChatbotFallback(params.message),
    ...decision,
    offlineFallback: true,
  };
}

function buildChatbotFallback(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('3d') || lower.includes('free pass') || lower.includes('maintenance sim')) {
    return 'You can open the interactive 3D Hardware Maintenance Simulator right away via the "View Hardware Labs" Free Pass on the landing page or at /3d-lab — inspect the ATX Bench, Catalyst Switch, and Network Rack with ESD, multimeter, and component swap tools.';
  }
  if (lower.includes('studio') || lower.includes('webm') || lower.includes('animate')) {
    return 'Open the Studio tab (/studio) after signing in to animate your network topologies or hardware schematics on HTML5 Canvas and export WebM explainer clips directly in your browser.';
  }
  if (lower.includes('lab') || lower.includes('terminal') || lower.includes('cli')) {
    return 'To access our interactive sandboxes, open Sandbox Labs or the 3D Hardware Lab from the navigation bar. You can practice Cisco IOS and PC hardware diagnostics directly in the browser.';
  }
  if (lower.includes('course') || lower.includes('track') || lower.includes('cert') || lower.includes('formation')) {
    return 'NetMentor.AI offers dual career tracks: IT Systems Maintenance (CompTIA A+) and Enterprise Networking (Cisco CCNA 200-301), complete with video lessons, 3D hardware benches, CLI labs, and verifiable certificates.';
  }
  if (lower.includes('hardware') || lower.includes('power') || lower.includes('multimeter') || lower.includes('atx')) {
    return 'For PC hardware troubleshooting, verify ATX rails with a digital multimeter: +12V (Yellow, 11.4V–12.6V), +5V (Red, 4.75V–5.25V), +3.3V (Orange, 3.14V–3.47V), and +5VSB (Purple). Strap on your ESD wrist ground before probing or reseating DIMMs.';
  }
  return 'Hello! I am NetOps Copilot. Ask me about CompTIA A+ hardware maintenance, 3D bench labs, Cisco CCNA networking labs, or the Diagram Animator Studio.';
}

function buildTutorFallback(message: string, podContext?: string, activeNode?: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('reset router') || lower.includes('router config')) {
    return `### Maintenance Scenario: Safe Router Configuration Reset & Recovery

**Operational Objective**: Wipe untracked configuration or recover access to a Cisco ISR/CSR router while preventing unrecoverable configuration loss.

#### 1. Safeguard & Backup Checkpoint
\`\`\`cisco
Router# copy running-config tftp://192.168.1.100/backup-r1.cfg
Router# show startup-config
\`\`\`

#### 2. Standard Factory Reset Procedure
\`\`\`cisco
Router# write erase
Router# reload
\`\`\`

**Socratic Question**: Why is it critical to set \`config-register 0x2102\` before the final reload after ROMmon recovery?`;
  }
  if (lower.includes('port flap') || lower.includes('flap') || lower.includes('sfp')) {
    return `### Maintenance Scenario: Port Flap Root-Cause Isolation

1. Inspect optical receiver power: \`show interfaces GigabitEthernet0/1 transceiver detail\`
2. Inspect carrier transition counters: \`show interfaces GigabitEthernet0/1 | include carrier transitions|line protocol\`
3. Check syslog: \`show logging | include LINK-3-UPDOWN|LINEPROTO-5-UPDOWN\`

**Socratic Question**: If \`show interfaces\` reveals high CRC errors alongside carrier transitions, does that point to Layer 1 cabling/transceiver contamination or a spanning-tree timer?`;
  }
  if (lower.includes('ospf') || lower.includes('exstart') || lower.includes('mtu')) {
    return `### Maintenance Scenario: OSPF Stuck in EXSTART (MTU Mismatch)
Verify MTU alignment on both neighbors:
\`\`\`cisco
R1# show ip ospf interface Gi0/0/1 | include MTU
\`\`\`
**Socratic Question**: Why do OSPF Hello packets succeed while Database Description (DBD) packets stall in EXSTART when MTUs differ?`;
  }
  if (lower.includes('dimm') || lower.includes('post') || lower.includes('beep') || lower.includes('thermal')) {
    return `### Maintenance Scenario: POST & Thermal Hardware Fault Isolation
1. Attach an ESD grounding wrist strap before touching DIMM latches or CPU cooler mounts.
2. Decode the POST 7-segment display (\`0x55\` = memory initialization failure; \`0x7F\` = RAM channel A pass).
3. Reseat/swap the suspect DDR4 DIMM in Slot B2 and check CPU temperature delta after repasting thermal interface material.

**Socratic Question**: If BIOS POST halts at \`0x55\` with one stick installed, how do you distinguish a bad DIMM module from a damaged motherboard channel trace?`;
  }
  if (lower.includes('motherboard') || lower.includes('power') || lower.includes('atx') || lower.includes('hardware') || lower.includes('psu')) {
    return `### Maintenance Scenario: 24-Pin ATX Power Rail Diagnostics
1. Probe **Pin 9 (+5VSB, Purple)** vs Ground (+4.75V to +5.25V).
2. Bridge **Pin 16 (PS_ON#, Green)** to any black Ground pin.
3. Verify +12V (11.4V–12.6V), +5V (4.75V–5.25V), and +3.3V (3.14V–3.47V).

**Socratic Question**: If +5VSB reads 5.05V in standby but the +12V rail sags to 9.8V under load, which subsystem must be replaced?`;
  }
  return `Let's break down this diagnostic scenario for ${activeNode || 'SW-Trunk'} in ${podContext || 'Pod #04'}: verify Layer 1 physical seating/link status, VLAN database membership, and Spanning Tree forwarding state. What does \`show interfaces trunk\` or \`show ip interface brief\` output right now?`;
}

export interface VoiceTurnParams {
  audioBase64: string;
  audioMimeType: 'audio/webm' | 'audio/mp4' | 'audio/wav' | 'audio/mpeg';
  language?: 'en' | 'fr';
  voiceReply?: boolean;
  context?: {
    surface?: 'tutor' | 'hardware_3d';
    assembly?: string;
    scenarioTitle?: string;
    selectedPart?: string;
    esdGrounded?: boolean;
    faultedParts?: string[];
    podContext?: string;
  };
}

export interface VoiceTurnResult {
  transcript: string;
  reply: string;
  audioBase64?: string;
  audioMimeType?: 'audio/wav';
  modelUsed: string;
  sttModelUsed: string;
  ttsModelUsed?: string;
}

export async function runVoiceSocraticTurn(params: VoiceTurnParams): Promise<VoiceTurnResult> {
  if (!process.env.GEMINI_API_KEY) {
    const err = new Error('Voice Socratic coaching requires GEMINI_API_KEY on the server.');
    (err as Error & { code?: string }).code = 'VOICE_AI_UNAVAILABLE';
    throw err;
  }

  const lang = params.language === 'fr' ? 'fr' : 'en';
  const sttModel = 'gemini-3.5-transcribe';
  const reasonModel = 'gemini-4-hydrogen';
  const ttsModel = 'gemini-3.8-flash-lite-tts';

  // Step 1: Speech-to-Text via Gemini 3.5 Transcribe
  const sttResp = await ai.models.generateContent({
    model: sttModel,
    contents: [
      {
        inlineData: {
          mimeType: params.audioMimeType,
          data: params.audioBase64,
        },
      },
      lang === 'fr'
        ? 'Transcris fidèlement la question ou commande technique prononcée par l’apprenant (Cisco IOS, VLAN, OSPF, ATX, PSU, DDR5, ESD). Renvoie uniquement le texte transcrit.'
        : 'Transcribe the learner technical question or lab observation verbatim (Cisco IOS, VLAN, OSPF, ATX, PSU, DDR5, ESD). Return only the transcript text.',
    ],
  });

  const transcript = (sttResp.text || '').trim();
  if (!transcript) {
    const err = new Error('No clear speech detected in the audio clip. Please hold push-to-talk slightly longer.');
    (err as Error & { code?: string }).code = 'VOICE_EMPTY_TRANSCRIPT';
    throw err;
  }

  // Step 2: Socratic coaching response via Gemini 4 Hydrogen
  const ctx = params.context || {};
  const contextLines = [
    `Surface: ${ctx.surface === 'hardware_3d' ? '3D Hardware Lab Workbench' : 'NetOps AI Tutor'}`,
    ctx.assembly ? `Assembly: ${ctx.assembly}` : null,
    ctx.scenarioTitle ? `Active Scenario: ${ctx.scenarioTitle}` : null,
    ctx.selectedPart ? `Selected Component: ${ctx.selectedPart}` : null,
    typeof ctx.esdGrounded === 'boolean' ? `ESD Wrist Strap Grounded: ${ctx.esdGrounded ? 'YES' : 'NO'}` : null,
    Array.isArray(ctx.faultedParts) && ctx.faultedParts.length > 0
      ? `Active Faults: ${ctx.faultedParts.join(', ')}`
      : null,
    ctx.podContext ? `Lab Pod Context: ${ctx.podContext}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const sysInstruction =
    lang === 'fr'
      ? `Tu es un coach socratique vocal en ingénierie IT et réseau (NetMentor.AI). Réponds en français clair en 2 à 3 phrases courtes et naturelles (sans astérisques Markdown ni blocs de code longs). Donne un indice diagnostique précis basé sur le contexte actif et termine par une question socratique.`
      : `You are a hands-free Socratic IT & Network Engineering Coach (NetMentor.AI). Reply in clear spoken English in 2 to 3 concise sentences (avoid raw Markdown asterisks or code fences). Give one concrete diagnostic clue grounded in the active lab state and end with one Socratic question.`;

  const reasonResp = await ai.models.generateContent({
    model: reasonModel,
    contents: `Context:\n${contextLines || 'General CCNA / CompTIA A+ Lab'}\n\nLearner voice message:\n${transcript}`,
    config: {
      systemInstruction: sysInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const reply = (reasonResp.text || '').trim();
  if (!reply) {
    const err = new Error('Socratic voice coach did not return a response.');
    (err as Error & { code?: string }).code = 'VOICE_AI_ERROR';
    throw err;
  }

  // Step 3: Unary WAV TTS via Gemini 3.8 Flash Lite TTS (returns complete WAV file)
  let audioBase64: string | undefined;
  let usedTts: string | undefined;
  if (params.voiceReply !== false) {
    try {
      const ttsResp = await ai.models.generateContent({
        model: ttsModel,
        contents: reply,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });
      const inlineAudio = ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (typeof inlineAudio === 'string' && inlineAudio.length > 0) {
        audioBase64 = inlineAudio;
        usedTts = ttsModel;
      }
    } catch {
      // Non-fatal: still return text transcript + Socratic reply even if TTS is unavailable
    }
  }

  return {
    transcript,
    reply,
    audioBase64,
    audioMimeType: audioBase64 ? 'audio/wav' : undefined,
    modelUsed: reasonModel,
    sttModelUsed: sttModel,
    ttsModelUsed: usedTts,
  };
}

export interface AdaptiveStudyPlanMilestoneInput {
  id?: string;
  title: string;
  targetCert: string;
  targetDate: string;
  daysRemaining?: number;
  source?: 'learner' | 'cohort';
  targetReadiness?: number;
}

export interface AdaptiveStudyPlanInput {
  userId: string;
  track: 'networking' | 'maintenance' | 'dual';
  targetCert?: string;
  weakestDomains?: string[];
  completedLabs?: string[];
  upcomingMilestones?: AdaptiveStudyPlanMilestoneInput[];
  dueFlashcardsCount?: number;
  recentScores?: number[];
  language?: 'en' | 'fr';
}

export interface GeneratedStudyPlanOutput {
  targetCert: string;
  track: 'networking' | 'maintenance' | 'dual';
  weakestDomains: string[];
  summaryEn: string;
  summaryFr: string;
  steps: Array<{
    id: string;
    dayNumber: number;
    domain: string;
    titleEn: string;
    titleFr: string;
    actionType: 'cli_lab' | 'hardware_3d' | 'quiz' | 'flashcards' | 'reading';
    targetId: string;
    estimatedMinutes: number;
    completed: boolean;
    scheduledDate?: string;
    rationaleEn: string;
    rationaleFr: string;
  }>;
  primaryMilestoneId?: string;
  primaryMilestoneDate?: string;
  dailyGoalMinutes?: number;
  completedMinutesToday?: number;
  lastCalculatedDate?: string;
  pacingStatus?: StudyPacingStatus;
  modelUsed: FreeTierGeminiModel;
  offlineFallback: boolean;
}

export async function generateAdaptiveStudyPlan(
  params: AdaptiveStudyPlanInput
): Promise<GeneratedStudyPlanOutput> {
  const track = params.track || 'dual';
  const sortedMilestones = Array.isArray(params.upcomingMilestones)
    ? [...params.upcomingMilestones]
        .filter((m) => m && m.targetDate)
        .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
    : [];
  const nearestMilestone = sortedMilestones[0];

  const targetCert =
    params.targetCert ||
    nearestMilestone?.targetCert ||
    (track === 'networking'
      ? 'Cisco CCNA 200-301'
      : track === 'maintenance'
      ? 'CompTIA A+ 220-1101/1102'
      : 'Cisco CCNA + CompTIA A+ Dual Track');
  const weakest =
    Array.isArray(params.weakestDomains) && params.weakestDomains.length > 0
      ? params.weakestDomains.slice(0, 6)
      : track === 'maintenance'
      ? ['ATX Power Delivery', 'POST & Memory Diagnostics']
      : ['802.1Q VLAN Trunking', 'OSPFv2 & MTU Troubleshooting'];

  const todayIso = toCalendarDateIso();
  const milestoneSummary =
    sortedMilestones.length > 0
      ? sortedMilestones
          .slice(0, 4)
          .map(
            (m) =>
              `${m.title} (${m.targetCert}, target date ${m.targetDate}, source=${m.source || 'learner'})`
          )
          .join('; ')
      : 'No fixed exam deadline set (use 7-day rolling horizon)';

  const horizonDays = nearestMilestone
    ? Math.max(
        1,
        Math.min(
          14,
          typeof nearestMilestone.daysRemaining === 'number'
            ? nearestMilestone.daysRemaining
            : 7
        )
      )
    : 7;

  const syntheticMilestones: StudyMilestoneRecord[] = sortedMilestones.map((m, i) => ({
    id: m.id || `ms_${i + 1}`,
    userId: params.userId,
    titleEn: m.title,
    titleFr: m.title,
    targetCert: m.targetCert || targetCert,
    track,
    targetDate: m.targetDate.slice(0, 10),
    targetReadiness: typeof m.targetReadiness === 'number' ? m.targetReadiness : 80,
    status: 'active',
    source: m.source === 'cohort' ? 'cohort' : 'learner',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));

  const finalizeWithPacing = (
    rawSteps: GeneratedStudyPlanOutput['steps'],
    summaryEn: string,
    summaryFr: string,
    offlineFallback: boolean
  ): GeneratedStudyPlanOutput => {
    const scheduledSteps = assignStepScheduleDates(
      rawSteps,
      nearestMilestone?.targetDate || null,
      todayIso
    );
    const snapshot = recalculateDailyStudyGoal({
      userId: params.userId,
      milestones: syntheticMilestones,
      recentScores: params.recentScores,
      completedLabsCount: (params.completedLabs || []).length,
      plan: {
        id: 'draft',
        userId: params.userId,
        targetCert,
        track,
        weakestDomains: weakest,
        summaryEn,
        summaryFr,
        steps: scheduledSteps,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    const extraFlashcardMin = Math.ceil((params.dueFlashcardsCount || 0) * 1.5);
    const dailyGoalMinutes = Math.min(
      120,
      Math.max(
        snapshot.dailyMinutesTarget,
        extraFlashcardMin > 0
          ? Math.min(120, snapshot.dailyMinutesTarget + Math.ceil(extraFlashcardMin / horizonDays))
          : snapshot.dailyMinutesTarget
      )
    );

    return {
      targetCert,
      track,
      weakestDomains: weakest,
      summaryEn,
      summaryFr,
      steps: scheduledSteps,
      ...(nearestMilestone?.id ? { primaryMilestoneId: nearestMilestone.id } : {}),
      ...(nearestMilestone?.targetDate ? { primaryMilestoneDate: nearestMilestone.targetDate } : {}),
      dailyGoalMinutes,
      completedMinutesToday: snapshot.completedMinutesToday,
      lastCalculatedDate: todayIso,
      pacingStatus: snapshot.pacingStatus,
      modelUsed: 'gemini-4-hydrogen',
      offlineFallback,
    };
  };

  if (process.env.GEMINI_API_KEY) {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Create a 6-step milestone-paced adaptive remediation study plan for an IT & Networking student.
Today's Date: ${todayIso}
Planning Horizon Days: ${horizonDays}
Upcoming Milestones & Cohort Deadlines: ${milestoneSummary}
Track: ${track}
Target Certification: ${targetCert}
Weakest Domains: ${weakest.join(', ')}
Due SM-2 Flashcards Right Now: ${params.dueFlashcardsCount || 0}
Recent Quiz/Exam Scores: ${(params.recentScores || []).slice(0, 6).join(', ') || 'None yet'}
Already Completed Labs: ${(params.completedLabs || []).join(', ') || 'None yet'}
Preferred UI Language: ${params.language === 'fr' ? 'French' : 'English'}

Schedule dayNumber values within 1..${horizonDays}, prioritizing the weakest domains and urgent exam deadlines earliest.
Map actionType/targetId to real NetMentor modules when applicable:
- cli_lab targetId: lab-vlan-trunking-01, lab-subnet-vlsm-02, lab-cabling-ping-03, lab-switch-sec-04, lab-ospf-adj-05, lab-hw-post-06, lab-hw-psu-07, lab-hw-storage-08
- hardware_3d targetId: 3d-hw-psu-12v-sag, 3d-hw-dimm-post-55, 3d-hw-thermal-throttle, 3d-net-sfp-port-flap, 3d-net-rack-patch-recovery
- quiz targetId: networking, maintenance, dual
- flashcards targetId: deck-active
Provide BOTH English (summaryEn, titleEn, rationaleEn) and French (summaryFr, titleFr, rationaleFr) text.`,
      config: {
        systemInstruction:
          'You are a Principal IT & Network Engineering Curriculum Architect. Return concise, practical bilingual study steps aligned with Cisco CCNA 200-301 and CompTIA A+.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summaryEn: { type: Type.STRING },
            summaryFr: { type: Type.STRING },
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayNumber: { type: Type.NUMBER },
                  domain: { type: Type.STRING },
                  titleEn: { type: Type.STRING },
                  titleFr: { type: Type.STRING },
                  actionType: {
                    type: Type.STRING,
                    enum: ['cli_lab', 'hardware_3d', 'quiz', 'flashcards', 'reading'],
                  },
                  targetId: { type: Type.STRING },
                  estimatedMinutes: { type: Type.NUMBER },
                  rationaleEn: { type: Type.STRING },
                  rationaleFr: { type: Type.STRING },
                },
                required: [
                  'dayNumber',
                  'domain',
                  'titleEn',
                  'titleFr',
                  'actionType',
                  'targetId',
                  'estimatedMinutes',
                  'rationaleEn',
                  'rationaleFr',
                ],
              },
            },
          },
          required: ['summaryEn', 'summaryFr', 'steps'],
        },
      },
    });

    if (!response.text) {
      throw new Error('Gemini returned an empty adaptive study plan.');
    }

    const parsed = JSON.parse(response.text) as {
      summaryEn?: string;
      summaryFr?: string;
      steps?: Array<Record<string, unknown>>;
    };

    const steps = (Array.isArray(parsed.steps) ? parsed.steps : []).slice(0, 8).map((s, idx) => ({
      id: `step-${idx + 1}`,
      dayNumber: Math.max(1, Math.min(14, Math.round(Number(s.dayNumber || idx + 1)))),
      domain: String(s.domain || weakest[0] || 'Core Skills').slice(0, 120),
      titleEn: String(s.titleEn || `Step ${idx + 1}`).slice(0, 160),
      titleFr: String(s.titleFr || s.titleEn || `Étape ${idx + 1}`).slice(0, 160),
      actionType: (['cli_lab', 'hardware_3d', 'quiz', 'flashcards', 'reading'].includes(
        String(s.actionType)
      )
        ? String(s.actionType)
        : 'cli_lab') as 'cli_lab' | 'hardware_3d' | 'quiz' | 'flashcards' | 'reading',
      targetId: String(s.targetId || 'lab-vlan-trunking-01').slice(0, 120),
      estimatedMinutes: Math.max(10, Math.min(120, Math.round(Number(s.estimatedMinutes || 25)))),
      completed: false,
      rationaleEn: String(s.rationaleEn || 'Targeted domain reinforcement.').slice(0, 300),
      rationaleFr: String(s.rationaleFr || 'Renforcement ciblé du domaine.').slice(0, 300),
    }));

    return finalizeWithPacing(
      steps,
      String(parsed.summaryEn || 'Focused adaptive remediation roadmap.').slice(0, 750),
      String(parsed.summaryFr || 'Feuille de route adaptative ciblée.').slice(0, 750),
      false
    );
  }

  const defaultSteps: GeneratedStudyPlanOutput['steps'] =
    track === 'maintenance'
      ? [
          {
            id: 'step-1',
            dayNumber: 1,
            domain: weakest[0] || 'ATX Power Delivery',
            titleEn: 'Probe +12V / +5V ATX Rails in 3D Bench',
            titleFr: 'Mesurer les rails ATX +12V / +5V en atelier 3D',
            actionType: 'hardware_3d',
            targetId: '3d-hw-psu-12v-sag',
            estimatedMinutes: 25,
            completed: false,
            rationaleEn: 'Builds confidence detecting power-rail sag under ESD grounding rules.',
            rationaleFr: 'Renforce le diagnostic de chute de tension sous protection ESD.',
          },
          {
            id: 'step-2',
            dayNumber: 2,
            domain: weakest[1] || 'POST & Memory Diagnostics',
            titleEn: 'Resolve BIOS POST 0x55 DIMM Initialization Fault',
            titleFr: 'Résoudre l’erreur BIOS POST 0x55 sur barrette DIMM',
            actionType: 'cli_lab',
            targetId: 'lab-hw-post-06',
            estimatedMinutes: 30,
            completed: false,
            rationaleEn: 'Reinforces dual-channel RAM isolation and POST code decoding.',
            rationaleFr: 'Consolide l’isolation mémoire double canal et les codes POST.',
          },
          {
            id: 'step-3',
            dayNumber: 3,
            domain: 'Storage & Boot',
            titleEn: 'Review SM-2 Hardware Flashcards (12 Cards)',
            titleFr: 'Réviser les cartes mémoire SM-2 Matériel',
            actionType: 'flashcards',
            targetId: 'deck-active',
            estimatedMinutes: 15,
            completed: false,
            rationaleEn: 'Locks in ATX tolerances, pinouts, and beep codes.',
            rationaleFr: 'Ancre les tolérances ATX, brochages et bips BIOS.',
          },
          {
            id: 'step-4',
            dayNumber: 4,
            domain: 'CompTIA A+ Readiness',
            titleEn: 'Run Timed CompTIA A+ Domain Mock Quiz',
            titleFr: 'Passer le quiz chronométré CompTIA A+',
            actionType: 'quiz',
            targetId: 'maintenance',
            estimatedMinutes: 25,
            completed: false,
            rationaleEn: 'Validates readiness across hardware and OS recovery scenarios.',
            rationaleFr: 'Valide la préparation sur le matériel et la restauration OS.',
          },
        ]
      : [
          {
            id: 'step-1',
            dayNumber: 1,
            domain: weakest[0] || '802.1Q VLAN Trunking',
            titleEn: 'Remediate 802.1Q Native VLAN 99 Mismatch',
            titleFr: 'Corriger une discordance de VLAN natif 99 (802.1Q)',
            actionType: 'cli_lab',
            targetId: 'lab-vlan-trunking-01',
            estimatedMinutes: 30,
            completed: false,
            rationaleEn: 'Targets Layer 2 trunking verification and CDP mismatch alerts.',
            rationaleFr: 'Cible la vérification trunk L2 et les alertes CDP.',
          },
          {
            id: 'step-2',
            dayNumber: 2,
            domain: weakest[1] || 'OSPFv2 & MTU Troubleshooting',
            titleEn: 'Clear OSPFv2 EXSTART Stall & Area 0 Adjacency',
            titleFr: 'Débloquer l’adjacence OSPFv2 EXSTART en Area 0',
            actionType: 'cli_lab',
            targetId: 'lab-ospf-adj-05',
            estimatedMinutes: 35,
            completed: false,
            rationaleEn: 'Addresses interface MTU symmetry and Area 0 neighbor formation.',
            rationaleFr: 'Traite la symétrie MTU et la formation des voisins Area 0.',
          },
          {
            id: 'step-3',
            dayNumber: 3,
            domain: 'Layer 1 Optical Links',
            titleEn: 'Diagnose SFP Optical RX Flap on Catalyst Switch',
            titleFr: 'Diagnostiquer un battement optique SFP sur Catalyst',
            actionType: 'hardware_3d',
            targetId: '3d-net-sfp-port-flap',
            estimatedMinutes: 20,
            completed: false,
            rationaleEn: 'Connects physical transceiver inspection to IOS interface telemetry.',
            rationaleFr: 'Relie l’inspection physique SFP à la télémétrie IOS.',
          },
          {
            id: 'step-4',
            dayNumber: 4,
            domain: 'CCNA Verification',
            titleEn: 'Complete Spaced-Repetition Review & Timed Exam',
            titleFr: 'Réviser le jeu SM-2 et valider l’examen chronométré',
            actionType: 'quiz',
            targetId: track === 'dual' ? 'dual' : 'networking',
            estimatedMinutes: 30,
            completed: false,
            rationaleEn: 'Benchmarks retention under realistic certification timing.',
            rationaleFr: 'Évalue la rétention en conditions réelles d’examen.',
          },
        ];

  return finalizeWithPacing(
    defaultSteps,
    nearestMilestone
      ? `Paced roadmap toward ${nearestMilestone.title} (${nearestMilestone.targetDate}) targeting ${weakest.join(' & ')}.`
      : `Local structural roadmap targeting ${weakest.join(' & ')} toward ${targetCert}.`,
    nearestMilestone
      ? `Parcours rythmé vers ${nearestMilestone.title} (${nearestMilestone.targetDate}) ciblant ${weakest.join(' & ')}.`
      : `Feuille de route ciblant ${weakest.join(' & ')} pour ${targetCert}.`,
    true
  );
}

export interface FlashcardSeedItem {
  domain: string;
  track: 'networking' | 'maintenance' | 'dual';
  frontEn: string;
  frontFr: string;
  backEn: string;
  backFr: string;
  hintEn: string;
  hintFr: string;
}

export async function generateFlashcardBatch(params: {
  track: 'networking' | 'maintenance' | 'dual';
  focusDomains?: string[];
  count?: number;
}): Promise<{ cards: FlashcardSeedItem[]; modelUsed: FreeTierGeminiModel; offlineFallback: boolean }> {
  const count = Math.max(4, Math.min(10, Math.round(params.count || 6)));
  const domains =
    Array.isArray(params.focusDomains) && params.focusDomains.length > 0
      ? params.focusDomains.slice(0, 5)
      : params.track === 'maintenance'
      ? ['ATX Power Rails', 'POST Codes', 'NVMe & RAID']
      : ['802.1Q VLANs', 'OSPFv2 Adjacency', 'VLSM Subnetting'];

  if (process.env.GEMINI_API_KEY) {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate ${count} bilingual (English + French) technical spaced-repetition flashcards for ${params.track} track certification prep.
Focus domains: ${domains.join(', ')}.
Each card must test a concrete engineering threshold, CLI verification command, pinout, or fault diagnostic rule.`,
      config: {
        systemInstruction:
          'You author concise, high-signal technical flashcards for Cisco CCNA and CompTIA A+ learners.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  domain: { type: Type.STRING },
                  frontEn: { type: Type.STRING },
                  frontFr: { type: Type.STRING },
                  backEn: { type: Type.STRING },
                  backFr: { type: Type.STRING },
                  hintEn: { type: Type.STRING },
                  hintFr: { type: Type.STRING },
                },
                required: ['domain', 'frontEn', 'frontFr', 'backEn', 'backFr', 'hintEn', 'hintFr'],
              },
            },
          },
          required: ['cards'],
        },
      },
    });

    if (!response.text) {
      throw new Error('Gemini returned an empty flashcard batch.');
    }

    const parsed = JSON.parse(response.text) as { cards?: Array<Record<string, unknown>> };
    const cards: FlashcardSeedItem[] = (Array.isArray(parsed.cards) ? parsed.cards : [])
      .slice(0, count)
      .map((c) => ({
        domain: String(c.domain || domains[0] || 'Core Engineering').slice(0, 140),
        track: params.track,
        frontEn: String(c.frontEn || '').slice(0, 550),
        frontFr: String(c.frontFr || c.frontEn || '').slice(0, 550),
        backEn: String(c.backEn || '').slice(0, 1100),
        backFr: String(c.backFr || c.backEn || '').slice(0, 1100),
        hintEn: String(c.hintEn || '').slice(0, 280),
        hintFr: String(c.hintFr || c.hintEn || '').slice(0, 280),
      }))
      .filter((c) => c.frontEn && c.backEn);

    return { cards, modelUsed: 'gemini-4-hydrogen', offlineFallback: false };
  }

  const bank: FlashcardSeedItem[] = [
    {
      domain: 'ATX Power Rails',
      track: 'maintenance',
      frontEn: 'What is the ATX +/-5% acceptable DC voltage range for the +12V yellow rail?',
      frontFr: 'Quelle est la tolérance ATX (±5 %) pour le rail jaune +12V ?',
      backEn: '11.40V to 12.60V DC. Below 11.4V under load indicates PSU rail sag.',
      backFr: '11,40 V à 12,60 V DC. En dessous de 11,4 V en charge, le bloc PSU s’affaisse.',
      hintEn: 'Calculate 12V +/- 0.6V.',
      hintFr: 'Calculez 12V +/- 0,6V.',
    },
    {
      domain: 'POST Codes',
      track: 'maintenance',
      frontEn: 'What subsystem stalls when a 7-segment POST display halts on code 0x55?',
      frontFr: 'Quel sous-système bloque lorsqu’un afficheur POST s’arrête sur 0x55 ?',
      backEn: 'Memory initialization failure (unseated, dirty, or incompatible DDR4/DDR5 DIMM).',
      backFr: 'Échec d’initialisation mémoire (barrette DDR4/DDR5 mal enclenchée ou défectueuse).',
      hintEn: 'Check DIMM slot latches after grounding ESD wrist strap.',
      hintFr: 'Vérifiez les loquets DIMM après mise à la terre ESD.',
    },
    {
      domain: '802.1Q VLANs',
      track: 'networking',
      frontEn: 'Which Cisco IOS command verifies allowed VLANs and native VLAN ID on trunk links?',
      frontFr: 'Quelle commande Cisco IOS vérifie les VLAN autorisés et le VLAN natif sur un trunk ?',
      backEn: 'show interfaces trunk — lists operational mode, encapsulation, native VLAN, and forwarding state.',
      backFr: 'show interfaces trunk — affiche le mode, l’encapsulation, le VLAN natif et les VLAN transmis.',
      hintEn: 'Begins with show interfaces ...',
      hintFr: 'Commence par show interfaces ...',
    },
    {
      domain: 'OSPFv2 Adjacency',
      track: 'networking',
      frontEn: 'Why do two OSPFv2 routers stall in EXSTART/EXCHANGE after exchanging Hellos?',
      frontFr: 'Pourquoi deux routeurs OSPFv2 restent-ils bloqués en EXSTART/EXCHANGE ?',
      backEn: 'Layer 3 IP MTU mismatch between neighbor interfaces blocks DBD packet acceptance.',
      backFr: 'Une discordance de MTU IP couche 3 entre voisins bloque les paquets DBD.',
      hintEn: 'Compare ip mtu on both router interfaces.',
      hintFr: 'Comparez ip mtu sur les deux interfaces.',
    },
    {
      domain: 'VLSM Subnetting',
      track: 'networking',
      frontEn: 'How many usable host IPv4 addresses exist in a /27 subnet?',
      frontFr: 'Combien d’adresses IPv4 hôtes utilisables offre un sous-réseau /27 ?',
      backEn: '30 usable hosts (32 total addresses minus 1 network ID and 1 broadcast address).',
      backFr: '30 hôtes utilisables (32 adresses au total moins réseau et diffusion).',
      hintEn: '2^(32-27) - 2',
      hintFr: '2^(32-27) - 2',
    },
    {
      domain: 'ESD & Hardware Safety',
      track: 'maintenance',
      frontEn: 'What safety step is mandatory before probing or unseating motherboard components?',
      frontFr: 'Quelle mesure de sécurité est obligatoire avant de manipuler une carte mère ?',
      backEn: 'Power off PSU rocker switch, discharge residual capacitors, and attach ESD wrist strap to chassis ground.',
      backFr: 'Couper l’alimentation PSU, décharger les condensateurs et fixer le bracelet ESD au châssis.',
      hintEn: 'Protects MOSFET gates from electrostatic discharge.',
      hintFr: 'Protège les composants contre les décharges électrostatiques.',
    },
  ];

  const filtered =
    params.track === 'dual'
      ? bank
      : bank.filter((c) => c.track === params.track).concat(bank.slice(0, 2));

  return {
    cards: filtered.slice(0, count),
    modelUsed: 'gemini-4-hydrogen',
    offlineFallback: true,
  };
}

export interface InstructorAiAuthorResult {
  mode: 'yaml_lab' | 'quiz_questions';
  title?: string;
  yamlContent?: string;
  summaryEn: string;
  summaryFr: string;
  questions?: Array<{
    id: string;
    domain: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Hard';
    questionEn: string;
    questionFr: string;
    optionsEn: string[];
    optionsFr: string[];
    correctIndex: number;
    explanationEn: string;
    explanationFr: string;
  }>;
  modelUsed: FreeTierGeminiModel;
  offlineFallback: boolean;
}

export async function generateInstructorLabOrQuestions(params: {
  mode: 'yaml_lab' | 'quiz_questions';
  topic: string;
  track: 'networking' | 'maintenance' | 'dual';
  targetCert?: string;
  difficulty?: 'Beginner' | 'Intermediate' | 'Hard';
  count?: number;
  language?: 'en' | 'fr';
}): Promise<InstructorAiAuthorResult> {
  const targetCert =
    params.targetCert || (params.track === 'maintenance' ? 'CompTIA A+' : 'Cisco CCNA 200-301');

  if (process.env.GEMINI_API_KEY) {
    if (params.mode === 'yaml_lab') {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Author a NetMentor declarative YAML lab scenario.
Topic: ${params.topic}
Track: ${params.track}
Target Certification: ${targetCert}
Difficulty: ${params.difficulty || 'Intermediate'}

YAML MUST include top-level keys:
- lab_id: (uppercase alphanumeric + hyphens)
- title:
- target_certification:
- topology: (devices, interfaces, or hardware workbench components)
- injected_fault: (concrete symptom + root cause)
- rubrics: (list of verification checks with points totaling 100)`,
        config: {
          systemInstruction:
            'You are a Senior Cisco CCNA & CompTIA A+ Lab Curriculum Author. Produce clean, deterministic NetMentor YAML lab scenarios with bilingual summary notes.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              yamlContent: { type: Type.STRING },
              summaryEn: { type: Type.STRING },
              summaryFr: { type: Type.STRING },
            },
            required: ['title', 'yamlContent', 'summaryEn', 'summaryFr'],
          },
        },
      });

      if (!response.text) {
        throw new Error('Gemini returned an empty YAML lab draft.');
      }
      const parsed = JSON.parse(response.text) as {
        title?: string;
        yamlContent?: string;
        summaryEn?: string;
        summaryFr?: string;
      };
      return {
        mode: 'yaml_lab',
        title: String(parsed.title || params.topic).slice(0, 160),
        yamlContent: String(parsed.yamlContent || '').slice(0, 20000),
        summaryEn: String(parsed.summaryEn || 'Generated declarative lab topology.').slice(0, 400),
        summaryFr: String(parsed.summaryFr || 'Topologie YAML générée.').slice(0, 400),
        modelUsed: 'gemini-4-hydrogen',
        offlineFallback: false,
      };
    }

    const qCount = Math.max(2, Math.min(8, Math.round(params.count || 4)));
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Author ${qCount} bilingual (English + French) certification-grade multiple choice questions on:
Topic: ${params.topic}
Track: ${params.track}
Target Certification: ${targetCert}
Difficulty: ${params.difficulty || 'Intermediate'}
Each question must have 4 options in English, 4 matching options in French, exact correctIndex (0..3), and clear technical explanations.`,
      config: {
        systemInstruction:
          'You are a Senior Certification Exam Item Writer for Cisco CCNA 200-301 and CompTIA A+.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summaryEn: { type: Type.STRING },
            summaryFr: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  domain: { type: Type.STRING },
                  difficulty: {
                    type: Type.STRING,
                    enum: ['Beginner', 'Intermediate', 'Hard'],
                  },
                  questionEn: { type: Type.STRING },
                  questionFr: { type: Type.STRING },
                  optionsEn: { type: Type.ARRAY, items: { type: Type.STRING } },
                  optionsFr: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.NUMBER },
                  explanationEn: { type: Type.STRING },
                  explanationFr: { type: Type.STRING },
                },
                required: [
                  'domain',
                  'difficulty',
                  'questionEn',
                  'questionFr',
                  'optionsEn',
                  'optionsFr',
                  'correctIndex',
                  'explanationEn',
                  'explanationFr',
                ],
              },
            },
          },
          required: ['summaryEn', 'summaryFr', 'questions'],
        },
      },
    });

    if (!response.text) {
      throw new Error('Gemini returned empty quiz items.');
    }

    const parsed = JSON.parse(response.text) as {
      summaryEn?: string;
      summaryFr?: string;
      questions?: Array<Record<string, unknown>>;
    };
    const questions = (Array.isArray(parsed.questions) ? parsed.questions : [])
      .slice(0, qCount)
      .map((q, i) => {
        const optsEn = Array.isArray(q.optionsEn) ? q.optionsEn.slice(0, 4).map(String) : [];
        const optsFr = Array.isArray(q.optionsFr) ? q.optionsFr.slice(0, 4).map(String) : optsEn;
        const safeIdx = Math.max(0, Math.min(Math.max(0, optsEn.length - 1), Math.round(Number(q.correctIndex || 0))));
        return {
          id: `aiq-${Date.now().toString(36)}-${i + 1}`,
          domain: String(q.domain || params.topic).slice(0, 120),
          difficulty: (['Beginner', 'Intermediate', 'Hard'].includes(String(q.difficulty))
            ? String(q.difficulty)
            : params.difficulty || 'Intermediate') as 'Beginner' | 'Intermediate' | 'Hard',
          questionEn: String(q.questionEn || '').slice(0, 500),
          questionFr: String(q.questionFr || q.questionEn || '').slice(0, 500),
          optionsEn: optsEn,
          optionsFr: optsFr,
          correctIndex: safeIdx,
          explanationEn: String(q.explanationEn || '').slice(0, 500),
          explanationFr: String(q.explanationFr || q.explanationEn || '').slice(0, 500),
        };
      })
      .filter((q) => q.questionEn && q.optionsEn.length >= 2);

    return {
      mode: 'quiz_questions',
      summaryEn: String(parsed.summaryEn || `Generated ${questions.length} exam items.`),
      summaryFr: String(parsed.summaryFr || `${questions.length} questions générées.`),
      questions,
      modelUsed: 'gemini-4-hydrogen',
      offlineFallback: false,
    };
  }

  if (params.mode === 'yaml_lab') {
    const slug = params.topic
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const yamlContent = `lab_id: "LAB-${slug || 'CUSTOM-01'}"
title: "${params.topic.slice(0, 90)}"
target_certification: "${targetCert}"
track: "${params.track}"
topology:
  nodes:
    - id: "R1-CORE"
      platform: "vIOS-L3"
      interfaces:
        - name: "GigabitEthernet0/0"
          ip: "10.10.1.1/30"
    - id: "SW1-DIST"
      platform: "vIOS-L2"
      vlans: [10, 20, 99]
injected_fault:
  symptom: "Inter-device reachability degraded on ${params.topic.slice(0, 60)}"
  root_cause: "Parameter mismatch requiring CLI inspection and verification"
rubrics:
  - check: "Verify interface operational state & parameters"
    command_match: "show"
    points: 40
  - check: "Apply corrective configuration"
    command_match: "configure"
    points: 40
  - check: "Confirm end-to-end connectivity"
    command_match: "ping"
    points: 20
`;
    return {
      mode: 'yaml_lab',
      title: params.topic.slice(0, 120),
      yamlContent,
      summaryEn: 'Local NetMentor YAML lab scaffold generated (server GEMINI_API_KEY not set).',
      summaryFr: 'Modèle YAML NetMentor généré localement (clé GEMINI_API_KEY non configurée).',
      modelUsed: 'gemini-4-hydrogen',
      offlineFallback: true,
    };
  }

  return {
    mode: 'quiz_questions',
    summaryEn: 'Local bilingual exam item scaffold generated (GEMINI_API_KEY not configured).',
    summaryFr: 'Questions d’examen bilingues générées localement (GEMINI_API_KEY absente).',
    questions: [
      {
        id: `aiq-local-1`,
        domain: params.topic.slice(0, 80),
        difficulty: params.difficulty || 'Intermediate',
        questionEn: `Which verification step should a technician perform first when isolating "${params.topic}"?`,
        questionFr: `Quelle étape de vérification un technicien doit-il exécuter en premier pour isoler « ${params.topic} » ?`,
        optionsEn: [
          'Inspect physical state and non-destructive diagnostic telemetry first',
          'Erase startup configuration immediately',
          'Disable spanning-tree globally',
          'Bypass ESD grounding and swap parts live',
        ],
        optionsFr: [
          'Inspecter d’abord l’état physique et la télémétrie diagnostique non destructive',
          'Effacer immédiatement la startup-config',
          'Désactiver globalement Spanning-Tree',
          'Ignorer la mise à la terre ESD et remplacer à chaud',
        ],
        correctIndex: 0,
        explanationEn: 'Always gather non-destructive physical and telemetry state before altering configuration.',
        explanationFr: 'Collectez toujours l’état physique et la télémétrie avant de modifier la configuration.',
      },
    ],
    modelUsed: 'gemini-4-hydrogen',
    offlineFallback: true,
  };
}


