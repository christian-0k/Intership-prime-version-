import {
  LabAttemptPayload,
  LabEvaluationResult,
  OfflineLabDefinition,
} from './offlineLabs';

export interface ParsedYamlRouter {
  hostname: string;
  areas: string[];
  interfaces: Array<{
    name: string;
    ip?: string;
    peer?: string;
  }>;
}

export interface ParsedYamlRubricItem {
  id: string;
  description: string;
  points: number;
}

export interface ParsedAuthoredYamlLab {
  labId: string;
  title: string;
  targetCert: string;
  durationMinutes: number;
  routers: ParsedYamlRouter[];
  fault: {
    type: string;
    targetInterface: string;
    detail: string;
  };
  rubrics: ParsedYamlRubricItem[];
}

function unquote(val: string): string {
  const trimmed = val.trim().replace(/#.*$/, '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function parseAuthoredLabYaml(
  yamlContent: string,
  fallback?: { id?: string; title?: string; targetCert?: string }
): ParsedAuthoredYamlLab {
  const lines = String(yamlContent || '').split(/\r?\n/);

  let labId = fallback?.id || 'LAB-CUSTOM-01';
  let title = fallback?.title || 'Custom YAML Network Lab';
  let targetCert = fallback?.targetCert || 'Cisco CCNA 200-301';
  let durationMinutes = 30;

  const routers: ParsedYamlRouter[] = [];
  let faultType = 'MTU_MISMATCH';
  let targetInterface = 'Gi0/0';
  let faultDetail = '';
  const rubrics: ParsedYamlRubricItem[] = [];

  let section: 'root' | 'topology' | 'injected_fault' | 'rubrics' = 'root';
  let currentRouter: ParsedYamlRouter | null = null;
  let currentIf: { name: string; ip?: string; peer?: string } | null = null;
  let currentRubric: ParsedYamlRubricItem | null = null;

  const flushInterface = () => {
    if (currentIf && currentRouter) {
      currentRouter.interfaces.push(currentIf);
      currentIf = null;
    }
  };

  const flushRouter = () => {
    flushInterface();
    if (currentRouter) {
      routers.push(currentRouter);
      currentRouter = null;
    }
  };

  const flushRubric = () => {
    if (currentRubric) {
      rubrics.push(currentRubric);
      currentRubric = null;
    }
  };

  for (const rawLine of lines) {
    const cleanLine = rawLine.replace(/\t/g, '  ');
    const trimmed = cleanLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const indent = cleanLine.search(/\S|$/);

    if (indent === 0) {
      flushRouter();
      flushRubric();
      if (trimmed.startsWith('topology:')) {
        section = 'topology';
        continue;
      }
      if (trimmed.startsWith('injected_fault:')) {
        section = 'injected_fault';
        continue;
      }
      if (trimmed.startsWith('rubrics:')) {
        section = 'rubrics';
        continue;
      }
      section = 'root';
      const idx = trimmed.indexOf(':');
      if (idx > -1) {
        const key = trimmed.slice(0, idx).trim();
        const val = unquote(trimmed.slice(idx + 1));
        if (key === 'lab_id' && val) labId = val;
        if (key === 'title' && val) title = val;
        if (key === 'target_certification' && val) targetCert = val;
        if (key === 'duration_minutes' && val) {
          const parsed = Number(val);
          if (Number.isFinite(parsed) && parsed > 0) durationMinutes = parsed;
        }
      }
      continue;
    }

    if (section === 'topology') {
      if (trimmed.startsWith('- hostname:')) {
        flushRouter();
        currentRouter = {
          hostname: unquote(trimmed.slice('- hostname:'.length)) || 'R1',
          areas: ['0'],
          interfaces: [],
        };
      } else if (trimmed.startsWith('hostname:') && currentRouter) {
        currentRouter.hostname = unquote(trimmed.slice('hostname:'.length)) || currentRouter.hostname;
      } else if (trimmed.startsWith('- name:') && currentRouter) {
        flushInterface();
        currentIf = { name: unquote(trimmed.slice('- name:'.length)) || 'Gi0/0' };
      } else if (trimmed.startsWith('ip:') && currentIf) {
        currentIf.ip = unquote(trimmed.slice('ip:'.length));
      } else if (trimmed.startsWith('peer:') && currentIf) {
        currentIf.peer = unquote(trimmed.slice('peer:'.length));
      } else if (trimmed.startsWith('area:') && currentRouter) {
        currentRouter.areas = [unquote(trimmed.slice('area:'.length)) || '0'];
      }
    } else if (section === 'injected_fault') {
      const idx = trimmed.indexOf(':');
      if (idx > -1) {
        const key = trimmed.slice(0, idx).trim();
        const val = unquote(trimmed.slice(idx + 1));
        if (key === 'type' && val) faultType = val;
        else if (key === 'target_interface' && val) targetInterface = val;
        else if (val) faultDetail = faultDetail ? `${faultDetail}; ${key}=${val}` : `${key}=${val}`;
      }
    } else if (section === 'rubrics') {
      if (trimmed.startsWith('- id:')) {
        flushRubric();
        currentRubric = {
          id: unquote(trimmed.slice('- id:'.length)) || `r${rubrics.length + 1}`,
          description: 'Complete objective',
          points: 25,
        };
      } else if (trimmed.startsWith('description:') && currentRubric) {
        currentRubric.description = unquote(trimmed.slice('description:'.length)) || currentRubric.description;
      } else if (trimmed.startsWith('points:') && currentRubric) {
        const pts = Number(unquote(trimmed.slice('points:'.length)));
        if (Number.isFinite(pts) && pts > 0) currentRubric.points = pts;
      }
    }
  }

  flushRouter();
  flushRubric();

  const normalizedRubrics: ParsedYamlRubricItem[] =
    rubrics.length > 0
      ? rubrics
      : [
          {
            id: 'r1',
            description: `Diagnose ${faultType} on ${targetInterface}`,
            points: 30,
          },
          {
            id: 'r2',
            description: `Apply remediation fix in configuration terminal`,
            points: 40,
          },
          {
            id: 'r3',
            description: `Verify adjacency / reachability with show or ping`,
            points: 30,
          },
        ];

  return {
    labId,
    title,
    targetCert,
    durationMinutes,
    routers:
      routers.length > 0
        ? routers
        : [
            { hostname: 'R1-CORE', areas: ['0'], interfaces: [{ name: 'Gi0/0', ip: '10.0.0.1/30' }] },
            { hostname: 'R2-EDGE', areas: ['0'], interfaces: [{ name: 'Gi0/0', ip: '10.0.0.2/30' }] },
          ],
    fault: {
      type: faultType,
      targetInterface,
      detail: faultDetail || `Active ${faultType} injected on ${targetInterface}`,
    },
    rubrics: normalizedRubrics,
  };
}

function normalizeInterfaceAliases(targetIf: string): string[] {
  const afterColon = targetIf.includes(':') ? targetIf.split(':')[1] : targetIf;
  const base = afterColon.trim().toLowerCase();
  const aliases = new Set<string>([base]);
  if (base.startsWith('gi')) aliases.add(base.replace(/^gi/, 'g'));
  if (base.startsWith('g') && !base.startsWith('gi')) aliases.add(base.replace(/^g/, 'gi'));
  if (base.startsWith('gi')) aliases.add(base.replace(/^gi/, 'gigabitethernet'));
  return Array.from(aliases).filter(Boolean);
}

function inferRecommendedFixCommand(faultType: string): string {
  const upper = faultType.toUpperCase();
  if (upper.includes('MTU')) return 'ip mtu 1500';
  if (upper.includes('VLAN') || upper.includes('TRUNK')) return 'switchport trunk native vlan 99';
  if (upper.includes('SHUT') || upper.includes('DOWN')) return 'no shutdown';
  if (upper.includes('OSPF')) return 'network 10.0.0.0 0.0.0.3 area 0';
  return 'ip mtu 1500';
}

export function authoredLabToOfflineDefinition(record: {
  id: string;
  title: string;
  track?: 'networking' | 'maintenance' | 'dual';
  targetCert?: string;
  yamlContent: string;
  updatedAt?: string;
}): OfflineLabDefinition & { isAuthoredCustom: true; yamlSpec: ParsedAuthoredYamlLab } {
  const spec = parseAuthoredLabYaml(record.yamlContent, {
    id: record.id,
    title: record.title,
    targetCert: record.targetCert,
  });

  const targetHost =
    spec.fault.targetInterface.includes(':')
      ? spec.fault.targetInterface.split(':')[0].trim()
      : spec.routers[0]?.hostname || 'Node-01';
  const targetPort =
    spec.fault.targetInterface.includes(':')
      ? spec.fault.targetInterface.split(':')[1].trim()
      : spec.fault.targetInterface;
  const peerHost =
    spec.routers.find((r) => r.hostname !== targetHost)?.hostname ||
    spec.routers[spec.routers.length - 1]?.hostname ||
    'Peer-Node';

  const fixCmd = inferRecommendedFixCommand(spec.fault.type);
  const category = record.track === 'maintenance' ? 'hardware' : 'network';

  return {
    id: record.id,
    code: spec.labId,
    category,
    simulationType: 'cli',
    contentVersion: record.updatedAt ? record.updatedAt.slice(0, 16) : 'authored-1.0',
    estimatedBytes: Math.max(2048, record.yamlContent.length * 4),
    estimatedMinutes: spec.durationMinutes,
    difficulty: 'Intermediate',
    certObjective: spec.targetCert,
    title: {
      en: record.title || spec.title,
      fr: record.title || spec.title,
    },
    subtitle: {
      en: `Instructor-authored YAML scenario targeting ${spec.fault.type} on ${spec.fault.targetInterface}.`,
      fr: `Scénario YAML créé par un instructeur ciblant ${spec.fault.type} sur ${spec.fault.targetInterface}.`,
    },
    scenarioBrief: {
      en: `Fault Profile (${spec.fault.type}): ${spec.fault.detail}. Connect to ${targetHost}, inspect the topology, resolve the fault on ${targetPort}, and verify end-to-end health.`,
      fr: `Profil de panne (${spec.fault.type}) : ${spec.fault.detail}. Connectez-vous à ${targetHost}, corrigez ${targetPort} et vérifiez la connectivité.`,
    },
    faultName: {
      en: `${spec.fault.type} (${spec.fault.targetInterface})`,
      fr: `${spec.fault.type} (${spec.fault.targetInterface})`,
    },
    faultDescription: {
      en: spec.fault.detail,
      fr: spec.fault.detail,
    },
    topologySummary: {
      localNode: targetHost,
      peerNode: peerHost,
      linkLabel: `${targetPort} · ${spec.routers.length} Topology Nodes`,
    },
    initialTerminalLines: [
      `NetMentor.AI Authored Topology Runtime // ${spec.labId}`,
      `Target Certification: ${spec.targetCert}`,
      `*SYSLOG-4-FAULT: ${spec.fault.type} detected on ${spec.fault.targetInterface} (${spec.fault.detail})`,
      '',
      `${targetHost}#`,
    ],
    cliHostname: targetHost,
    cliSupportedCommands: [
      'show ip ospf neighbor',
      'show interfaces',
      'configure terminal',
      `interface ${targetPort}`,
      fixCmd,
      'no shutdown',
      'end',
      'ping 10.0.0.1',
    ],
    rubric: spec.rubrics.map((r) => ({
      id: r.id,
      label: { en: r.description, fr: r.description },
      points: r.points,
    })),
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Clue', fr: 'Indice Conceptuel' },
        text: {
          en: `Inspect the injected fault (${spec.fault.type}) on ${spec.fault.targetInterface}: ${spec.fault.detail}.`,
          fr: `Inspectez la panne injectée (${spec.fault.type}) sur ${spec.fault.targetInterface} : ${spec.fault.detail}.`,
        },
      },
      {
        tier: 2,
        label: { en: 'Diagnostic Direction', fr: 'Orientation Diagnostic' },
        text: {
          en: `Run diagnostic verification (e.g., show ip ospf neighbor or show interfaces), then enter configure terminal and select interface ${targetPort}.`,
          fr: `Exécutez une commande show, entrez dans configure terminal puis sélectionnez interface ${targetPort}.`,
        },
      },
      {
        tier: 3,
        label: { en: 'Remediation Guide', fr: 'Guide de Correction' },
        text: {
          en: `Try sequence: configure terminal → interface ${targetPort} → ${fixCmd} → end → ping 10.0.0.1`,
          fr: `Séquence recommandée : configure terminal → interface ${targetPort} → ${fixCmd} → end → ping 10.0.0.1`,
        },
      },
    ],
    isAuthoredCustom: true,
    yamlSpec: spec,
  };
}

