import type {
  GradeRecordItem,
  HardwareSimRunRecord,
  LabSubmissionRecord,
  QuizAttemptRecord,
} from './firestoreService';
import type { DecryptedSyncQueueItem } from './offlineDb';

export type SkillDomainId =
  | 'hardware_power'
  | 'os_forensics'
  | 'subnetting'
  | 'vlan_trunking'
  | 'ospf_routing'
  | 'packet_transceiver';

export interface SkillDomainResult {
  id: SkillDomainId;
  name: string;
  trackLabel: string;
  level: number;
  status: 'Mastered' | 'Proficient' | 'Needs Review';
  evidenceCount: number;
  remediationLabId: string;
  remediationTarget: 'labs' | 'hardware_labs';
  remediationHint: string;
}

export interface SkillsActivitySummary {
  quizzesCompleted: number;
  avgQuizScore: number | null;
  hardwareRunsPassed: number;
  cliLabsCleared: number;
  publishedGradesCount: number;
  totalEvidenceEvents: number;
}

export interface SkillsMatrixResult {
  overallReadiness: number;
  skills: SkillDomainResult[];
  weakestDomain: SkillDomainResult;
  activitySummary: SkillsActivitySummary;
}

interface DomainSpec {
  id: SkillDomainId;
  name: string;
  trackLabel: string;
  matchKeywords: string[];
  remediationLabId: string;
  remediationTarget: 'labs' | 'hardware_labs';
  remediationHint: string;
}

const DOMAIN_SPECS: DomainSpec[] = [
  {
    id: 'hardware_power',
    name: 'Hardware & Multimeter Diagnostics',
    trackLabel: 'CompTIA A+ Core 1',
    matchKeywords: ['hardware', 'multimeter', 'atx', 'power', 'psu', 'dimm', 'thermal', 'esd', 'safety'],
    remediationLabId: 'psu_12v_sag',
    remediationTarget: 'hardware_labs',
    remediationHint: 'Practice 24-pin ATX +12V rail probing, ESD bonding, and DIMM POST isolation in the 3D Hardware Lab.',
  },
  {
    id: 'os_forensics',
    name: 'OS Forensics & Kernel Triage',
    trackLabel: 'CompTIA A+ Core 2',
    matchKeywords: ['os', 'forensics', 'kernel', 'windbg', 'boot', 'windows', 'linux', 'storage', 'nvme'],
    remediationLabId: 'lab-windows-kernel-recovery',
    remediationTarget: 'labs',
    remediationHint: 'Run crash dump triage, BCD recovery, and filesystem health diagnostics in the CLI Sandbox.',
  },
  {
    id: 'subnetting',
    name: 'IPv4/IPv6 Binary Subnetting',
    trackLabel: 'Cisco CCNA 200-301',
    matchKeywords: ['subnet', 'ipv4', 'ipv6', 'cidr', 'vlsm', 'addressing'],
    remediationLabId: 'lab-vlan-trunking-01',
    remediationTarget: 'labs',
    remediationHint: 'Drill VLSM mask calculations and SVI gateway addressing across multi-subnet topologies.',
  },
  {
    id: 'vlan_trunking',
    name: 'Cisco IOS-XE 802.1Q VLAN Trunking',
    trackLabel: 'Cisco CCNA Layer 2',
    matchKeywords: ['vlan', 'trunk', '802.1q', 'stp', 'spanning', 'switching', 'catalyst'],
    remediationLabId: 'lab-vlan-trunking-01',
    remediationTarget: 'labs',
    remediationHint: 'Verify native VLAN alignment, allowed-VLAN lists, and DTP/802.1Q trunk negotiation.',
  },
  {
    id: 'ospf_routing',
    name: 'Multi-Area OSPF Routing Protocols',
    trackLabel: 'Cisco CCNA Layer 3',
    matchKeywords: ['ospf', 'routing', 'area', 'mtu', 'exstart', 'bgp', 'l3'],
    remediationLabId: 'lab-ospf-multi-area',
    remediationTarget: 'labs',
    remediationHint: 'Resolve OSPF EXSTART MTU mismatches, area 0 transit, and neighbor adjacency state transitions.',
  },
  {
    id: 'packet_transceiver',
    name: 'Packet & Optical Transceiver Diagnostics',
    trackLabel: 'Network+ & Data Center Ops',
    matchKeywords: ['packet', 'wireshark', 'sfp', 'transceiver', 'fiber', 'optical', 'rack', 'patch'],
    remediationLabId: 'sfp_port_flap',
    remediationTarget: 'hardware_labs',
    remediationHint: 'Diagnose SFP+ DOM optical Rx drops, Cat6A patch faults, and carrier transitions in 3D Switch/Rack view.',
  },
];

