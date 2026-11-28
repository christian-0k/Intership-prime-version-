import { AccountStatus, UserRole } from './auth';

export type AdminTabId =
  | 'monitoring'
  | 'backups'
  | 'users'
  | 'tenants'
  | 'security'
  | 'audit';

export type GuardianVisibleSection = 'attendance' | 'grades' | 'certificates' | 'fees';

export interface AdminUserRecord {
  id: string;
  email: string;
  phoneNumber?: string | null;
  displayName?: string;
  photoURL?: string | null;
  role: UserRole | null;
  status: AccountStatus;
  enrolledTrack?: 'maintenance' | 'networking' | 'dual' | 'none';
  preferredLanguage?: 'en' | 'fr';
  orgName?: string;
  linkedStudentIds?: string[];
  completedLabs?: number;
  totalLabs?: number;
  certReadiness?: number;
  approvedBy?: string;
  approvedAt?: string;
  roleExpiresAt?: string | null;
  fallbackRole?: UserRole | null;
  tempGrantReason?: string | null;
  guardianRecoveryRequestedAt?: string | null;
  twoFactorVerified?: boolean;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface GuardianLinkRecord {
  id: string;
  guardianId: string;
  studentId: string;
  relationship?: string;
  consentStatus: 'granted' | 'pending' | 'revoked';
  createdBy: string;
  createdAt: string;
}

export interface OrgTenantRecord {
  id: string;
  name: string;
  slug: string;
  branchType?: 'campus_centre' | 'regional_branch' | 'enterprise_partner';
  tier?: 'bootcamp' | 'university' | 'enterprise';
  seatsAllocated: number;
  region?: string;
  aiEnabled?: boolean;
  status: 'active' | 'suspended';
  leadContact?: string;
  createdAt?: string;
}

export interface CertificateRecord {
  id: string;
  hash: string;
  studentId: string;
  studentName: string;
  trackTitle: string;
  certAuthority?: string;
  merkleRoot?: string;
  passScore?: string;
  status: 'AUTHENTIC' | 'REVOKED';
  revocationReason?: string;
  issuedDate: string;
}

export interface GradeRecord {
  id: string;
  studentId: string;
  studentName?: string;
  courseId: string;
  score: number;
  letterGrade?: string;
  attemptId?: string;
  syncedFromOffline?: boolean;
  overrideReason?: string;
  publishedAt: string;
  publishedBy: string;
}

export interface LabSubmissionRecord {
  id: string;
  studentId: string;
  studentName?: string;
  labId: string;
  labTitle?: string;
  score?: number;
  maxScore?: number;
  status: 'in_progress' | 'submitted' | 'graded' | 'flagged';
  completedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName?: string;
  cohortId?: string;
  date: string;
  status: 'present' | 'late' | 'excused' | 'absent';
  checkInMethod?: string;
}

export interface EquipmentAssetRecord {
  id: string;
  assetTag: string;
  name: string;
  category: 'Router' | 'Switch' | 'Server' | 'Workstation' | 'Test Equipment' | 'Cabling';
  location?: string;
  serialNumber?: string;
  status: 'online' | 'faulty' | 'maintenance' | 'standby';
  updatedAt?: string;
}

export interface MaintenanceLogRecord {
  id: string;
  assetId: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'investigating' | 'resolved';
  reportedBy?: string;
  createdAt?: string;
}

export interface SystemAlertRecord {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  title: string;
  detail: string;
  actor: string;
  target: string;
  status: 'open' | 'acknowledged' | 'resolved';
  acknowledgedBy?: string;
  createdAt: string;
}

export interface PlatformSettings {
  id: 'platform';
  sessionTimeoutMinutes: number;
  requireStaff2FA: boolean;
  maintenanceMode: boolean;
  maintenanceMessageEn: string;
  maintenanceMessageFr: string;
  aiTutorEnabled: boolean;
  liveChatbotEnabled: boolean;
  aiMaxRequestsPerWindow: number;
  aiRateWindowMinutes: number;
  guardianAllowedSections: GuardianVisibleSection[];
  enforceAdultStudentConsent: boolean;
  rpoHours: number;
  rtoHours: number;
  retentionDays: {
    studentRecords: number;
    aiChatLogs: number;
    labAttempts: number;
    videoWatchData: number;
  };
  lastBackupAt?: string;
  lastRestoreVerifiedAt?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface CmsBannerConfig {
  enabled: boolean;
  badgeEn: string;
  badgeFr: string;
  title1En: string;
  title1Fr: string;
  title2En: string;
  title2Fr: string;
  subtitleEn: string;
  subtitleFr: string;
}

export interface CmsFeaturedCourse {
  id: string;
  track: 'hardware' | 'networking' | 'security' | 'datacenter';
  titleEn: string;
  titleFr: string;
  descriptionEn: string;
  descriptionFr: string;
  level: string;
  duration: string;
  labsCount: number;
  certification: string;
  topics: string[];
}

export interface CmsTestimonial {
  id: string;
  name: string;
  roleEn: string;
  roleFr: string;
  company: string;
  quoteEn: string;
  quoteFr: string;
  impactMetricEn: string;
  impactMetricFr: string;
}

export interface CmsFaqItem {
  id: string;
  questionEn: string;
  questionFr: string;
  answerEn: string;
  answerFr: string;
}

export interface LandingCmsConfig {
  id: 'landing';
  banner: CmsBannerConfig;
  featuredCourses: CmsFeaturedCourse[];
  testimonials: CmsTestimonial[];
  faqs: CmsFaqItem[];
  updatedAt: string;
  updatedBy: string;
}

export interface DataRequestRecord {
  id: string;
  subjectUid: string;
  subjectEmail?: string;
  requestType: 'export' | 'erasure';
  status: 'pending' | 'in_review' | 'fulfilled' | 'rejected';
  notes?: string;
  requestedAt: string;
  slaDueAt: string;
  fulfilledAt?: string;
  fulfilledBy?: string;
}

export interface AiUsageLogRecord {
  id: string;
  timestamp: string;
  surface: 'tutor_chat' | 'tutor_cli' | 'live_chatbot';
  actorUid: string;
  actorRole: string;
  status: 'ok' | 'guardrail_refusal' | 'disabled_by_policy' | 'rate_limited' | 'error';
  latencyMs: number;
  promptChars: number;
  responseChars: number;
}

export interface BackupSnapshotRecord {
  id: string;
  createdAt: string;
  createdBy: string;
  checksum: string;
  collectionsIncluded: string[];
  totalRecords: number;
  restoreVerifiedAt?: string;
  status: 'created' | 'verified' | 'restored';
}

export interface BackupVerificationReport {
  valid: boolean;
  checksumMatches: boolean;
  expectedChecksum: string;
  computedChecksum: string;
  totalRecords: number;
  collectionCounts: Record<string, number>;
  errors: string[];
  verifiedAt: string;
}

export interface AuditLogRecord {
  id: string;
  timestamp: string;
  actorUid: string;
  actor: string;
  actorRole: string;
  action: string;
  target: string;
  oldRole?: string | null;
  newRole?: string | null;
  reason?: string;
  status: 'SUCCESS' | 'WARN' | 'DENIED' | 'FAIL';
  merkleHash: string;
  metadata?: Record<string, unknown>;
}

export interface MonitoringSummary {
  status: string;
  checkedAt: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  geminiConfigured: boolean;
  adminDbSynced: boolean;
  settings: PlatformSettings;
  aiTelemetry: {
    totalTracked: number;
    guardrailRefusals: number;
    rateLimited: number;
    disabledBlocks: number;
  };
  counts: Record<string, number | null>;
}

export interface SeedStarterResult {
  createdCounts: Record<string, number>;
  skippedCounts: Record<string, number>;
  totalCreated: number;
  totalSkipped: number;
  adminDbSynced: boolean;
}

