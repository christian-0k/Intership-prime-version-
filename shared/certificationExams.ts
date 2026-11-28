export type CertExamTrack = 'ccna_200_301' | 'comptia_a_plus' | 'dual_infra';

export interface ExamBlueprintSummary {
  track: CertExamTrack;
  code: string;
  titleEn: string;
  titleFr: string;
  subtitleEn: string;
  subtitleFr: string;
  durationSeconds: number;
  questionCount: number;
  passPercent: number;
  domains: string[];
  linkedCertTrack: 'networking' | 'maintenance' | 'dual';
}

export interface PublicExamQuestion {
  id: string;
  domain: string;
  difficulty: 'Associate' | 'Core' | 'Applied';
  prompt: string;
  options: string[];
}

export interface ExamStartResponse {
  sessionId: string;
  track: CertExamTrack;
  title: string;
  durationSeconds: number;
  passPercent: number;
  startedAt: string;
  expiresAt: string;
  questions: PublicExamQuestion[];
}

export interface ExamReviewItem {
  questionId: string;
  domain: string;
  prompt: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface ExamDomainResult {
  domain: string;
  correct: number;
  total: number;
  percentage: number;
}

export interface ExamSubmitResponse {
  sessionId: string;
  attemptId: string;
  gradeId?: string;
  track: CertExamTrack;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  passPercent: number;
  durationSeconds: number;
  timedOutGraceApplied: boolean;
  domainBreakdown: ExamDomainResult[];
  review: ExamReviewItem[];
  issuedCertificates: Array<{
    id: string;
    certHash: string;
    title: string;
    track: 'networking' | 'maintenance' | 'dual';
  }>;
  completedAt: string;
}

export const CERTIFICATION_EXAM_BLUEPRINTS: Record<CertExamTrack, ExamBlueprintSummary> = {
  ccna_200_301: {
    track: 'ccna_200_301',
    code: 'CCNA 200-301',
    titleEn: 'Cisco CCNA 200-301 Timed Mock Exam',
    titleFr: 'Examen Blanc Chronométré CCNA 200-301',
    subtitleEn: 'Network Fundamentals, Switching, OSPF/BGP Routing, IP Services & Security',
    subtitleFr: 'Fondamentaux Réseau, Commutation, Routage OSPF/BGP, Services IP & Sécurité',
    durationSeconds: 45 * 60,
    questionCount: 12,
    passPercent: 75,
    domains: [
      'Network Fundamentals',
      'Network Access & Switching',
      'IP Connectivity & Routing',
      'IP Services & Security',
      'Automation & Programmability',
    ],
    linkedCertTrack: 'networking',
  },
  comptia_a_plus: {
    track: 'comptia_a_plus',
    code: 'CompTIA A+ Core 1 & 2',
    titleEn: 'CompTIA A+ 220-1101/1102 Timed Mock Exam',
    titleFr: 'Examen Blanc Chronométré CompTIA A+ 220-1101/1102',
    subtitleEn: 'Hardware Diagnostics, Power/ESD Safety, Storage, Virtualization & OS Troubleshooting',
    subtitleFr: 'Diagnostics Matériels, Sécurité Alimentation/ESD, Stockage, Virtualisation & OS',
    durationSeconds: 45 * 60,
    questionCount: 12,
    passPercent: 75,
    domains: [
      'Hardware & Power Systems',
      'Storage & Memory Diagnostics',
      'ESD & Physical Safety',
      'OS & Boot Troubleshooting',
      'Operational Security',
    ],
    linkedCertTrack: 'maintenance',
  },
  dual_infra: {
    track: 'dual_infra',
    code: 'NETMENTOR DUAL-INFRA',
    titleEn: 'Dual Infrastructure Engineer Exam',
    titleFr: 'Examen Ingénieur Infrastructure Mixte',
    subtitleEn: 'Combined Physical Layer Fault Isolation, Rack Power, Switching & L3 Routing',
    subtitleFr: 'Isolation Matérielle Couche 1, Alimentation Rack, Commutation & Routage L3',
    durationSeconds: 60 * 60,
    questionCount: 14,
    passPercent: 75,
    domains: [
      'Hardware & Power Systems',
      'ESD & Physical Safety',
      'Network Access & Switching',
      'IP Connectivity & Routing',
      'IP Services & Security',
    ],
    linkedCertTrack: 'dual',
  },
};

export const CERTIFICATION_EXAM_LIST: ExamBlueprintSummary[] = [
  CERTIFICATION_EXAM_BLUEPRINTS.ccna_200_301,
  CERTIFICATION_EXAM_BLUEPRINTS.comptia_a_plus,
  CERTIFICATION_EXAM_BLUEPRINTS.dual_infra,
];