export function evaluateAuthoredYamlAttempt(
  yamlContent: string,
  payload: LabAttemptPayload,
  fallbackId = 'authored-lab'
): LabEvaluationResult {
  const spec = parseAuthoredLabYaml(yamlContent, { id: fallbackId });
  const commands = (payload.commands || []).map((c) => c.trim().toLowerCase()).filter(Boolean);
  const aliases = normalizeInterfaceAliases(spec.fault.targetInterface);
  const faultUpper = spec.fault.type.toUpperCase();

  const inspected = commands.some(
    (c) => c.startsWith('show ') || c.startsWith('sh ') || c.startsWith('debug ')
  );
  const enteredConfig = commands.some((c) => c === 'configure terminal' || c === 'conf t');
  const selectedInterface = commands.some(
    (c) =>
      (c.startsWith('interface ') || c.startsWith('int ')) &&
      aliases.some((alias) => c.includes(alias))
  );
  const selectedAnyInterface = commands.some(
    (c) => c.startsWith('interface ') || c.startsWith('int ')
  );

  let appliedFix = false;
  if (faultUpper.includes('MTU')) {
    appliedFix = commands.some(
      (c) => c.includes('mtu 1500') || c.includes('ip ospf mtu-ignore')
    );
  } else if (faultUpper.includes('VLAN') || faultUpper.includes('TRUNK')) {
    appliedFix = commands.some(
      (c) => c.includes('switchport mode trunk') || c.includes('native vlan')
    );
  } else if (faultUpper.includes('SHUT') || faultUpper.includes('DOWN')) {
    appliedFix = commands.some((c) => c === 'no shutdown' || c === 'no shut');
  } else if (faultUpper.includes('OSPF')) {
    appliedFix = commands.some(
      (c) => c.includes('router ospf') || (c.includes('network ') && c.includes('area '))
    );
  } else {
    appliedFix = commands.some(
      (c) =>
        c.includes('mtu 1500') ||
        c === 'no shutdown' ||
        c === 'no shut' ||
        c.includes('switchport ') ||
        c.includes('ip address ') ||
        c.includes('network ')
    );
  }

  const verifiedAfterFix =
    appliedFix &&
    commands.some((c) => c.startsWith('show ') || c.startsWith('sh ') || c.startsWith('ping '));

  const rubricResults = spec.rubrics.map((item, idx) => {
    const desc = item.description.toLowerCase();
    let passed = false;

    if (desc.includes('diagnos') || desc.includes('inspect') || desc.includes('identify')) {
      passed = inspected || (enteredConfig && (selectedInterface || selectedAnyInterface));
    } else if (
      desc.includes('verify') ||
      desc.includes('ping') ||
      desc.includes('neighbor') ||
      desc.includes('adjacency') ||
      idx === spec.rubrics.length - 1
    ) {
      passed = verifiedAfterFix;
    } else if (
      desc.includes('mtu') ||
      desc.includes('align') ||
      desc.includes('fix') ||
      desc.includes('configure') ||
      desc.includes('vlan') ||
      desc.includes('trunk') ||
      desc.includes('shut') ||
      desc.includes('area')
    ) {
      passed = (selectedInterface || selectedAnyInterface) && appliedFix;
    } else {
      passed = enteredConfig && appliedFix;
    }

    return {
      id: item.id,
      points: item.points,
      passed,
    };
  });

  const maxScore = rubricResults.reduce((sum, r) => sum + r.points, 0);
  const score = rubricResults.reduce((sum, r) => sum + (r.passed ? r.points : 0), 0);
  const pct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  return {
    labId: fallbackId,
    score: pct,
    maxScore: 100,
    passed: pct >= 70,
    rubricResults,
  };
}