function classifyStatus(level: number): 'Mastered' | 'Proficient' | 'Needs Review' {
  if (level >= 85) return 'Mastered';
  if (level >= 70) return 'Proficient';
  return 'Needs Review';
}

function matchesDomain(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

export function computeSkillsMatrix(input: {
  certReadinessBaseline?: number;
  quizAttempts?: QuizAttemptRecord[];
  hardwareRuns?: HardwareSimRunRecord[];
  labSubmissions?: LabSubmissionRecord[];
  grades?: GradeRecordItem[];
  offlineQueueItems?: DecryptedSyncQueueItem[];
}): SkillsMatrixResult {
  const quizAttempts = input.quizAttempts ?? [];
  const hardwareRuns = input.hardwareRuns ?? [];
  const labSubmissions = input.labSubmissions ?? [];
  const grades = input.grades ?? [];
  const offlineQueueItems = input.offlineQueueItems ?? [];

  const buckets = new Map<SkillDomainId, number[]>();
  for (const spec of DOMAIN_SPECS) {
    buckets.set(spec.id, []);
  }

  // 1. Ingest per-domain breakdowns from persisted quiz attempts
  for (const attempt of quizAttempts) {
    if (attempt.domainBreakdown && attempt.domainBreakdown.length > 0) {
      for (const bd of attempt.domainBreakdown) {
        const pct = Math.round((bd.correct / Math.max(1, bd.total)) * 100);
        for (const spec of DOMAIN_SPECS) {
          if (matchesDomain(bd.domain, spec.matchKeywords)) {
            buckets.get(spec.id)!.push(pct);
          }
        }
      }
    } else {
      // Fall back to track mapping if legacy attempt has empty domainBreakdown
      const pct = attempt.percentage;
      if (attempt.track === 'maintenance' || attempt.track === 'safety') {
        buckets.get('hardware_power')!.push(pct);
        buckets.get('os_forensics')!.push(pct);
      } else if (attempt.track === 'networking') {
        buckets.get('vlan_trunking')!.push(pct);
        buckets.get('ospf_routing')!.push(pct);
      } else {
        buckets.get('hardware_power')!.push(pct);
        buckets.get('vlan_trunking')!.push(pct);
      }
    }
  }

  // 2. Ingest Three.js 3D hardware maintenance runs
  for (const run of hardwareRuns) {
    const pct = Math.round((run.score / Math.max(1, run.maxScore)) * 100);
    if (run.assembly === 'atx_bench') {
      buckets.get('hardware_power')!.push(pct);
      if (run.scenarioId.includes('dimm') || run.scenarioId.includes('thermal')) {
        buckets.get('os_forensics')!.push(Math.min(100, pct));
      }
    } else if (run.assembly === 'catalyst_switch' || run.assembly === 'network_rack') {
      buckets.get('packet_transceiver')!.push(pct);
      buckets.get('vlan_trunking')!.push(pct);
    }
  }

  // 3. Ingest CLI / interactive lab submissions
  for (const sub of labSubmissions) {
    const pct = Math.round((sub.score / Math.max(1, sub.maxScore)) * 100);
    let matched = false;
    for (const spec of DOMAIN_SPECS) {
      if (matchesDomain(`${sub.labId} ${sub.labTitle}`, spec.matchKeywords)) {
        buckets.get(spec.id)!.push(pct);
        matched = true;
      }
    }
    if (!matched) {
      buckets.get('subnetting')!.push(pct);
    }
  }

  // 4. Ingest official published grades
  for (const g of grades) {
    const pct = Math.min(100, Math.max(0, Math.round(g.score)));
    let matched = false;
    for (const spec of DOMAIN_SPECS) {
      if (matchesDomain(g.courseId, spec.matchKeywords)) {
        buckets.get(spec.id)!.push(pct);
        matched = true;
      }
    }
    if (!matched) {
      buckets.get('ospf_routing')!.push(pct);
    }
  }

  // 5. Ingest unsynced offline quiz/lab attempts so progress updates instantaneously offline
  for (const item of offlineQueueItems) {
    if (item.status === 'synced') continue;
    const rawScore = item.officialScore ?? item.localScore ?? 0;
    const rawMax = Math.max(1, item.maxScore ?? 100);
    const pct = Math.min(100, Math.max(0, Math.round((rawScore / rawMax) * 100)));
    if (item.type === 'quiz_attempt') {
      buckets.get('subnetting')!.push(pct);
      buckets.get('hardware_power')!.push(pct);
    } else if (item.type === 'lab_attempt') {
      for (const spec of DOMAIN_SPECS) {
        if (matchesDomain(`${item.targetId} ${item.title}`, spec.matchKeywords)) {
          buckets.get(spec.id)!.push(pct);
        }
      }
    }
  }

  const baseline = Math.min(100, Math.max(0, Math.round(input.certReadinessBaseline ?? 0)));

  const skills: SkillDomainResult[] = DOMAIN_SPECS.map((spec) => {
    const scores = buckets.get(spec.id) || [];
    const avg =
      scores.length > 0
        ? Math.round(scores.reduce((acc, v) => acc + v, 0) / scores.length)
        : baseline;
    const level = Math.min(100, Math.max(0, avg));
    return {
      id: spec.id,
      name: spec.name,
      trackLabel: spec.trackLabel,
      level,
      status: classifyStatus(level),
      evidenceCount: scores.length,
      remediationLabId: spec.remediationLabId,
      remediationTarget: spec.remediationTarget,
      remediationHint: spec.remediationHint,
    };
  });

  const evidenceScores = skills.filter((s) => s.evidenceCount > 0).map((s) => s.level);
  const overallReadiness =
    evidenceScores.length > 0
      ? Math.round(
          skills.reduce((sum, s) => sum + (s.evidenceCount > 0 ? s.level : baseline), 0) /
            skills.length
        )
      : baseline;

  const sortedByWeakest = [...skills].sort((a, b) => {
    if (a.level !== b.level) return a.level - b.level;
    return a.evidenceCount - b.evidenceCount;
  });

  const avgQuizScore =
    quizAttempts.length > 0
      ? Math.round(
          quizAttempts.reduce((acc, q) => acc + q.percentage, 0) / quizAttempts.length
        )
      : null;

  const hardwareRunsPassed = hardwareRuns.filter((r) => r.passed).length;
  const cliLabsCleared = labSubmissions.filter(
    (s) => s.status === 'graded' || s.status === 'submitted'
  ).length;
  const totalEvidenceEvents =
    quizAttempts.length + hardwareRuns.length + labSubmissions.length + grades.length;

  return {
    overallReadiness,
    skills,
    weakestDomain: sortedByWeakest[0],
    activitySummary: {
      quizzesCompleted: quizAttempts.length,
      avgQuizScore,
      hardwareRunsPassed,
      cliLabsCleared,
      publishedGradesCount: grades.length,
      totalEvidenceEvents,
    },
  };
}
