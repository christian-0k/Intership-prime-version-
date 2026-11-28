import {
  doc,
  getDoc,
  updateDoc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { AccountStatus, UserProfile, UserRole } from '../types/auth';
import type { CohortRecord } from '../../shared/cohortAnalytics';
import type { LabReservationRecord } from '../../shared/labReservations';
import {
  computeSm2NextState,
  generateSessionCode,
  type AlertDispatchRecord,
  type AttendanceSessionRecord,
  type FlashcardRecord,
  type PublicPortfolioRecord,
  type Sm2Quality,
  type StudyMilestoneRecord,
  type StudyPlanRecord,
} from '../../shared/phase5';

export type {
  AlertDispatchRecord,
  AttendanceSessionRecord,
  CohortRecord,
  FlashcardRecord,
  LabReservationRecord,
  PublicPortfolioRecord,
  Sm2Quality,
  StudyMilestoneRecord,
  StudyPlanRecord,
};

export interface LabSubmissionInput {
  id?: string;
  studentId: string;
  studentName: string;
  labId: string;
  labTitle: string;
  score: number;
  maxScore?: number;
  status: 'in_progress' | 'submitted';
}

export interface LabSubmissionRecord {
  id: string;
  studentId: string;
  studentName: string;
  labId: string;
  labTitle: string;
  score: number;
  maxScore: number;
  status: 'in_progress' | 'submitted' | 'graded' | 'flagged';
  completedAt: string;
  faultInjected?: string;
  reviewerNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  contentVersion?: string;
  deviceId?: string;
  syncStatus?: string;
  verifiedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  cohortId: string;
  date: string;
  status: 'present' | 'late' | 'excused' | 'absent';
  checkInMethod: 'qr_scanner' | 'manual_override' | 'terminal_session';
  sessionId?: string;
}

export type AiModelPreference = 'auto' | 'hydrogen' | 'flash_lite';

export interface AiChatMessageItem {
  id?: string;
  role: 'user' | 'assistant';
  text: string;
  modelUsed?: string;
  reasoningDepth?: string;
  timestamp: string;
}

export interface AiChatThreadRecord {
  id: string;
  userId: string;
  surface: 'tutor' | 'copilot';
  title: string;
  modelPreference: AiModelPreference;
  lastModelUsed?: string;
  messages: AiChatMessageItem[];
  createdAt: string;
  updatedAt: string;
}

export type HardwareAssemblyId = 'atx_bench' | 'catalyst_switch' | 'network_rack';

export interface HardwareSimRunRecord {
  id: string;
  userId: string;
  assembly: HardwareAssemblyId;
  scenarioId: string;
  mode: 'guided_challenge' | 'sandbox';
  score: number;
  maxScore: number;
  passed: boolean;
  stepsCompleted: string[];
  notes?: string;
  completedAt: string;
}

export type StudioMotionPreset =
  | 'packet_flow'
  | 'power_rail'
  | 'thermal_airflow'
  | 'spotlight_pan';

export interface StudioClipRecord {
  id: string;
  userId: string;
  userRole?: string;
  title: string;
  prompt?: string;
  preset: StudioMotionPreset;
  aspectRatio: '16:9' | '9:16';
  durationSeconds: number;
  mimeType: 'video/webm' | 'video/mp4';
  linkedTrack?: 'networking' | 'maintenance' | 'dual';
  linkedCourseSlug?: string;
  published?: boolean;
  createdAt: string;
}

export type QuizTrack = 'networking' | 'maintenance' | 'dual' | 'safety';
export type QuizMode = 'practice' | 'timed';

export interface QuizDomainBreakdown {
  domain: string;
  correct: number;
  total: number;
}

export interface QuizAttemptRecord {
  id: string;
  userId: string;
  userRole?: string;
  track: QuizTrack;
  mode: QuizMode;
  quizTitle: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  domainBreakdown: QuizDomainBreakdown[];
  durationSeconds: number;
  completedAt: string;
}

export interface CertificateRecordItem {
  id: string;
  hash: string;
  studentId: string;
  studentName: string;
  trackTitle: string;
  certAuthority?: string;
  passScore?: string;
  status: 'AUTHENTIC' | 'REVOKED';
  revocationReason?: string;
  issuedDate: string;
}

export interface GradeRecordItem {
  id: string;
  studentId: string;
  studentName?: string;
  courseId: string;
  score: number;
  letterGrade?: string;
  publishedAt: string;
  publishedBy: string;
}

export interface StudentRosterSummary {
  id: string;
  name: string;
  email: string;
  track: 'maintenance' | 'networking' | 'dual' | 'none';
  certReadiness: number;
  completedLabs?: number;
  totalLabs?: number;
  orgName?: string;
  cohortId?: string;
  status?: AccountStatus;
  role?: UserRole | null;
}

export interface AuthoredLabRecord {
  id: string;
  title: string;
  track?: 'networking' | 'maintenance' | 'dual';
  targetCert?: string;
  yamlContent: string;
  status?: 'draft' | 'published';
  authorUid: string;
  authorName?: string;
  createdAt?: string;
  updatedAt: string;
}

export interface AiEscalationRecord {
  id: string;
  studentId: string;
  studentName: string;
  topic: string;
  question: string;
  aiDraftContext?: string;
  track?: 'networking' | 'maintenance' | 'dual';
  status: 'open' | 'in_review' | 'resolved';
  instructorResponse?: string;
  respondedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type EquipmentCategory =
  | 'Router'
  | 'Switch'
  | 'Server'
  | 'Workstation'
  | 'Test Equipment'
  | 'Cabling';

export type EquipmentStatus = 'online' | 'faulty' | 'maintenance' | 'standby';

export interface EquipmentAssetRecord {
  id: string;
  assetTag: string;
  name: string;
  category: EquipmentCategory;
  model?: string;
  bay?: string;
  rack?: string;
  assignedStudent?: string;
  pduLoadKw?: number;
  tempC?: number;
  equipment?: string[];
  status: EquipmentStatus;
  healthPercent?: number;
  updatedBy?: string;
  updatedAt?: string;
}

export interface MaintenanceLogRecord {
  id: string;
  assetId: string;
  assetTag?: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  technicianId?: string;
  status: 'open' | 'investigating' | 'resolved';
  notes?: string;
  cost?: number;
  sparesUsed?: Array<{ sku: string; name: string; qty: number; unitPriceUsd?: number }>;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export type SpareCategory = 'Patch' | 'Copper' | 'Bulk' | 'Optics' | 'Tools' | 'Hardware';
export type SpareStatus = 'HEALTHY' | 'LOW STOCK' | 'CRITICAL' | 'RESTOCK QUEUED';

export interface SpareInventoryItemRecord {
  id: string;
  sku: string;
  name: string;
  category: SpareCategory;
  unitPrice?: string;
  quantity: number;
  unitLabel?: string;
  lowStockTrigger?: number;
  autoReorder?: boolean;
  status: SpareStatus;
  updatedBy?: string;
  updatedAt: string;
}

export interface PurchaseOrderRecord {
  id: string;
  poNumber: string;
  supplier: string;
  totalUsd: number;
  status: 'draft' | 'ordered' | 'received';
  lineItemsSummary?: string;
  createdBy?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface OrgTenantRecord {
  id: string;
  name: string;
  slug: string;
  seatsAllocated: number;
  status: 'active' | 'suspended';
  aiEnabled?: boolean;
  planTier?: string;
  monthlyFeeUsd?: number;
}

export interface OrgSeatActionRecord {
  id: string;
  orgName?: string;
  memberId: string;
  memberName?: string;
  email: string;
  action: 'invite' | 'revoke';
  roleLabel?: string;
  enrolledTrack?: string;
  actorUid: string;
  syncedAt: string;
}

export interface OrgInviteRecord {
  id: string;
  tenantId?: string;
  orgName: string;
  email: string;
  memberName?: string;
  roleLabel?: string;
  enrolledTrack?: 'networking' | 'maintenance' | 'dual';
  cohortId?: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invitedByUid: string;
  acceptedByUid?: string;
  acceptedAt?: string;
  expiresAt: string;
  createdAt: string;
  updatedAt?: string;
}

export interface OrgInvoiceLineItem {
  description: string;
  qty: number;
  unitUsd: number;
  subtotalUsd: number;
}

export interface OrgInvoiceRecord {
  id: string;
  invoiceNumber: string;
  tenantId?: string;
  orgName: string;
  billingPeriod: string;
  seatsBilled: number;
  unitRateUsd?: number;
  totalUsd: number;
  status: 'draft' | 'issued' | 'paid' | 'overdue';
  lineItems?: OrgInvoiceLineItem[];
  issuedAt: string;
  dueDate?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface GuardianLinkRecord {
  id: string;
  guardianId: string;
  studentId: string;
  relationship?: string;
  consentStatus: 'granted' | 'pending' | 'revoked';
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface GuardianPreferenceRecord {
  uid: string;
  emailAlerts: boolean;
  smsAlerts: boolean;
  webhookAlerts: boolean;
  attFloor: number;
  failThreshold: number;
  lastAction?: 'update_rules' | 'test_dispatch';
  updatedAt: string;
}

export interface GuardianDossierStudent {
  id: string;
  name: string;
  email: string;
  track: string;
  certReadiness: number;
  completedLabs: number;
  totalLabs: number;
  consentStatus: 'granted' | 'pending' | 'revoked';
  attendanceRate: number | null;
  attendanceRecords: AttendanceRecord[];
  grades: GradeRecordItem[];
  submissions: LabSubmissionRecord[];
  certificates: CertificateRecordItem[];
}

export interface LessonNoteRecord {
  id: string;
  uid: string;
  courseId: string;
  lessonId: string;
  text: string;
  completed: boolean;
  updatedAt: string;
}

export interface PublicVerifiedCert {
  id: string;
  hash: string;
  studentName: string;
  studentId: string;
  trackTitle: string;
  certAuthority: string;
  issuedDate: string;
  status: 'AUTHENTIC' | 'REVOKED';
  revocationReason?: string;
  merkleRoot: string;
  passScore: string;
  skillsVerified: string[];
  computedHmac?: string;
}

export interface CatalogSyllabusModule {
  number: string;
  titleEn: string;
  titleFr: string;
  durationEn: string;
  durationFr: string;
  lessonsEn: string[];
  lessonsFr: string[];
  labTitleEn: string;
  labTitleFr: string;
  labId?: string;
}

export interface CatalogCourseRecord {
  id: string;
  slug: string;
  domain: 'Hardware' | 'Operating Systems' | 'Networking' | 'Software';
  cert: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  durationEn?: string;
  durationFr?: string;
  labsCount?: number;
  enrolledStudents?: number;
  rating?: number;
  price?: string;
  titleEn: string;
  titleFr?: string;
  descriptionEn: string;
  descriptionFr?: string;
  objectivesEn?: string[];
  objectivesFr?: string[];
  syllabusModules?: CatalogSyllabusModule[];
  linkedLabIds?: string[];
  published: boolean;
  updatedBy?: string;
  updatedAt: string;
}

export type NotificationCategory =
  | 'grade'
  | 'certificate'
  | 'escalation'
  | 'fault'
  | 'attendance'
  | 'guardian'
  | 'system';

export interface UserNotificationRecord {
  id: string;
  recipientUid: string;
  recipientRole?: string;
  category: NotificationCategory;
  titleEn: string;
  titleFr?: string;
  bodyEn: string;
  bodyFr?: string;
  targetPath?: string;
  read: boolean;
  createdBy: string;
  createdAt: string;
}

export const DEFAULT_BILINGUAL_CATALOG_COURSES: CatalogCourseRecord[] = [
  {
    id: 'course-ccna',
    slug: 'cisco-ccna-200-301',
    domain: 'Networking',
    cert: 'Cisco CCNA',
    level: 'Intermediate',
    durationEn: '10 Weeks',
    durationFr: '10 Semaines',
    labsCount: 42,
    enrolledStudents: 1840,
    rating: 4.9,
    price: '$189 / mo',
    titleEn: 'Cisco CCNA 200-301 Enterprise Networking',
    titleFr: 'Cisco CCNA 200-301 Réseaux d’Entreprise',
    descriptionEn:
      'Master routing, switching, VLAN trunking, multi-area OSPF, ACL security, and IP services using interactive Cisco IOS-XE command-line sandboxes.',
    descriptionFr:
      'Maîtrisez le routage, la commutation, le trunking VLAN 802.1Q, OSPF multi-zones et la sécurité ACL dans nos consoles virtuelles Cisco IOS-XE.',
    objectivesEn: [
      'IPv4 & IPv6 VLSM Subnetting Mastery',
      'VLANs, 802.1Q Trunks & Native VLAN Alignment',
      'Single & Multi-Area OSPFv2 Adjacency Troubleshooting',
      'Switchport Security & Extended ACL Policies',
    ],
    objectivesFr: [
      'Maîtrise du sous-réseautage IPv4 & IPv6 VLSM',
      'VLANs, Trunks 802.1Q & Alignement VLAN Natif',
      'Diagnostic d’adjacence OSPFv2 simple & multi-zones',
      'Sécurité des ports Switch & listes ACL étendues',
    ],
    linkedLabIds: ['lab-vlan-trunking-01', 'lab-subnet-vlsm-02', 'lab-switch-sec-04', 'lab-ospf-adj-05'],
    syllabusModules: [
      {
        number: '01',
        titleEn: 'Virtual Switching & 802.1Q Trunking',
        titleFr: 'Commutation Virtuelle & Trunking 802.1Q',
        durationEn: '2.5 Weeks',
        durationFr: '2,5 Semaines',
        lessonsEn: [
          'Ethernet Frames & Broadcast Domain Isolation',
          'Access Ports vs 802.1Q Tagged Trunks',
          'Resolving CDP Native VLAN Mismatches',
        ],
        lessonsFr: [
          'Trames Ethernet & Isolation des Domaines',
          'Ports d’accès vs Liens Trunk 802.1Q',
          'Résolution des discordances VLAN natif CDP',
        ],
        labTitleEn: 'Lab: 802.1Q VLAN Trunking & Native VLAN 99',
        labTitleFr: 'Labo : Trunking VLAN 802.1Q & VLAN Natif 99',
        labId: 'lab-vlan-trunking-01',
      },
      {
        number: '02',
        titleEn: 'Interior Gateway Protocols & OSPFv2',
        titleFr: 'Protocoles de Routage Interne & OSPFv2',
        durationEn: '3 Weeks',
        durationFr: '3 Semaines',
        lessonsEn: [
          'VLSM Subnet Design & Gateway Verification',
          'OSPF Area 0 Backbone & Wildcard Masks',
          'Troubleshooting EXSTART/EXCHANGE MTU Mismatches',
        ],
        lessonsFr: [
          'Conception VLSM & Passerelles par Défaut',
          'Dorsale OSPF Area 0 & Masques génériques',
          'Diagnostic MTU EXSTART/EXCHANGE',
        ],
        labTitleEn: 'Lab: OSPFv2 Adjacency & Area 0 Recovery',
        labTitleFr: 'Labo : Restauration d’Adjacence OSPFv2 Area 0',
        labId: 'lab-ospf-adj-05',
      },
    ],
    published: true,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'course-aplus-core1',
    slug: 'comptia-a-plus-core-1',
    domain: 'Hardware',
    cert: 'CompTIA A+',
    level: 'Beginner',
    durationEn: '6 Weeks',
    durationFr: '6 Semaines',
    labsCount: 28,
    enrolledStudents: 2410,
    rating: 4.8,
    price: '$149 / mo',
    titleEn: 'CompTIA A+ Core 1: Hardware & Peripherals Architecture',
    titleFr: 'CompTIA A+ Core 1 : Matériel & Architecture PC',
    descriptionEn:
      'Hands-on component teardowns, ATX power supply rail testing, DDR5 memory diagnostics, and ESD-safe thermal mounting in a 3D virtual workbench.',
    descriptionFr:
      'Démontage de composants, test des rails d’alimentation ATX, diagnostic mémoire DDR5 et montage thermique ESD en atelier 3D virtuel.',
    objectivesEn: [
      'Motherboard Form Factors, LGA Sockets & PCIe Lanes',
      'Power Supply +12V/+5V/+3.3V Multimeter Probing',
      'NVMe S.M.A.R.T. Telemetry & EFI Boot Recovery',
      'POST Hex Code Fault Isolation & ESD Protocols',
    ],
    objectivesFr: [
      'Formats de cartes mères, Sockets LGA & PCIe',
      'Mesure multimètre des rails ATX +12V/+5V/+3.3V',
      'Télémétrie NVMe S.M.A.R.T. & Réparation EFI',
      'Isolation des codes POST Hex & Sécurité ESD',
    ],
    linkedLabIds: ['lab-hw-post-06', 'lab-hw-psu-07', 'lab-hw-storage-08'],
    syllabusModules: [
      {
        number: '01',
        titleEn: 'POST Diagnostics, ESD & Memory Training',
        titleFr: 'Diagnostics POST, ESD & Mémoire DDR5',
        durationEn: '3 Weeks',
        durationFr: '3 Semaines',
        lessonsEn: [
          'ESD Grounding & Chassis Bonding Protocols',
          'Decoding Motherboard POST Hex Status Codes',
          'Dual-Channel DDR5 DIMM Seating Rules',
        ],
        lessonsFr: [
          'Protocoles de mise à la terre ESD',
          'Décodage des codes POST de carte mère',
          'Règles d’installation DDR5 double canal',
        ],
        labTitleEn: 'Lab: POST Code 0x55 & DIMM B2 Diagnostics',
        labTitleFr: 'Labo : Code POST 0x55 & Diagnostic DIMM B2',
        labId: 'lab-hw-post-06',
      },
      {
        number: '02',
        titleEn: 'ATX Power Delivery & NVMe Storage Recovery',
        titleFr: 'Alimentation ATX & Récupération NVMe',
        durationEn: '3 Weeks',
        durationFr: '3 Semaines',
        lessonsEn: [
          'ATX 24-Pin PS_ON Paperclip Load Verification',
          'Multimeter Rail Tolerances (±5%)',
          'Sector Cloning & EFI Bootloader Rebuild',
        ],
        lessonsFr: [
          'Test de charge ATX 24 broches PS_ON',
          'Tolérances des rails au multimètre (±5%)',
          'Clonage de secteur & Reconstruction EFI',
        ],
        labTitleEn: 'Lab: ATX PSU Rail Probing & Replacement',
        labTitleFr: 'Labo : Mesure des rails ATX & Remplacement',
        labId: 'lab-hw-psu-07',
      },
    ],
    published: true,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'course-netplus',
    slug: 'comptia-network-plus-n10-008',
    domain: 'Networking',
    cert: 'CompTIA Network+',
    level: 'Beginner',
    durationEn: '8 Weeks',
    durationFr: '8 Semaines',
    labsCount: 34,
    enrolledStudents: 1650,
    rating: 4.7,
    price: '$169 / mo',
    titleEn: 'CompTIA Network+ N10-008: Infrastructure & Cabling',
    titleFr: 'CompTIA Network+ N10-008 : Infrastructure & Câblage',
    descriptionEn:
      'OSI 7-layer architecture, TIA/EIA-568B structured RJ-45 copper termination, wiremap diagnostics, and IPv4 subnetting.',
    descriptionFr:
      'Architecture OSI à 7 couches, sertissage RJ-45 TIA/EIA-568B, testeur de continuité wiremap et sous-réseautage IPv4.',
    objectivesEn: [
      'T568A vs T568B RJ-45 Copper Termination',
      'Wiremap Continuity & Crosstalk Elimination',
      'CIDR Subnetting & Default Gateway Verification',
      'Switch Port Security & MAC Flooding Prevention',
    ],
    objectivesFr: [
      'Terminaison cuivre RJ-45 T568A vs T568B',
      'Test de continuité & Élimination de la diaphonie',
      'Sous-réseaux CIDR & Passerelle par défaut',
      'Sécurité des ports Switch & Prévention MAC',
    ],
    linkedLabIds: ['lab-cabling-ping-03', 'lab-subnet-vlsm-02'],
    published: true,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'course-aplus-core2',
    slug: 'comptia-a-plus-core-2',
    domain: 'Operating Systems',
    cert: 'CompTIA A+',
    level: 'Intermediate',
    durationEn: '6 Weeks',
    durationFr: '6 Semaines',
    labsCount: 26,
    enrolledStudents: 1980,
    rating: 4.9,
    price: '$149 / mo',
    titleEn: 'CompTIA A+ Core 2: Operating Systems & Fault Recovery',
    titleFr: 'CompTIA A+ Core 2 : Systèmes & Restauration',
    descriptionEn:
      'Windows and Linux OS administration, GPT/EFI partition repair, S.M.A.R.T. disk diagnostics, and automated troubleshooting.',
    descriptionFr:
      'Administration Windows et Linux, réparation de partition GPT/EFI, diagnostic disque S.M.A.R.T. et dépannage automatisé.',
    objectivesEn: [
      'CompTIA 6-Step Diagnostic Methodology',
      'NVMe S.M.A.R.T. Telemetry & Predictive Replacement',
      'GPT EFI System Partition Recovery',
      'Command-Line Recovery & Malware Remediation',
    ],
    objectivesFr: [
      'Méthodologie de diagnostic CompTIA en 6 étapes',
      'Télémétrie NVMe S.M.A.R.T. & Remplacement prédictif',
      'Récupération de partition système GPT EFI',
      'Dépannage en ligne de commande & Sécurité OS',
    ],
    linkedLabIds: ['lab-hw-storage-08'],
    published: true,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'course-linux',
    slug: 'linux-lpic-sysadmin',
    domain: 'Software',
    cert: 'Linux LPIC-1',
    level: 'Intermediate',
    durationEn: '8 Weeks',
    durationFr: '8 Semaines',
    labsCount: 30,
    enrolledStudents: 1120,
    rating: 4.9,
    price: '$159 / mo',
    titleEn: 'Enterprise Linux LPIC-1 Systems Administration',
    titleFr: 'Administration Systèmes Linux Entreprise LPIC-1',
    descriptionEn:
      'Command-line fluency, systemd service management, storage inspection, and network interface diagnostics on enterprise Linux hosts.',
    descriptionFr:
      'Maîtrise du terminal Linux, gestion des services systemd, diagnostic de stockage et configuration réseau d’entreprise.',
    objectivesEn: [
      'Bash Automation & Journald Log Diagnostics',
      'Systemd Daemon Control & Service Recovery',
      'Block Storage & Filesystem Integrity Checks',
      'SSH Hardening & Firewall Configuration',
    ],
    objectivesFr: [
      'Automatisation Bash & Journaux Journald',
      'Contrôle des services Systemd & Restauration',
      'Vérification de stockage bloc & Systèmes de fichiers',
      'Durcissement SSH & Configuration Pare-feu',
    ],
    linkedLabIds: ['lab-hw-storage-08', 'lab-subnet-vlsm-02'],
    published: true,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
];

function sanitizeDocId(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}-${Date.now().toString(36)}`;
}

export const firestoreService = {
  async getUserProfile(userId: string): Promise<UserProfile | null> {
    const path = `users/${userId}`;
    try {
      const userDocRef = doc(db, 'users', userId);
      const snapshot = await getDoc(userDocRef);

      if (snapshot.exists()) {
        const data = snapshot.data();
        return {
          id: userId,
          name: data.displayName || 'Authorized User',
          email: data.email || '',
          phoneNumber: data.phoneNumber || undefined,
          photoURL: data.photoURL || undefined,
          role: (data.role as UserRole | null) ?? null,
          status: (data.status as AccountStatus) || 'pending',
          track: data.enrolledTrack || 'dual',
          preferredLanguage: data.preferredLanguage === 'fr' ? 'fr' : 'en',
          linkedStudentIds: Array.isArray(data.linkedStudentIds) ? data.linkedStudentIds : [],
          joinedDate: (data.createdAt || new Date().toISOString()).split('T')[0],
          lastLoginAt: data.lastLoginAt || new Date().toISOString(),
          completedLabs: data.completedLabs ?? 0,
          totalLabs: data.totalLabs ?? 28,
          certReadiness: data.certReadiness ?? 0,
          orgName: data.orgName || undefined,
          twoFactorVerified: Boolean(data.twoFactorVerified),
          smsAlertsEnabled:
            typeof data.smsAlertsEnabled === 'boolean' ? data.smsAlertsEnabled : true,
          twoFactorPreference:
            typeof data.twoFactorPreference === 'boolean' ? data.twoFactorPreference : true,
        };
      }
      return null;
    } catch (error) {
      console.warn(`Firestore getUserProfile note for ${path}:`, error);
      return null;
    }
  },

  async updateUserPreferences(
    userId: string,
    prefs: Partial<{
      displayName: string;
      photoURL: string;
      enrolledTrack: 'maintenance' | 'networking' | 'dual' | 'none';
      preferredLanguage: 'en' | 'fr';
      smsAlertsEnabled: boolean;
      twoFactorPreference: boolean;
    }>
  ): Promise<void> {
    const path = `users/${userId}`;
    try {
      const userDocRef = doc(db, 'users', userId);
      await updateDoc(userDocRef, {
        ...prefs,
        lastLoginAt: new Date().toISOString(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async saveLabSubmission(submission: LabSubmissionInput): Promise<string> {
    const submissionId =
      submission.id ||
      `sub-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
    const path = `lab_submissions/${submissionId}`;
    const completedAt = new Date().toISOString();

    const record: LabSubmissionRecord = {
      id: submissionId,
      studentId: submission.studentId,
      studentName: submission.studentName,
      labId: submission.labId,
      labTitle: submission.labTitle,
      score: submission.score,
      maxScore: submission.maxScore || 100,
      status: submission.status,
      completedAt,
    };

    try {
      const docRef = doc(db, 'lab_submissions', submissionId);
      await setDoc(docRef, record);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }

    return submissionId;
  },

  async getUserLabSubmissions(studentId: string): Promise<LabSubmissionRecord[]> {
    const path = 'lab_submissions';
    try {
      const submissionsQuery = query(
        collection(db, path),
        where('studentId', '==', studentId)
      );
      const snapshot = await getDocs(submissionsQuery);
      const list: LabSubmissionRecord[] = [];
      snapshot.forEach((d) => list.push(d.data() as LabSubmissionRecord));
      return list.sort(
        (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  subscribeToUserSubmissions(
    studentId: string,
    onUpdate: (submissions: LabSubmissionRecord[]) => void
  ): () => void {
    const path = 'lab_submissions';
    const submissionsQuery = query(
      collection(db, path),
      where('studentId', '==', studentId)
    );

    return onSnapshot(
      submissionsQuery,
      (snapshot) => {
        const list: LabSubmissionRecord[] = [];
        snapshot.forEach((d) => list.push(d.data() as LabSubmissionRecord));
        onUpdate(
          list.sort(
            (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
          )
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  },

  async fetchUserCohortAttendance(studentId: string): Promise<AttendanceRecord[]> {
    const path = 'cohort_attendance';
    try {
      const attendanceQuery = query(
        collection(db, path),
        where('studentId', '==', studentId)
      );
      const snapshot = await getDocs(attendanceQuery);
      const list: AttendanceRecord[] = [];
      snapshot.forEach((d) => list.push(d.data() as AttendanceRecord));
      return list;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  // --- Multi-Turn AI Chat Threads ---
  async saveChatThread(thread: AiChatThreadRecord): Promise<AiChatThreadRecord> {
    const id = sanitizeDocId(thread.id, 'thread');
    const path = `ai_chat_threads/${id}`;
    const now = new Date().toISOString();
    const cleanMessages = (thread.messages || []).slice(-40).map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
      text: String(m.text || '').slice(0, 4000),
      modelUsed: m.modelUsed ? String(m.modelUsed).slice(0, 64) : undefined,
      reasoningDepth: m.reasoningDepth ? String(m.reasoningDepth).slice(0, 24) : undefined,
      timestamp: String(m.timestamp || now).slice(0, 64),
    }));

    const payload: AiChatThreadRecord = {
      id,
      userId: sanitizeDocId(thread.userId, 'usr'),
      surface: thread.surface === 'copilot' ? 'copilot' : 'tutor',
      title: String(thread.title || 'Diagnostic Session').trim().slice(0, 140) || 'Diagnostic Session',
      modelPreference:
        thread.modelPreference === 'hydrogen' || thread.modelPreference === 'flash_lite'
          ? thread.modelPreference
          : 'auto',
      lastModelUsed: thread.lastModelUsed
        ? String(thread.lastModelUsed).slice(0, 64)
        : 'gemini-4-hydrogen',
      messages: cleanMessages,
      createdAt: String(thread.createdAt || now).slice(0, 64),
      updatedAt: now.slice(0, 64),
    };

    try {
      const docRef = doc(db, 'ai_chat_threads', id);
      await setDoc(docRef, payload, { merge: false });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async listUserChatThreads(
    userId: string,
    surface?: 'tutor' | 'copilot'
  ): Promise<AiChatThreadRecord[]> {
    const path = 'ai_chat_threads';
    try {
      const q = query(collection(db, path), where('userId', '==', userId));
      const snap = await getDocs(q);
      const rows: AiChatThreadRecord[] = [];
      snap.forEach((d) => {
        const rec = d.data() as AiChatThreadRecord;
        if (!surface || rec.surface === surface) {
          rows.push(rec);
        }
      });
      return rows.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async deleteChatThread(threadId: string): Promise<void> {
    const id = sanitizeDocId(threadId, 'thread');
    const path = `ai_chat_threads/${id}`;
    try {
      await deleteDoc(doc(db, 'ai_chat_threads', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  // --- 3D Hardware Maintenance Simulation Runs ---
  async saveHardwareSimRun(
    run: Omit<HardwareSimRunRecord, 'id' | 'completedAt'> & {
      id?: string;
      completedAt?: string;
    }
  ): Promise<HardwareSimRunRecord> {
    const id = sanitizeDocId(
      run.id || `hw3d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'hw3d'
    );
    const path = `hardware_sim_runs/${id}`;
    const maxScore = Math.min(100, Math.max(1, Math.round(run.maxScore || 100)));
    const score = Math.min(maxScore, Math.max(0, Math.round(run.score || 0)));

    const payload: HardwareSimRunRecord = {
      id,
      userId: sanitizeDocId(run.userId, 'usr'),
      assembly: run.assembly,
      scenarioId: sanitizeDocId(run.scenarioId, 'scen'),
      mode: run.mode === 'sandbox' ? 'sandbox' : 'guided_challenge',
      score,
      maxScore,
      passed: Boolean(run.passed),
      stepsCompleted: (run.stepsCompleted || [])
        .slice(0, 12)
        .map((s) => String(s).slice(0, 64)),
      ...(run.notes ? { notes: String(run.notes).slice(0, 500) } : {}),
      completedAt: (run.completedAt || new Date().toISOString()).slice(0, 64),
    };

    try {
      await setDoc(doc(db, 'hardware_sim_runs', id), payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async listUserHardwareSimRuns(userId: string): Promise<HardwareSimRunRecord[]> {
    const path = 'hardware_sim_runs';
    try {
      const q = query(collection(db, path), where('userId', '==', userId));
      const snap = await getDocs(q);
      const list: HardwareSimRunRecord[] = [];
      snap.forEach((d) => list.push(d.data() as HardwareSimRunRecord));
      return list.sort(
        (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  // --- Studio Diagram Animator Clip Metadata ---
  async saveStudioClip(
    clip: Omit<StudioClipRecord, 'id' | 'createdAt'> & {
      id?: string;
      createdAt?: string;
    }
  ): Promise<StudioClipRecord> {
    const id = sanitizeDocId(
      clip.id || `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'clip'
    );
    const path = `studio_clips/${id}`;

    const payload: StudioClipRecord = {
      id,
      userId: sanitizeDocId(clip.userId, 'usr'),
      ...(clip.userRole ? { userRole: String(clip.userRole).slice(0, 32) } : {}),
      title: String(clip.title || 'Animated Schematic').trim().slice(0, 160) || 'Animated Schematic',
      ...(clip.prompt ? { prompt: String(clip.prompt).trim().slice(0, 500) } : {}),
      preset: clip.preset,
      aspectRatio: clip.aspectRatio === '9:16' ? '9:16' : '16:9',
      durationSeconds: Math.min(30, Math.max(2, Math.round(clip.durationSeconds || 6))),
      mimeType: clip.mimeType === 'video/mp4' ? 'video/mp4' : 'video/webm',
      ...(clip.linkedTrack ? { linkedTrack: clip.linkedTrack } : {}),
      ...(clip.linkedCourseSlug ? { linkedCourseSlug: String(clip.linkedCourseSlug).slice(0, 160) } : {}),
      ...(typeof clip.published === 'boolean' ? { published: clip.published } : {}),
      createdAt: (clip.createdAt || new Date().toISOString()).slice(0, 64),
    };

    try {
      await setDoc(doc(db, 'studio_clips', id), payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async listPublishedStudioClips(courseSlug?: string, track?: string): Promise<StudioClipRecord[]> {
    const path = 'studio_clips';
    try {
      const q = query(collection(db, path), where('published', '==', true));
      const snap = await getDocs(q);
      const list: StudioClipRecord[] = [];
      snap.forEach((d) => {
        const rec = d.data() as StudioClipRecord;
        if (courseSlug && rec.linkedCourseSlug && rec.linkedCourseSlug !== courseSlug) return;
        if (courseSlug && !rec.linkedCourseSlug && track && rec.linkedTrack && rec.linkedTrack !== track && rec.linkedTrack !== 'dual') {
          return;
        }
        list.push(rec);
      });
      return list.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch {
      return [];
    }
  },

  async listUserStudioClips(userId: string): Promise<StudioClipRecord[]> {
    const path = 'studio_clips';
    try {
      const q = query(collection(db, path), where('userId', '==', userId));
      const snap = await getDocs(q);
      const list: StudioClipRecord[] = [];
      snap.forEach((d) => list.push(d.data() as StudioClipRecord));
      return list.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async deleteStudioClip(clipId: string): Promise<void> {
    const id = sanitizeDocId(clipId, 'clip');
    const path = `studio_clips/${id}`;
    try {
      await deleteDoc(doc(db, 'studio_clips', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  // --- Multi-Track Quiz & Assessment Attempts ---
  async saveQuizAttempt(
    attempt: Omit<QuizAttemptRecord, 'id' | 'completedAt'> & {
      id?: string;
      completedAt?: string;
    }
  ): Promise<QuizAttemptRecord> {
    const id = sanitizeDocId(
      attempt.id || `quiz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'quiz'
    );
    const path = `quiz_attempts/${id}`;
    const maxScore = Math.min(100, Math.max(1, Math.round(attempt.maxScore || 1)));
    const score = Math.min(maxScore, Math.max(0, Math.round(attempt.score || 0)));
    const percentage = Math.min(100, Math.max(0, Math.round((score / maxScore) * 100)));

    const payload: QuizAttemptRecord = {
      id,
      userId: sanitizeDocId(attempt.userId, 'usr'),
      ...(attempt.userRole ? { userRole: String(attempt.userRole).slice(0, 32) } : {}),
      track: attempt.track,
      mode: attempt.mode === 'timed' ? 'timed' : 'practice',
      quizTitle:
        String(attempt.quizTitle || 'Technical Assessment').trim().slice(0, 160) ||
        'Technical Assessment',
      score,
      maxScore,
      percentage,
      passed: Boolean(attempt.passed),
      domainBreakdown: (attempt.domainBreakdown || []).slice(0, 10).map((d) => ({
        domain: String(d.domain || 'General').slice(0, 80),
        correct: Math.max(0, Math.round(d.correct || 0)),
        total: Math.max(1, Math.round(d.total || 1)),
      })),
      durationSeconds: Math.min(7200, Math.max(0, Math.round(attempt.durationSeconds || 0))),
      completedAt: (attempt.completedAt || new Date().toISOString()).slice(0, 64),
    };

    try {
      await setDoc(doc(db, 'quiz_attempts', id), payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async listQuizAttempts(userId: string): Promise<QuizAttemptRecord[]> {
    const path = 'quiz_attempts';
    try {
      const q = query(collection(db, path), where('userId', '==', userId));
      const snap = await getDocs(q);
      const list: QuizAttemptRecord[] = [];
      snap.forEach((d) => list.push(d.data() as QuizAttemptRecord));
      return list.sort(
        (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listUserCertificates(studentId: string): Promise<CertificateRecordItem[]> {
    const path = 'certificates';
    try {
      const q = query(collection(db, path), where('studentId', '==', studentId));
      const snap = await getDocs(q);
      const list: CertificateRecordItem[] = [];
      snap.forEach((d) => list.push(d.data() as CertificateRecordItem));
      return list.sort(
        (a, b) => new Date(b.issuedDate).getTime() - new Date(a.issuedDate).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listUserGrades(studentId: string): Promise<GradeRecordItem[]> {
    const path = 'grades';
    try {
      const q = query(collection(db, path), where('studentId', '==', studentId));
      const snap = await getDocs(q);
      const list: GradeRecordItem[] = [];
      snap.forEach((d) => list.push(d.data() as GradeRecordItem));
      return list.sort(
        (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listStudentRosterForStaff(): Promise<StudentRosterSummary[]> {
    const path = 'users';
    try {
      const q = query(collection(db, path), where('role', '==', 'student'));
      const snap = await getDocs(q);
      const list: StudentRosterSummary[] = [];
      snap.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          name: data.displayName || data.email || d.id,
          email: data.email || '',
          track: data.enrolledTrack || 'dual',
          certReadiness: typeof data.certReadiness === 'number' ? data.certReadiness : 0,
          completedLabs: typeof data.completedLabs === 'number' ? data.completedLabs : 0,
          totalLabs: typeof data.totalLabs === 'number' ? data.totalLabs : 28,
          orgName: data.orgName || undefined,
          status: (data.status as AccountStatus) || 'active',
          role: (data.role as UserRole | null) ?? 'student',
        });
      });
      return list.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  // --- Instructor Portal: Submissions, Cohort Attendance, Authored Labs, Q&A Escalations ---
  async listAllLabSubmissions(): Promise<LabSubmissionRecord[]> {
    const path = 'lab_submissions';
    try {
      const snap = await getDocs(collection(db, path));
      const list: LabSubmissionRecord[] = [];
      snap.forEach((d) => list.push(d.data() as LabSubmissionRecord));
      return list.sort(
        (a, b) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveInstructorSubmissionReview(input: {
    submissionId: string;
    status: 'flagged' | 'submitted';
    reviewerNote: string;
    reviewedBy: string;
  }): Promise<void> {
    const id = sanitizeDocId(input.submissionId, 'sub');
    const path = `lab_submissions/${id}`;
    try {
      await updateDoc(doc(db, 'lab_submissions', id), {
        status: input.status,
        reviewerNote: String(input.reviewerNote || '').slice(0, 500),
        reviewedBy: sanitizeDocId(input.reviewedBy, 'inst'),
        reviewedAt: new Date().toISOString().slice(0, 64),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async listCohortAttendance(): Promise<AttendanceRecord[]> {
    const path = 'cohort_attendance';
    try {
      const snap = await getDocs(collection(db, path));
      const list: AttendanceRecord[] = [];
      snap.forEach((d) => list.push(d.data() as AttendanceRecord));
      return list.sort((a, b) => b.date.localeCompare(a.date));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async upsertAttendanceRecord(record: Omit<AttendanceRecord, 'id'> & { id?: string }): Promise<AttendanceRecord> {
    const id = sanitizeDocId(
      record.id || `${record.cohortId}_${record.studentId}_${record.date}`,
      'att'
    );
    const path = `cohort_attendance/${id}`;
    const payload: AttendanceRecord = {
      id,
      studentId: sanitizeDocId(record.studentId, 'stu'),
      studentName: String(record.studentName || record.studentId).slice(0, 120),
      cohortId: String(record.cohortId || 'CCNA-2026-ALPHA').slice(0, 80),
      date: String(record.date || new Date().toISOString().slice(0, 10)).slice(0, 32),
      status: record.status,
      checkInMethod: record.checkInMethod || 'manual_override',
    };
    try {
      await setDoc(doc(db, 'cohort_attendance', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async listAuthoredLabs(): Promise<AuthoredLabRecord[]> {
    const path = 'authored_labs';
    try {
      const snap = await getDocs(collection(db, path));
      const list: AuthoredLabRecord[] = [];
      snap.forEach((d) => list.push(d.data() as AuthoredLabRecord));
      return list.sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveAuthoredLab(
    lab: Omit<AuthoredLabRecord, 'updatedAt'> & { updatedAt?: string }
  ): Promise<AuthoredLabRecord> {
    const id = sanitizeDocId(lab.id, 'lab');
    const path = `authored_labs/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: AuthoredLabRecord = {
      id,
      title: String(lab.title || 'Untitled YAML Lab').trim().slice(0, 160) || 'Untitled YAML Lab',
      track: lab.track || 'networking',
      targetCert: lab.targetCert ? String(lab.targetCert).slice(0, 120) : 'Cisco CCNA 200-301',
      yamlContent: String(lab.yamlContent || '').slice(0, 24000),
      status: lab.status === 'published' ? 'published' : 'draft',
      authorUid: sanitizeDocId(lab.authorUid, 'inst'),
      ...(lab.authorName ? { authorName: String(lab.authorName).slice(0, 120) } : {}),
      createdAt: (lab.createdAt || now).slice(0, 64),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'authored_labs', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteAuthoredLab(labDraftId: string): Promise<void> {
    const id = sanitizeDocId(labDraftId, 'lab');
    const path = `authored_labs/${id}`;
    try {
      await deleteDoc(doc(db, 'authored_labs', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async listAiEscalations(studentId?: string): Promise<AiEscalationRecord[]> {
    const path = 'ai_escalations';
    try {
      const q = studentId
        ? query(collection(db, path), where('studentId', '==', studentId))
        : collection(db, path);
      const snap = await getDocs(q);
      const list: AiEscalationRecord[] = [];
      snap.forEach((d) => list.push(d.data() as AiEscalationRecord));
      return list.sort(
        (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async createAiEscalation(input: {
    id?: string;
    studentId: string;
    studentName: string;
    topic: string;
    question: string;
    aiDraftContext?: string;
    track?: 'networking' | 'maintenance' | 'dual';
  }): Promise<AiEscalationRecord> {
    const id = sanitizeDocId(
      input.id || `esc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'esc'
    );
    const path = `ai_escalations/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: AiEscalationRecord = {
      id,
      studentId: sanitizeDocId(input.studentId, 'stu'),
      studentName: String(input.studentName || 'Learner').slice(0, 120),
      topic: String(input.topic || 'Diagnostic Question').slice(0, 160),
      question: String(input.question || '').slice(0, 1000),
      ...(input.aiDraftContext ? { aiDraftContext: String(input.aiDraftContext).slice(0, 1000) } : {}),
      track: input.track || 'dual',
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'ai_escalations', id), payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async respondToAiEscalation(input: {
    escalationId: string;
    status: 'open' | 'in_review' | 'resolved';
    instructorResponse: string;
    respondedBy: string;
  }): Promise<void> {
    const id = sanitizeDocId(input.escalationId, 'esc');
    const path = `ai_escalations/${id}`;
    try {
      await updateDoc(doc(db, 'ai_escalations', id), {
        status: input.status,
        instructorResponse: String(input.instructorResponse || '').slice(0, 2000),
        respondedBy: sanitizeDocId(input.respondedBy, 'inst'),
        updatedAt: new Date().toISOString().slice(0, 64),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  // --- Lab Ops Portal: Equipment Assets, Maintenance Logs, Spares & Purchase Orders ---
  async listEquipmentAssets(): Promise<EquipmentAssetRecord[]> {
    const path = 'equipment_assets';
    try {
      const snap = await getDocs(collection(db, path));
      const list: EquipmentAssetRecord[] = [];
      snap.forEach((d) => list.push(d.data() as EquipmentAssetRecord));
      return list.sort((a, b) => a.id.localeCompare(b.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveEquipmentAsset(asset: EquipmentAssetRecord): Promise<EquipmentAssetRecord> {
    const id = sanitizeDocId(asset.id, 'bench');
    const path = `equipment_assets/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: EquipmentAssetRecord = {
      id,
      assetTag: String(asset.assetTag || id).slice(0, 64),
      name: String(asset.name || id).slice(0, 160),
      category: asset.category || 'Workstation',
      ...(asset.model ? { model: String(asset.model).slice(0, 120) } : {}),
      ...(asset.bay ? { bay: String(asset.bay).slice(0, 64) } : {}),
      ...(asset.rack ? { rack: String(asset.rack).slice(0, 64) } : {}),
      ...(asset.assignedStudent ? { assignedStudent: String(asset.assignedStudent).slice(0, 120) } : {}),
      ...(typeof asset.pduLoadKw === 'number'
        ? { pduLoadKw: Math.max(0, Math.min(100, Number(asset.pduLoadKw))) }
        : {}),
      ...(typeof asset.tempC === 'number'
        ? { tempC: Math.max(0, Math.min(120, Number(asset.tempC))) }
        : {}),
      ...(Array.isArray(asset.equipment)
        ? { equipment: asset.equipment.slice(0, 16).map((e) => String(e).slice(0, 80)) }
        : {}),
      status: asset.status,
      ...(typeof asset.healthPercent === 'number'
        ? { healthPercent: Math.max(0, Math.min(100, Math.round(asset.healthPercent))) }
        : {}),
      ...(asset.updatedBy ? { updatedBy: String(asset.updatedBy).slice(0, 128) } : {}),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'equipment_assets', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async listMaintenanceLogs(): Promise<MaintenanceLogRecord[]> {
    const path = 'maintenance_logs';
    try {
      const snap = await getDocs(collection(db, path));
      const list: MaintenanceLogRecord[] = [];
      snap.forEach((d) => list.push(d.data() as MaintenanceLogRecord));
      return list.sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt || 0).getTime() -
          new Date(a.updatedAt || a.createdAt || 0).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveMaintenanceLog(
    log: Omit<MaintenanceLogRecord, 'id'> & { id?: string }
  ): Promise<MaintenanceLogRecord> {
    const id = sanitizeDocId(
      log.id || `maint-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'maint'
    );
    const path = `maintenance_logs/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: MaintenanceLogRecord = {
      id,
      assetId: sanitizeDocId(log.assetId, 'bench'),
      ...(log.assetTag ? { assetTag: String(log.assetTag).slice(0, 64) } : {}),
      title: String(log.title || 'Maintenance Check').trim().slice(0, 200) || 'Maintenance Check',
      severity: log.severity,
      ...(log.technicianId ? { technicianId: String(log.technicianId).slice(0, 128) } : {}),
      status: log.status,
      ...(log.notes ? { notes: String(log.notes).slice(0, 500) } : {}),
      ...(typeof log.cost === 'number' && log.cost >= 0 ? { cost: log.cost } : {}),
      createdAt: (log.createdAt || now).slice(0, 64),
      ...(log.updatedBy ? { updatedBy: String(log.updatedBy).slice(0, 128) } : {}),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'maintenance_logs', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async listSparesInventory(): Promise<SpareInventoryItemRecord[]> {
    const path = 'spares_inventory';
    try {
      const snap = await getDocs(collection(db, path));
      const list: SpareInventoryItemRecord[] = [];
      snap.forEach((d) => list.push(d.data() as SpareInventoryItemRecord));
      return list.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveSpareInventoryItem(
    item: Omit<SpareInventoryItemRecord, 'updatedAt'> & { updatedAt?: string }
  ): Promise<SpareInventoryItemRecord> {
    const id = sanitizeDocId(item.id, 'spare');
    const path = `spares_inventory/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: SpareInventoryItemRecord = {
      id,
      sku: String(item.sku || id).slice(0, 64),
      name: String(item.name || 'Consumable Item').slice(0, 160),
      category: item.category || 'Hardware',
      ...(item.unitPrice ? { unitPrice: String(item.unitPrice).slice(0, 32) } : {}),
      quantity: Math.max(0, Math.min(100000, Math.round(item.quantity || 0))),
      ...(item.unitLabel ? { unitLabel: String(item.unitLabel).slice(0, 64) } : {}),
      ...(typeof item.lowStockTrigger === 'number'
        ? { lowStockTrigger: Math.max(0, Math.round(item.lowStockTrigger)) }
        : {}),
      ...(typeof item.autoReorder === 'boolean' ? { autoReorder: item.autoReorder } : {}),
      status: item.status,
      ...(item.updatedBy ? { updatedBy: String(item.updatedBy).slice(0, 128) } : {}),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'spares_inventory', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async listPurchaseOrders(): Promise<PurchaseOrderRecord[]> {
    const path = 'purchase_orders';
    try {
      const snap = await getDocs(collection(db, path));
      const list: PurchaseOrderRecord[] = [];
      snap.forEach((d) => list.push(d.data() as PurchaseOrderRecord));
      return list.sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async savePurchaseOrder(
    po: Omit<PurchaseOrderRecord, 'updatedAt'> & { updatedAt?: string }
  ): Promise<PurchaseOrderRecord> {
    const id = sanitizeDocId(po.id, 'po');
    const path = `purchase_orders/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: PurchaseOrderRecord = {
      id,
      poNumber: String(po.poNumber || id).slice(0, 64),
      supplier: String(po.supplier || 'Lab Logistics Supplier').slice(0, 160),
      totalUsd: Math.max(0, Number(po.totalUsd || 0)),
      status: po.status || 'draft',
      ...(po.lineItemsSummary ? { lineItemsSummary: String(po.lineItemsSummary).slice(0, 1000) } : {}),
      ...(po.createdBy ? { createdBy: String(po.createdBy).slice(0, 128) } : {}),
      ...(po.updatedBy ? { updatedBy: String(po.updatedBy).slice(0, 128) } : {}),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'purchase_orders', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  // --- Org Manager Portal: Tenants, Seats, Reports & Billing ---
  async listOrgTenants(): Promise<OrgTenantRecord[]> {
    const path = 'org_tenants';
    try {
      const snap = await getDocs(collection(db, path));
      const list: OrgTenantRecord[] = [];
      snap.forEach((d) => list.push(d.data() as OrgTenantRecord));
      return list.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listOrgSeatActions(): Promise<OrgSeatActionRecord[]> {
    const path = 'org_seat_actions';
    try {
      const snap = await getDocs(collection(db, path));
      const list: OrgSeatActionRecord[] = [];
      snap.forEach((d) => list.push(d.data() as OrgSeatActionRecord));
      return list.sort(
        (a, b) => new Date(b.syncedAt).getTime() - new Date(a.syncedAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async createOrgSeatAction(
    input: Omit<OrgSeatActionRecord, 'id' | 'syncedAt'> & { id?: string }
  ): Promise<OrgSeatActionRecord> {
    const id = sanitizeDocId(
      input.id || `seat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'seat'
    );
    const path = `org_seat_actions/${id}`;
    const payload: OrgSeatActionRecord = {
      id,
      ...(input.orgName ? { orgName: String(input.orgName).slice(0, 160) } : {}),
      memberId: sanitizeDocId(input.memberId, 'usr'),
      ...(input.memberName ? { memberName: String(input.memberName).slice(0, 120) } : {}),
      email: String(input.email || '').slice(0, 160),
      action: input.action === 'revoke' ? 'revoke' : 'invite',
      ...(input.roleLabel ? { roleLabel: String(input.roleLabel).slice(0, 80) } : {}),
      ...(input.enrolledTrack ? { enrolledTrack: String(input.enrolledTrack).slice(0, 80) } : {}),
      actorUid: sanitizeDocId(input.actorUid, 'org'),
      syncedAt: new Date().toISOString().slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'org_seat_actions', id), payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async listOrgReportData(): Promise<{
    members: StudentRosterSummary[];
    grades: GradeRecordItem[];
    quizAttempts: QuizAttemptRecord[];
    submissions: LabSubmissionRecord[];
    certificates: CertificateRecordItem[];
  }> {
    try {
      const usersQuery = query(
        collection(db, 'users'),
        where('role', 'in', ['student', 'lab_tech'])
      );
      const [usersSnap, gradesSnap, quizSnap, subsSnap, certsSnap] = await Promise.all([
        getDocs(usersQuery),
        getDocs(collection(db, 'grades')),
        getDocs(collection(db, 'quiz_attempts')),
        getDocs(collection(db, 'lab_submissions')),
        getDocs(collection(db, 'certificates')),
      ]);

      const members: StudentRosterSummary[] = [];
      usersSnap.forEach((d) => {
        const data = d.data();
        members.push({
          id: d.id,
          name: data.displayName || data.email || d.id,
          email: data.email || '',
          track: data.enrolledTrack || 'dual',
          certReadiness: typeof data.certReadiness === 'number' ? data.certReadiness : 0,
          completedLabs: typeof data.completedLabs === 'number' ? data.completedLabs : 0,
          totalLabs: typeof data.totalLabs === 'number' ? data.totalLabs : 28,
          orgName: data.orgName || undefined,
          status: (data.status as AccountStatus) || 'active',
          role: (data.role as UserRole | null) ?? 'student',
        });
      });

      const grades: GradeRecordItem[] = [];
      gradesSnap.forEach((d) => grades.push(d.data() as GradeRecordItem));

      const quizAttempts: QuizAttemptRecord[] = [];
      quizSnap.forEach((d) => quizAttempts.push(d.data() as QuizAttemptRecord));

      const submissions: LabSubmissionRecord[] = [];
      subsSnap.forEach((d) => submissions.push(d.data() as LabSubmissionRecord));

      const certificates: CertificateRecordItem[] = [];
      certsSnap.forEach((d) => certificates.push(d.data() as CertificateRecordItem));

      return {
        members: members.sort((a, b) => a.name.localeCompare(b.name)),
        grades,
        quizAttempts,
        submissions,
        certificates,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'org_reports');
    }
  },

  // --- Guardian / Sponsor Portal: Preferences, Links & Linked Student Dossiers ---
  async getGuardianPreference(guardianUid: string): Promise<GuardianPreferenceRecord | null> {
    const id = sanitizeDocId(guardianUid, 'guard');
    const path = `guardian_preferences/${id}`;
    try {
      const snap = await getDoc(doc(db, 'guardian_preferences', id));
      return snap.exists() ? (snap.data() as GuardianPreferenceRecord) : null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveGuardianPreference(pref: GuardianPreferenceRecord): Promise<GuardianPreferenceRecord> {
    const id = sanitizeDocId(pref.uid, 'guard');
    const path = `guardian_preferences/${id}`;
    const payload: GuardianPreferenceRecord = {
      uid: id,
      emailAlerts: Boolean(pref.emailAlerts),
      smsAlerts: Boolean(pref.smsAlerts),
      webhookAlerts: Boolean(pref.webhookAlerts),
      attFloor: Math.max(50, Math.min(95, Math.round(pref.attFloor || 70))),
      failThreshold: Math.max(1, Math.min(5, Math.round(pref.failThreshold || 2))),
      ...(pref.lastAction ? { lastAction: pref.lastAction } : {}),
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'guardian_preferences', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async listGuardianDossierData(
    guardianUid: string,
    linkedStudentIds: string[],
    allowedSections: string[]
  ): Promise<GuardianDossierStudent[]> {
    const uniqueIds = Array.from(new Set(linkedStudentIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];

    const allowAttendance = allowedSections.includes('attendance');
    const allowGrades = allowedSections.includes('grades');
    const allowCertificates = allowedSections.includes('certificates');

    try {
      const linksSnap = await getDocs(
        query(collection(db, 'guardian_links'), where('guardianId', '==', guardianUid))
      );
      const consentByStudent = new Map<string, 'granted' | 'pending' | 'revoked'>();
      linksSnap.forEach((d) => {
        const rec = d.data() as GuardianLinkRecord;
        consentByStudent.set(rec.studentId, rec.consentStatus);
      });

      const results = await Promise.all(
        uniqueIds.map(async (studentId) => {
          const [userSnap, attSnap, gradesSnap, subsSnap, certsSnap] = await Promise.all([
            getDoc(doc(db, 'users', studentId)).catch(() => null),
            allowAttendance
              ? getDocs(
                  query(collection(db, 'cohort_attendance'), where('studentId', '==', studentId))
                ).catch(() => null)
              : Promise.resolve(null),
            allowGrades
              ? getDocs(
                  query(collection(db, 'grades'), where('studentId', '==', studentId))
                ).catch(() => null)
              : Promise.resolve(null),
            allowGrades
              ? getDocs(
                  query(collection(db, 'lab_submissions'), where('studentId', '==', studentId))
                ).catch(() => null)
              : Promise.resolve(null),
            allowCertificates
              ? getDocs(
                  query(collection(db, 'certificates'), where('studentId', '==', studentId))
                ).catch(() => null)
              : Promise.resolve(null),
          ]);

          const userData = userSnap?.exists() ? userSnap.data() : null;
          const attendanceRecords: AttendanceRecord[] = [];
          attSnap?.forEach((d) => attendanceRecords.push(d.data() as AttendanceRecord));

          const grades: GradeRecordItem[] = [];
          gradesSnap?.forEach((d) => grades.push(d.data() as GradeRecordItem));

          const submissions: LabSubmissionRecord[] = [];
          subsSnap?.forEach((d) => submissions.push(d.data() as LabSubmissionRecord));

          const certificates: CertificateRecordItem[] = [];
          certsSnap?.forEach((d) => certificates.push(d.data() as CertificateRecordItem));

          const presentOrExcused = attendanceRecords.filter(
            (r) => r.status === 'present' || r.status === 'excused'
          ).length;
          const attendanceRate =
            attendanceRecords.length > 0
              ? Math.round((presentOrExcused / attendanceRecords.length) * 100)
              : null;

          return {
            id: studentId,
            name: userData?.displayName || userData?.email || studentId,
            email: userData?.email || '',
            track: userData?.enrolledTrack || 'dual',
            certReadiness: typeof userData?.certReadiness === 'number' ? userData.certReadiness : 0,
            completedLabs: typeof userData?.completedLabs === 'number' ? userData.completedLabs : 0,
            totalLabs: typeof userData?.totalLabs === 'number' ? userData.totalLabs : 28,
            consentStatus: consentByStudent.get(studentId) || 'granted',
            attendanceRate,
            attendanceRecords: attendanceRecords.sort((a, b) => b.date.localeCompare(a.date)),
            grades: grades.sort(
              (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
            ),
            submissions: submissions.sort(
              (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
            ),
            certificates,
          } satisfies GuardianDossierStudent;
        })
      );

      return results;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'guardian_dossier');
    }
  },

  // --- Learner Lesson Notes & Checkpoints ---
  async getLessonNote(uid: string, lessonId: string): Promise<LessonNoteRecord | null> {
    const id = sanitizeDocId(`${uid}_${lessonId}`, 'note');
    const path = `lesson_notes/${id}`;
    try {
      const snap = await getDoc(doc(db, 'lesson_notes', id));
      return snap.exists() ? (snap.data() as LessonNoteRecord) : null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveLessonNote(input: {
    uid: string;
    courseId: string;
    lessonId: string;
    text: string;
    completed?: boolean;
  }): Promise<LessonNoteRecord> {
    const cleanUid = sanitizeDocId(input.uid, 'usr');
    const id = sanitizeDocId(`${cleanUid}_${input.lessonId}`, 'note');
    const path = `lesson_notes/${id}`;
    const payload: LessonNoteRecord = {
      id,
      uid: cleanUid,
      courseId: String(input.courseId || 'course').slice(0, 128),
      lessonId: String(input.lessonId || 'lesson').slice(0, 128),
      text: String(input.text || '').slice(0, 4000),
      completed: Boolean(input.completed),
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'lesson_notes', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  // --- Public Cryptographic Certificate Lookup ---
  async verifyCertificatePublic(hashOrId: string): Promise<PublicVerifiedCert | null> {
    const cleaned = hashOrId.trim();
    if (!cleaned) return null;

    try {
      const res = await fetch(`/api/verify/${encodeURIComponent(cleaned)}`);
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          computedHash?: string;
          revoked?: boolean;
          valid?: boolean;
          reason?: string;
          certificate?: Record<string, unknown>;
        } | null;
        if (data?.certificate) {
          const c = data.certificate;
          const isRevoked =
            data.revoked === true || data.valid === false || c.status === 'REVOKED';
          return {
            id: String(c.id || cleaned),
            hash: String(c.hash || cleaned),
            studentName: String(c.studentName || 'Verified Candidate'),
            studentId: String(c.studentId || 'STU-VERIFIED'),
            trackTitle: String(c.trackTitle || 'Verified Credential'),
            certAuthority: String(
              c.certAuthority || 'NetMentor.AI Academic & Industrial Credentials Board'
            ),
            issuedDate: String(c.issuedDate || '2026-01-01'),
            status: isRevoked ? 'REVOKED' : 'AUTHENTIC',
            revocationReason:
              typeof c.revocationReason === 'string'
                ? c.revocationReason
                : typeof data.reason === 'string'
                ? data.reason
                : undefined,
            merkleRoot: String(c.merkleRoot || '0x0000'),
            passScore: String(c.passScore || 'Verified'),
            skillsVerified: Array.isArray(c.skillsVerified)
              ? (c.skillsVerified as string[])
              : [],
            computedHmac: data.computedHash,
          };
        }
      }
    } catch {
      // Fallback to direct Firestore get below
    }

    if (/^[a-zA-Z0-9_-]{1,128}$/.test(cleaned)) {
      try {
        const snap = await getDoc(doc(db, 'certificates', cleaned));
        if (snap.exists()) {
          const raw = snap.data() as Record<string, unknown>;
          return {
            id: String(raw.id || cleaned),
            hash: String(raw.hash || cleaned),
            studentName: String(raw.studentName || 'Verified Candidate'),
            studentId: String(raw.studentId || 'STU-VERIFIED'),
            trackTitle: String(raw.trackTitle || 'Verified Credential'),
            certAuthority: String(
              raw.certAuthority || 'NetMentor.AI Academic & Industrial Credentials Board'
            ),
            issuedDate: String(raw.issuedDate || '2026-01-01'),
            status: raw.status === 'REVOKED' ? 'REVOKED' : 'AUTHENTIC',
            revocationReason:
              typeof raw.revocationReason === 'string' ? raw.revocationReason : undefined,
            merkleRoot: String(raw.merkleRoot || '0x0000'),
            passScore: String(raw.passScore || 'Verified'),
            skillsVerified: Array.isArray(raw.skillsVerified)
              ? (raw.skillsVerified as string[])
              : [],
          };
        }
      } catch {
        // Non-fatal public lookup miss
      }
    }

    return null;
  },

  // --- Phase 2: Published Authored Labs, Live Real-Time Listeners, Bilingual Catalog & Notifications ---
  async listPublishedAuthoredLabs(): Promise<AuthoredLabRecord[]> {
    const path = 'authored_labs';
    try {
      const snap = await getDocs(
        query(collection(db, path), where('status', '==', 'published'))
      );
      const list: AuthoredLabRecord[] = [];
      snap.forEach((d) => list.push(d.data() as AuthoredLabRecord));
      return list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  subscribePublishedAuthoredLabs(
    onData: (labs: AuthoredLabRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'authored_labs';
    const q = query(collection(db, path), where('status', '==', 'published'));
    return onSnapshot(
      q,
      (snap) => {
        const list: AuthoredLabRecord[] = [];
        snap.forEach((d) => list.push(d.data() as AuthoredLabRecord));
        onData(
          list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        );
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async listCatalogCourses(includeUnpublished = false): Promise<CatalogCourseRecord[]> {
    const path = 'catalog_courses';
    try {
      const q = includeUnpublished
        ? collection(db, path)
        : query(collection(db, path), where('published', '==', true));
      const snap = await getDocs(q);
      const list: CatalogCourseRecord[] = [];
      snap.forEach((d) => list.push(d.data() as CatalogCourseRecord));
      return list.sort((a, b) => (b.enrolledStudents || 0) - (a.enrolledStudents || 0));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async getCatalogCourseBySlug(slug: string): Promise<CatalogCourseRecord | null> {
    const path = 'catalog_courses';
    try {
      const snap = await getDocs(
        query(collection(db, path), where('slug', '==', slug))
      );
      if (!snap.empty) {
        return snap.docs[0].data() as CatalogCourseRecord;
      }
      return DEFAULT_BILINGUAL_CATALOG_COURSES.find((c) => c.slug === slug) || null;
    } catch {
      return DEFAULT_BILINGUAL_CATALOG_COURSES.find((c) => c.slug === slug) || null;
    }
  },

  async saveCatalogCourse(
    course: Omit<CatalogCourseRecord, 'updatedAt'> & { updatedAt?: string }
  ): Promise<CatalogCourseRecord> {
    const id = sanitizeDocId(course.id, 'course');
    const path = `catalog_courses/${id}`;
    const payload: CatalogCourseRecord = {
      id,
      slug: String(course.slug || id).slice(0, 160),
      domain: course.domain || 'Networking',
      cert: String(course.cert || 'Cisco CCNA').slice(0, 120),
      level: course.level || 'Intermediate',
      ...(course.durationEn ? { durationEn: String(course.durationEn).slice(0, 64) } : {}),
      ...(course.durationFr ? { durationFr: String(course.durationFr).slice(0, 64) } : {}),
      ...(typeof course.labsCount === 'number'
        ? { labsCount: Math.max(0, Math.min(500, Math.round(course.labsCount))) }
        : {}),
      ...(typeof course.enrolledStudents === 'number'
        ? { enrolledStudents: Math.max(0, Math.round(course.enrolledStudents)) }
        : {}),
      ...(typeof course.rating === 'number'
        ? { rating: Math.max(0, Math.min(5, Number(course.rating))) }
        : {}),
      ...(course.price ? { price: String(course.price).slice(0, 64) } : {}),
      titleEn: String(course.titleEn || id).slice(0, 200),
      ...(course.titleFr ? { titleFr: String(course.titleFr).slice(0, 200) } : {}),
      descriptionEn: String(course.descriptionEn || '').slice(0, 1000) || 'Course description',
      ...(course.descriptionFr
        ? { descriptionFr: String(course.descriptionFr).slice(0, 1000) }
        : {}),
      ...(Array.isArray(course.objectivesEn)
        ? { objectivesEn: course.objectivesEn.slice(0, 16).map((o) => String(o).slice(0, 200)) }
        : {}),
      ...(Array.isArray(course.objectivesFr)
        ? { objectivesFr: course.objectivesFr.slice(0, 16).map((o) => String(o).slice(0, 200)) }
        : {}),
      ...(Array.isArray(course.syllabusModules)
        ? { syllabusModules: course.syllabusModules.slice(0, 12) }
        : {}),
      ...(Array.isArray(course.linkedLabIds)
        ? { linkedLabIds: course.linkedLabIds.slice(0, 24).map((l) => sanitizeDocId(l, 'lab')) }
        : {}),
      published: Boolean(course.published),
      ...(course.updatedBy ? { updatedBy: String(course.updatedBy).slice(0, 128) } : {}),
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'catalog_courses', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async createUserNotification(
    input: Omit<UserNotificationRecord, 'id' | 'read' | 'createdAt'> & {
      id?: string;
      read?: boolean;
      createdAt?: string;
    }
  ): Promise<UserNotificationRecord> {
    const id = sanitizeDocId(
      input.id || `notif_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      'notif'
    );
    const path = `notifications/${id}`;
    const payload: UserNotificationRecord = {
      id,
      recipientUid: sanitizeDocId(input.recipientUid, 'usr'),
      ...(input.recipientRole ? { recipientRole: String(input.recipientRole).slice(0, 32) } : {}),
      category: input.category,
      titleEn: String(input.titleEn || 'Notification').slice(0, 160),
      ...(input.titleFr ? { titleFr: String(input.titleFr).slice(0, 160) } : {}),
      bodyEn: String(input.bodyEn || '').slice(0, 500) || 'Update available.',
      ...(input.bodyFr ? { bodyFr: String(input.bodyFr).slice(0, 500) } : {}),
      ...(input.targetPath ? { targetPath: String(input.targetPath).slice(0, 160) } : {}),
      read: Boolean(input.read),
      createdBy: sanitizeDocId(input.createdBy, 'usr'),
      createdAt: (input.createdAt || new Date().toISOString()).slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'notifications', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  subscribeUserNotifications(
    uid: string,
    onData: (items: UserNotificationRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const cleanUid = sanitizeDocId(uid, 'usr');
    const path = 'notifications';
    const q = query(collection(db, path), where('recipientUid', '==', cleanUid));
    return onSnapshot(
      q,
      (snap) => {
        const list: UserNotificationRecord[] = [];
        snap.forEach((d) => list.push(d.data() as UserNotificationRecord));
        onData(
          list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        );
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async markNotificationRead(notifId: string, read = true): Promise<void> {
    const id = sanitizeDocId(notifId, 'notif');
    const path = `notifications/${id}`;
    try {
      await updateDoc(doc(db, 'notifications', id), { read: Boolean(read) });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async markAllNotificationsRead(items: UserNotificationRecord[]): Promise<void> {
    const unread = items.filter((n) => !n.read);
    await Promise.all(unread.map((n) => this.markNotificationRead(n.id, true)));
  },

  subscribeUserLabSubmissions(
    studentId: string,
    onData: (list: LabSubmissionRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'lab_submissions';
    const q = query(collection(db, path), where('studentId', '==', studentId));
    return onSnapshot(
      q,
      (snap) => {
        const list: LabSubmissionRecord[] = [];
        snap.forEach((d) => list.push(d.data() as LabSubmissionRecord));
        onData(
          list.sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
        );
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeUserGrades(
    studentId: string,
    onData: (list: GradeRecordItem[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'grades';
    const q = query(collection(db, path), where('studentId', '==', studentId));
    return onSnapshot(
      q,
      (snap) => {
        const list: GradeRecordItem[] = [];
        snap.forEach((d) => list.push(d.data() as GradeRecordItem));
        onData(
          list.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
        );
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeUserCertificates(
    studentId: string,
    onData: (list: CertificateRecordItem[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'certificates';
    const q = query(collection(db, path), where('studentId', '==', studentId));
    return onSnapshot(
      q,
      (snap) => {
        const list: CertificateRecordItem[] = [];
        snap.forEach((d) => list.push(d.data() as CertificateRecordItem));
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeAllLabSubmissions(
    onData: (list: LabSubmissionRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'lab_submissions';
    return onSnapshot(
      collection(db, path),
      (snap) => {
        const list: LabSubmissionRecord[] = [];
        snap.forEach((d) => list.push(d.data() as LabSubmissionRecord));
        onData(
          list.sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
        );
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeAiEscalations(
    studentId: string | null,
    onData: (list: AiEscalationRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'ai_escalations';
    const q = studentId
      ? query(collection(db, path), where('studentId', '==', studentId))
      : collection(db, path);
    return onSnapshot(
      q,
      (snap) => {
        const list: AiEscalationRecord[] = [];
        snap.forEach((d) => list.push(d.data() as AiEscalationRecord));
        onData(list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeEquipmentAssets(
    onData: (list: EquipmentAssetRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'equipment_assets';
    return onSnapshot(
      collection(db, path),
      (snap) => {
        const list: EquipmentAssetRecord[] = [];
        snap.forEach((d) => list.push(d.data() as EquipmentAssetRecord));
        onData(list.sort((a, b) => a.id.localeCompare(b.id)));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeMaintenanceLogs(
    onData: (list: MaintenanceLogRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'maintenance_logs';
    return onSnapshot(
      collection(db, path),
      (snap) => {
        const list: MaintenanceLogRecord[] = [];
        snap.forEach((d) => list.push(d.data() as MaintenanceLogRecord));
        onData(
          list.sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt || 0).getTime() -
              new Date(a.updatedAt || a.createdAt || 0).getTime()
          )
        );
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  // --- Phase 3: Cohorts CRUD & Live Subscriptions ---
  async listCohorts(): Promise<CohortRecord[]> {
    const path = 'cohorts';
    try {
      const snap = await getDocs(collection(db, path));
      const list: CohortRecord[] = [];
      snap.forEach((d) => list.push(d.data() as CohortRecord));
      return list.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  subscribeCohorts(
    onData: (cohorts: CohortRecord[]) => void,
    onError?: (err: Error) => void
  ): () => void {
    const path = 'cohorts';
    return onSnapshot(
      collection(db, path),
      (snap) => {
        const list: CohortRecord[] = [];
        snap.forEach((d) => list.push(d.data() as CohortRecord));
        onData(
          list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        );
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async saveCohort(
    cohort: Omit<CohortRecord, 'id' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      createdAt?: string;
      updatedAt?: string;
    }
  ): Promise<CohortRecord> {
    const id = sanitizeDocId(
      cohort.id || `coh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'coh'
    );
    const path = `cohorts/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: CohortRecord = {
      id,
      name: String(cohort.name || 'Training Cohort').trim().slice(0, 160) || 'Training Cohort',
      code: String(cohort.code || id).trim().slice(0, 64) || id,
      track: cohort.track === 'networking' || cohort.track === 'maintenance' ? cohort.track : 'dual',
      instructorId: sanitizeDocId(cohort.instructorId, 'inst'),
      ...(cohort.instructorName ? { instructorName: String(cohort.instructorName).slice(0, 120) } : {}),
      ...(cohort.orgName ? { orgName: String(cohort.orgName).slice(0, 160) } : {}),
      studentIds: Array.from(
        new Set((cohort.studentIds || []).map((s) => sanitizeDocId(s, 'usr')))
      ).slice(0, 100),
      ...(cohort.targetCert ? { targetCert: String(cohort.targetCert).slice(0, 120) } : {}),
      status: cohort.status || 'active',
      ...(cohort.startDate ? { startDate: String(cohort.startDate).slice(0, 32) } : {}),
      ...(cohort.endDate ? { endDate: String(cohort.endDate).slice(0, 32) } : {}),
      createdAt: (cohort.createdAt || now).slice(0, 64),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'cohorts', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteCohort(cohortId: string): Promise<void> {
    const id = sanitizeDocId(cohortId, 'coh');
    const path = `cohorts/${id}`;
    try {
      await deleteDoc(doc(db, 'cohorts', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async assignStudentCohort(studentId: string, cohortId: string, add: boolean): Promise<void> {
    const cId = sanitizeDocId(cohortId, 'coh');
    const sId = sanitizeDocId(studentId, 'usr');
    const path = `cohorts/${cId}`;
    try {
      const snap = await getDoc(doc(db, 'cohorts', cId));
      if (!snap.exists()) return;
      const existing = snap.data() as CohortRecord;
      const nextIds = add
        ? Array.from(new Set([...(existing.studentIds || []), sId])).slice(0, 100)
        : (existing.studentIds || []).filter((id) => id !== sId);
      await setDoc(
        doc(db, 'cohorts', cId),
        { ...existing, studentIds: nextIds, updatedAt: new Date().toISOString().slice(0, 64) },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  // --- Phase 4: Guardian Links, Org Invites & Invoices, Lab Reservations ---
  async listStudentGuardianLinks(studentId: string): Promise<GuardianLinkRecord[]> {
    const uid = sanitizeDocId(studentId, 'usr');
    const path = 'guardian_links';
    try {
      const q = query(collection(db, path), where('studentId', '==', uid));
      const snap = await getDocs(q);
      const list: GuardianLinkRecord[] = [];
      snap.forEach((d) => list.push(d.data() as GuardianLinkRecord));
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listOrgInvites(): Promise<OrgInviteRecord[]> {
    const path = 'org_invites';
    try {
      const snap = await getDocs(collection(db, path));
      const list: OrgInviteRecord[] = [];
      snap.forEach((d) => list.push(d.data() as OrgInviteRecord));
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async listPendingInvitesForEmail(email: string): Promise<OrgInviteRecord[]> {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) return [];
    const path = 'org_invites';
    try {
      const q = query(collection(db, path), where('email', '==', cleanEmail));
      const snap = await getDocs(q);
      const list: OrgInviteRecord[] = [];
      snap.forEach((d) => {
        const rec = d.data() as OrgInviteRecord;
        if (rec.status === 'pending') list.push(rec);
      });
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveOrgInvite(
    invite: Omit<OrgInviteRecord, 'id' | 'createdAt' | 'updatedAt' | 'status'> & {
      id?: string;
      status?: OrgInviteRecord['status'];
    }
  ): Promise<OrgInviteRecord> {
    const id = sanitizeDocId(
      invite.id || `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'inv'
    );
    const path = `org_invites/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: OrgInviteRecord = {
      id,
      ...(invite.tenantId ? { tenantId: sanitizeDocId(invite.tenantId, 'ten') } : {}),
      orgName: String(invite.orgName || 'Enterprise Workforce').slice(0, 160),
      email: String(invite.email || '').trim().toLowerCase().slice(0, 160),
      ...(invite.memberName ? { memberName: String(invite.memberName).slice(0, 120) } : {}),
      ...(invite.roleLabel ? { roleLabel: String(invite.roleLabel).slice(0, 80) } : {}),
      ...(invite.enrolledTrack ? { enrolledTrack: invite.enrolledTrack } : {}),
      ...(invite.cohortId ? { cohortId: sanitizeDocId(invite.cohortId, 'coh') } : {}),
      status: invite.status || 'pending',
      invitedByUid: sanitizeDocId(invite.invitedByUid, 'org'),
      expiresAt: String(invite.expiresAt || new Date(Date.now() + 14 * 86_400_000).toISOString()).slice(0, 64),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'org_invites', id), payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async updateOrgInviteStatus(
    invite: OrgInviteRecord,
    nextStatus: 'pending' | 'revoked' | 'expired'
  ): Promise<OrgInviteRecord> {
    const id = sanitizeDocId(invite.id, 'inv');
    const path = `org_invites/${id}`;
    const updated: OrgInviteRecord = {
      ...invite,
      id,
      status: nextStatus,
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'org_invites', id), updated, { merge: true });
      return updated;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async listOrgInvoices(): Promise<OrgInvoiceRecord[]> {
    const path = 'org_invoices';
    try {
      const snap = await getDocs(collection(db, path));
      const list: OrgInvoiceRecord[] = [];
      snap.forEach((d) => list.push(d.data() as OrgInvoiceRecord));
      return list.sort((a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveOrgInvoice(
    invoice: Omit<OrgInvoiceRecord, 'id' | 'issuedAt'> & { id?: string; issuedAt?: string }
  ): Promise<OrgInvoiceRecord> {
    const id = sanitizeDocId(
      invoice.id || `inv_bill_${Date.now().toString(36)}`,
      'bill'
    );
    const path = `org_invoices/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: OrgInvoiceRecord = {
      id,
      invoiceNumber: String(invoice.invoiceNumber || `INV-${Date.now().toString().slice(-6)}`).slice(0, 64),
      ...(invoice.tenantId ? { tenantId: sanitizeDocId(invoice.tenantId, 'ten') } : {}),
      orgName: String(invoice.orgName || 'Enterprise Workforce').slice(0, 160),
      billingPeriod: String(invoice.billingPeriod || now.slice(0, 7)).slice(0, 32),
      seatsBilled: Math.max(0, Math.round(Number(invoice.seatsBilled || 0))),
      ...(typeof invoice.unitRateUsd === 'number' ? { unitRateUsd: invoice.unitRateUsd } : {}),
      totalUsd: Math.max(0, Number(invoice.totalUsd || 0)),
      status: invoice.status || 'issued',
      ...(Array.isArray(invoice.lineItems) ? { lineItems: invoice.lineItems.slice(0, 20) } : {}),
      issuedAt: (invoice.issuedAt || now).slice(0, 64),
      ...(invoice.dueDate ? { dueDate: String(invoice.dueDate).slice(0, 64) } : {}),
      ...(invoice.updatedBy ? { updatedBy: String(invoice.updatedBy).slice(0, 128) } : {}),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'org_invoices', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async listLabReservations(): Promise<LabReservationRecord[]> {
    const path = 'lab_reservations';
    try {
      const snap = await getDocs(collection(db, path));
      const list: LabReservationRecord[] = [];
      snap.forEach((d) => list.push(d.data() as LabReservationRecord));
      return list.sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveLabReservation(
    res: Omit<LabReservationRecord, 'id' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      createdAt?: string;
    }
  ): Promise<LabReservationRecord> {
    const id = sanitizeDocId(
      res.id || `res-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      'res'
    );
    const path = `lab_reservations/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: LabReservationRecord = {
      id,
      assetId: sanitizeDocId(res.assetId, 'asset'),
      assetTag: String(res.assetTag || 'BENCH').slice(0, 64),
      bay: String(res.bay || 'Bay-01').slice(0, 64),
      ...(res.cohortId ? { cohortId: sanitizeDocId(res.cohortId, 'coh') } : {}),
      ...(res.cohortName ? { cohortName: String(res.cohortName).slice(0, 160) } : {}),
      reservedByUid: sanitizeDocId(res.reservedByUid, 'tech'),
      reservedByName: String(res.reservedByName || 'Lab Technician').slice(0, 120),
      purpose: String(res.purpose || 'Hardware Practicum').slice(0, 200),
      startIso: String(res.startIso).slice(0, 64),
      endIso: String(res.endIso).slice(0, 64),
      status: res.status || 'scheduled',
      createdAt: (res.createdAt || now).slice(0, 64),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'lab_reservations', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteLabReservation(reservationId: string): Promise<void> {
    const id = sanitizeDocId(reservationId, 'res');
    const path = `lab_reservations/${id}`;
    try {
      await deleteDoc(doc(db, 'lab_reservations', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  // --- Phase 5: Adaptive Study Plans, SM-2 Flashcards, Live QR Attendance, Early-Warning & Public Portfolios ---
  async listStudyPlans(userId: string): Promise<StudyPlanRecord[]> {
    const uid = sanitizeDocId(userId, 'usr');
    const path = 'study_plans';
    try {
      const snap = await getDocs(query(collection(db, path), where('userId', '==', uid)));
      const list: StudyPlanRecord[] = [];
      snap.forEach((d) => list.push(d.data() as StudyPlanRecord));
      return list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveStudyPlan(plan: StudyPlanRecord): Promise<StudyPlanRecord> {
    const id = sanitizeDocId(plan.id, 'plan');
    const path = `study_plans/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const cleanedSteps = (plan.steps || []).slice(0, 14).map((s) => {
      const stepObj = {
        id: String(s.id || 'step-1').slice(0, 64),
        dayNumber: Math.max(1, Math.min(30, Math.round(Number(s.dayNumber || 1)))),
        domain: String(s.domain || 'Core Skills').slice(0, 140),
        titleEn: String(s.titleEn || 'Study Task').slice(0, 180),
        titleFr: String(s.titleFr || s.titleEn || 'Tâche').slice(0, 180),
        actionType: s.actionType || 'cli_lab',
        targetId: String(s.targetId || 'lab-vlan-trunking-01').slice(0, 128),
        estimatedMinutes: Math.max(5, Math.min(240, Math.round(Number(s.estimatedMinutes || 25)))),
        completed: Boolean(s.completed),
        rationaleEn: String(s.rationaleEn || '').slice(0, 320),
        rationaleFr: String(s.rationaleFr || '').slice(0, 320),
        ...(s.scheduledDate ? { scheduledDate: String(s.scheduledDate).slice(0, 32) } : {}),
        ...(s.completed && s.completedAt ? { completedAt: String(s.completedAt).slice(0, 64) } : {}),
      };
      return stepObj;
    });

    const payload: StudyPlanRecord = {
      id,
      userId: sanitizeDocId(plan.userId, 'usr'),
      targetCert: String(plan.targetCert || 'Cisco CCNA 200-301').slice(0, 120),
      track: plan.track === 'maintenance' || plan.track === 'networking' ? plan.track : 'dual',
      weakestDomains: (plan.weakestDomains || []).slice(0, 8).map((s) => String(s).slice(0, 80)),
      summaryEn: String(plan.summaryEn || '').slice(0, 800),
      summaryFr: String(plan.summaryFr || '').slice(0, 800),
      steps: cleanedSteps,
      ...(plan.primaryMilestoneId
        ? { primaryMilestoneId: String(plan.primaryMilestoneId).slice(0, 128) }
        : {}),
      ...(plan.primaryMilestoneDate
        ? { primaryMilestoneDate: String(plan.primaryMilestoneDate).slice(0, 32) }
        : {}),
      ...(typeof plan.dailyGoalMinutes === 'number'
        ? { dailyGoalMinutes: Math.max(0, Math.min(600, Math.round(plan.dailyGoalMinutes))) }
        : {}),
      ...(typeof plan.completedMinutesToday === 'number'
        ? {
            completedMinutesToday: Math.max(
              0,
              Math.min(600, Math.round(plan.completedMinutesToday))
            ),
          }
        : {}),
      ...(plan.lastCalculatedDate
        ? { lastCalculatedDate: String(plan.lastCalculatedDate).slice(0, 32) }
        : {}),
      ...(plan.pacingStatus ? { pacingStatus: plan.pacingStatus } : {}),
      createdAt: (plan.createdAt || now).slice(0, 64),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'study_plans', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async toggleStudyPlanStep(
    plan: StudyPlanRecord,
    stepId: string,
    completed: boolean,
    pacingOverrides?: Pick<
      StudyPlanRecord,
      'dailyGoalMinutes' | 'completedMinutesToday' | 'lastCalculatedDate' | 'pacingStatus'
    >
  ): Promise<StudyPlanRecord> {
    const nowIso = new Date().toISOString().slice(0, 64);
    const updated: StudyPlanRecord = {
      ...plan,
      ...pacingOverrides,
      steps: plan.steps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              completed,
              completedAt: completed ? nowIso : undefined,
            }
          : s
      ),
      updatedAt: nowIso,
    };
    return this.saveStudyPlan(updated);
  },

  async listStudyMilestones(userId: string): Promise<StudyMilestoneRecord[]> {
    const uid = sanitizeDocId(userId, 'usr');
    const path = 'study_milestones';
    try {
      const snap = await getDocs(query(collection(db, path), where('userId', '==', uid)));
      const list: StudyMilestoneRecord[] = [];
      snap.forEach((d) => list.push(d.data() as StudyMilestoneRecord));
      return list.sort((a, b) => a.targetDate.localeCompare(b.targetDate));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveStudyMilestone(
    milestone: Omit<StudyMilestoneRecord, 'id' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      createdAt?: string;
      updatedAt?: string;
    }
  ): Promise<StudyMilestoneRecord> {
    const id = sanitizeDocId(
      milestone.id || `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      'ms'
    );
    const path = `study_milestones/${id}`;
    const now = new Date().toISOString().slice(0, 64);
    const payload: StudyMilestoneRecord = {
      id,
      userId: sanitizeDocId(milestone.userId, 'usr'),
      titleEn: String(milestone.titleEn || 'Certification Target').trim().slice(0, 160) || 'Certification Target',
      titleFr: String(milestone.titleFr || milestone.titleEn || 'Objectif Certification').trim().slice(0, 160),
      targetCert: String(milestone.targetCert || 'Cisco CCNA 200-301').trim().slice(0, 120) || 'Cisco CCNA 200-301',
      track: milestone.track === 'networking' || milestone.track === 'maintenance' ? milestone.track : 'dual',
      targetDate: String(milestone.targetDate || now.slice(0, 10)).slice(0, 32),
      targetReadiness: Math.max(50, Math.min(100, Math.round(Number(milestone.targetReadiness || 80)))),
      status: milestone.status === 'achieved' || milestone.status === 'archived' ? milestone.status : 'active',
      source: milestone.source === 'cohort' ? 'cohort' : 'learner',
      ...(milestone.cohortId ? { cohortId: String(milestone.cohortId).slice(0, 128) } : {}),
      createdAt: (milestone.createdAt || now).slice(0, 64),
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'study_milestones', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteStudyMilestone(milestoneId: string): Promise<void> {
    const id = sanitizeDocId(milestoneId, 'ms');
    const path = `study_milestones/${id}`;
    try {
      await deleteDoc(doc(db, 'study_milestones', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async listFlashcards(userId: string): Promise<FlashcardRecord[]> {
    const uid = sanitizeDocId(userId, 'usr');
    const path = 'flashcards';
    try {
      const snap = await getDocs(query(collection(db, path), where('userId', '==', uid)));
      const list: FlashcardRecord[] = [];
      snap.forEach((d) => list.push(d.data() as FlashcardRecord));
      return list.sort((a, b) => new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveFlashcardBatch(cards: FlashcardRecord[]): Promise<FlashcardRecord[]> {
    const now = new Date().toISOString().slice(0, 64);
    const saved: FlashcardRecord[] = [];
    for (const card of cards.slice(0, 20)) {
      const id = sanitizeDocId(card.id, 'fc');
      const path = `flashcards/${id}`;
      const payload: FlashcardRecord = {
        ...card,
        id,
        userId: sanitizeDocId(card.userId, 'usr'),
        domain: String(card.domain || 'Core Engineering').slice(0, 160),
        frontEn: String(card.frontEn || '').slice(0, 600),
        frontFr: String(card.frontFr || card.frontEn || '').slice(0, 600),
        backEn: String(card.backEn || '').slice(0, 1200),
        backFr: String(card.backFr || card.backEn || '').slice(0, 1200),
        ...(card.hintEn ? { hintEn: String(card.hintEn).slice(0, 300) } : {}),
        ...(card.hintFr ? { hintFr: String(card.hintFr).slice(0, 300) } : {}),
        intervalDays: Math.max(0, Math.min(3650, Number(card.intervalDays || 0))),
        easeFactor: Math.max(1.2, Math.min(4.0, Number(card.easeFactor || 2.5))),
        repetitions: Math.max(0, Math.min(500, Math.round(card.repetitions || 0))),
        nextReviewAt: (card.nextReviewAt || now).slice(0, 64),
        reviewCount: Math.max(0, Math.round(card.reviewCount || 0)),
        createdAt: (card.createdAt || now).slice(0, 64),
        updatedAt: now,
      };
      try {
        await setDoc(doc(db, 'flashcards', id), payload, { merge: true });
        saved.push(payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
    return saved;
  },

  async updateFlashcardSm2(card: FlashcardRecord, quality: Sm2Quality): Promise<FlashcardRecord> {
    const next = computeSm2NextState(card, quality);
    const updated: FlashcardRecord = {
      ...card,
      ...next,
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    const path = `flashcards/${card.id}`;
    try {
      await setDoc(doc(db, 'flashcards', card.id), updated, { merge: true });
      return updated;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async listAttendanceSessions(): Promise<AttendanceSessionRecord[]> {
    const path = 'attendance_sessions';
    try {
      const snap = await getDocs(collection(db, path));
      const list: AttendanceSessionRecord[] = [];
      snap.forEach((d) => list.push(d.data() as AttendanceSessionRecord));
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async saveAttendanceSession(
    input: Partial<AttendanceSessionRecord> & {
      cohortId: string;
      hostUid: string;
      hostName: string;
      hostRole: string;
    }
  ): Promise<AttendanceSessionRecord> {
    const id = sanitizeDocId(
      input.id || `atts_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      'atts'
    );
    const path = `attendance_sessions/${id}`;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString().slice(0, 64);
    const durationMinutes = Math.max(5, Math.min(480, Math.round(input.durationMinutes || 30)));
    const payload: AttendanceSessionRecord = {
      id,
      cohortId: String(input.cohortId || 'CCNA-2026-ALPHA').slice(0, 128),
      ...(input.cohortCode ? { cohortCode: String(input.cohortCode).slice(0, 64) } : {}),
      ...(input.cohortName ? { cohortName: String(input.cohortName).slice(0, 160) } : {}),
      hostUid: sanitizeDocId(input.hostUid, 'host'),
      hostName: String(input.hostName || 'Instructor').slice(0, 120),
      hostRole: String(input.hostRole || 'instructor').slice(0, 32),
      ...(input.bay ? { bay: String(input.bay).slice(0, 64) } : {}),
      ...(input.reservationId ? { reservationId: String(input.reservationId).slice(0, 128) } : {}),
      code: String(input.code || generateSessionCode()).toUpperCase().slice(0, 16),
      active: input.active !== false,
      durationMinutes,
      checkInCount: Math.max(0, Math.round(input.checkInCount || 0)),
      expiresAt: (
        input.expiresAt || new Date(nowMs + durationMinutes * 60_000).toISOString()
      ).slice(0, 64),
      createdAt: (input.createdAt || nowIso).slice(0, 64),
      updatedAt: nowIso,
    };
    try {
      await setDoc(doc(db, 'attendance_sessions', id), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async closeAttendanceSession(session: AttendanceSessionRecord): Promise<AttendanceSessionRecord> {
    const id = sanitizeDocId(session.id, 'atts');
    const path = `attendance_sessions/${id}`;
    const updated: AttendanceSessionRecord = {
      ...session,
      active: false,
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'attendance_sessions', id), updated, { merge: true });
      return updated;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async findSessionByCode(codeOrId: string): Promise<AttendanceSessionRecord | null> {
    const cleaned = String(codeOrId || '').trim();
    if (!cleaned) return null;
    try {
      const upper = cleaned.toUpperCase();
      const byCode = await getDocs(
        query(collection(db, 'attendance_sessions'), where('code', '==', upper))
      );
      if (!byCode.empty) {
        const active = byCode.docs
          .map((d) => d.data() as AttendanceSessionRecord)
          .find((s) => s.active && new Date(s.expiresAt).getTime() > Date.now());
        if (active) return active;
        return byCode.docs[0].data() as AttendanceSessionRecord;
      }
      if (/^[a-zA-Z0-9_-]{3,128}$/.test(cleaned)) {
        const byId = await getDoc(doc(db, 'attendance_sessions', cleaned));
        if (byId.exists()) return byId.data() as AttendanceSessionRecord;
      }
      return null;
    } catch {
      return null;
    }
  },

  async submitStudentQrCheckIn(input: {
    codeOrSessionId: string;
    studentId: string;
    studentName: string;
  }): Promise<{ record: AttendanceRecord; session: AttendanceSessionRecord }> {
    const session = await this.findSessionByCode(input.codeOrSessionId);
    if (!session || !session.active) {
      throw new Error('No active QR attendance session found for that code.');
    }
    const nowMs = Date.now();
    if (new Date(session.expiresAt).getTime() <= nowMs) {
      throw new Error('This check-in session has expired.');
    }

    const dateStr = new Date(nowMs).toISOString().slice(0, 10);
    const attId = sanitizeDocId(`${session.cohortId}_${input.studentId}_${dateStr}`, 'att');
    const lateCutoffMs = new Date(session.createdAt).getTime() + 15 * 60_000;
    const status: 'present' | 'late' = nowMs > lateCutoffMs ? 'late' : 'present';

    const record: AttendanceRecord = {
      id: attId,
      studentId: sanitizeDocId(input.studentId, 'stu'),
      studentName: String(input.studentName || input.studentId).slice(0, 120),
      cohortId: String(session.cohortId).slice(0, 128),
      date: dateStr,
      status,
      checkInMethod: 'qr_scanner',
      sessionId: session.id,
    };

    try {
      await setDoc(doc(db, 'cohort_attendance', attId), record);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `cohort_attendance/${attId}`);
    }

    const nowIso = new Date(nowMs).toISOString().slice(0, 64);
    try {
      await updateDoc(doc(db, 'attendance_sessions', session.id), {
        checkInCount: (session.checkInCount || 0) + 1,
        updatedAt: nowIso,
      });
    } catch {
      // Non-fatal if counter increment conflicts
    }

    return {
      record,
      session: {
        ...session,
        checkInCount: (session.checkInCount || 0) + 1,
        updatedAt: nowIso,
      },
    };
  },

  async listAlertDispatches(guardianId?: string): Promise<AlertDispatchRecord[]> {
    const path = 'alert_dispatches';
    try {
      const q = guardianId
        ? query(collection(db, path), where('guardianId', '==', guardianId))
        : collection(db, path);
      const snap = await getDocs(q);
      const list: AlertDispatchRecord[] = [];
      snap.forEach((d) => list.push(d.data() as AlertDispatchRecord));
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  async createAlertDispatch(record: AlertDispatchRecord): Promise<AlertDispatchRecord> {
    const id = sanitizeDocId(record.id, 'disp');
    const path = `alert_dispatches/${id}`;
    const payload: AlertDispatchRecord = {
      ...record,
      id,
      studentId: sanitizeDocId(record.studentId, 'stu'),
      guardianId: sanitizeDocId(record.guardianId, 'guard'),
      triggeredByUid: sanitizeDocId(record.triggeredByUid, 'usr'),
      summaryEn: String(record.summaryEn || '').slice(0, 500),
      summaryFr: String(record.summaryFr || '').slice(0, 500),
      createdAt: (record.createdAt || new Date().toISOString()).slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'alert_dispatches', id), payload);
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async getPublicPortfolio(
    uid: string
  ): Promise<{ portfolio: PublicPortfolioRecord | null; certificates: CertificateRecordItem[] }> {
    const cleanUid = sanitizeDocId(uid, 'usr');
    try {
      const snap = await getDoc(doc(db, 'public_portfolios', cleanUid));
      if (!snap.exists()) {
        return { portfolio: null, certificates: [] };
      }
      const portfolio = snap.data() as PublicPortfolioRecord;
      const certificates: CertificateRecordItem[] = [];
      for (const certId of (portfolio.verifiedCertIds || []).slice(0, 12)) {
        try {
          const cSnap = await getDoc(doc(db, 'certificates', certId));
          if (cSnap.exists()) {
            const c = cSnap.data() as CertificateRecordItem;
            if (c.status === 'AUTHENTIC') {
              certificates.push(c);
            }
          }
        } catch {
          // Ignore unreadable/missing individual cert
        }
      }
      return { portfolio, certificates };
    } catch {
      return { portfolio: null, certificates: [] };
    }
  },

  async savePublicPortfolio(portfolio: PublicPortfolioRecord): Promise<PublicPortfolioRecord> {
    const uid = sanitizeDocId(portfolio.uid, 'usr');
    const path = `public_portfolios/${uid}`;
    const payload: PublicPortfolioRecord = {
      uid,
      enabled: Boolean(portfolio.enabled),
      displayName: String(portfolio.displayName || 'Certified Candidate').trim().slice(0, 120) || 'Certified Candidate',
      headlineEn: String(portfolio.headlineEn || '').trim().slice(0, 240),
      headlineFr: String(portfolio.headlineFr || '').trim().slice(0, 240),
      track: portfolio.track || 'dual',
      certReadiness: Math.max(0, Math.min(100, Math.round(portfolio.certReadiness || 0))),
      completedLabs: Math.max(0, Math.min(1000, Math.round(portfolio.completedLabs || 0))),
      domainScores: (portfolio.domainScores || []).slice(0, 10),
      verifiedCertIds: (portfolio.verifiedCertIds || []).slice(0, 12).map((c) => sanitizeDocId(c, 'cert')),
      clearedLabTitles: (portfolio.clearedLabTitles || []).slice(0, 24).map((t) => String(t).slice(0, 160)),
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    try {
      await setDoc(doc(db, 'public_portfolios', uid), payload, { merge: true });
      return payload;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};