export function simulateAuthoredCliOutput(
  yamlContent: string,
  rawCmd: string,
  nextCommands: string[],
  labId: string
): string[] {
  const lower = rawCmd.trim().toLowerCase();
  const spec = parseAuthoredLabYaml(yamlContent, { id: labId });
  const evalState = evaluateAuthoredYamlAttempt(yamlContent, { commands: nextCommands }, labId);

  if (lower.includes('mtu 1500')) {
    return [
      `%SYS-5-MTU_ALIGN: Interface ${spec.fault.targetInterface} IP MTU updated to 1500 bytes.`,
      ...(evalState.passed
        ? ['%OSPF-5-ADJCHG: Neighbor adjacency transitioned EXSTART -> FULL!']
        : []),
    ];
  }
  if (lower.includes('ospf') && lower.startsWith('show')) {
    return [
      `Neighbor ID     Pri   State           Dead Time   Address         Interface`,
      evalState.score >= 60
        ? `2.2.2.2           1   FULL/DR         00:00:34    10.0.0.2        ${spec.fault.targetInterface}`
        : `2.2.2.2           1   EXSTART/DR      00:00:31    10.0.0.2        ${spec.fault.targetInterface} (${spec.fault.type})`,
    ];
  }
  if (lower.startsWith('show interfaces') || lower.startsWith('sh int')) {
    return [
      `${spec.fault.targetInterface} is up, line protocol is up`,
      evalState.score >= 60
        ? `  MTU 1500 bytes, BW 1000000 Kbit/sec, DLY 10 usec (Nominal)`
        : `  Fault Active: ${spec.fault.type} (${spec.fault.detail})`,
    ];
  }
  if (lower.startsWith('show ') || lower.startsWith('sh ')) {
    const passedCount = evalState.rubricResults.filter((r) => r.passed).length;
    return [
      `--- Topology Diagnostics (${spec.labId}) ---`,
      `Rubric Objectives Passed: ${passedCount}/${evalState.rubricResults.length} (${evalState.score}%)`,
    ];
  }
  if (lower.startsWith('ping ')) {
    return [
      'Sending 5, 100-byte ICMP Echos, timeout is 2 seconds:',
      evalState.score >= 60 ? '!!!!!' : '..!...',
      evalState.score >= 60
        ? 'Success rate is 100 percent (5/5), round-trip min/avg/max = 1/2/3 ms'
        : `Success rate is 20 percent (1/5) — ${spec.fault.type} unresolved on ${spec.fault.targetInterface}.`,
    ];
  }
  if (lower === 'no shutdown' || lower === 'no shut') {
    return [`%LINK-3-UPDOWN: ${spec.fault.targetInterface} changed state to up.`];
  }
  if (lower.includes('trunk') || lower.includes('vlan')) {
    return [`%ETH-5-TRUNK: 802.1Q trunk policy updated on ${spec.fault.targetInterface}.`];
  }
  return [`Command executed on ${spec.routers[0]?.hostname || 'Node'}.`];
}
