import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';

export type GuardianVisibleSection = 'attendance' | 'grades' | 'certificates' | 'fees';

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

export interface AiUsageLogRecord {
  id: string;
  timestamp: string;
  surface:
    | 'tutor_chat'
    | 'tutor_cli'
    | 'tutor_multimodal'
    | 'tutor_voice'
    | 'live_chatbot'
    | 'tutor_study_plan'
    | 'tutor_flashcards'
    | 'instructor_ai_author';
  actorUid: string;
  actorRole: string;
  status: 'ok' | 'guardrail_refusal' | 'disabled_by_policy' | 'rate_limited' | 'error';
  latencyMs: number;
  promptChars: number;
  responseChars: number;
}

export function getDefaultPlatformSettings(): PlatformSettings {
  return {
    id: 'platform',
    sessionTimeoutMinutes: 60,
    requireStaff2FA: false,
    maintenanceMode: false,
    maintenanceMessageEn:
      'Scheduled platform maintenance is active. Student and staff workspaces will resume shortly.',
    maintenanceMessageFr:
      'Une maintenance planifiée est en cours. Les espaces étudiants et personnel reprendront sous peu.',
    aiTutorEnabled: true,
    liveChatbotEnabled: true,
    aiMaxRequestsPerWindow: 20,
    aiRateWindowMinutes: 1,
    guardianAllowedSections: ['attendance', 'grades', 'certificates', 'fees'],
    enforceAdultStudentConsent: true,
    rpoHours: 24,
    rtoHours: 4,
    retentionDays: {
      studentRecords: 1825,
      aiChatLogs: 90,
      labAttempts: 365,
      videoWatchData: 180,
    },
    updatedAt: new Date().toISOString(),
    updatedBy: 'system:default',
  };
}

export function getDefaultLandingCmsConfig(): LandingCmsConfig {
  return {
    id: 'landing',
    banner: {
      enabled: true,
      badgeEn: 'Next-Gen IT & Network Engineering Academy',
      badgeFr: 'Académie d’Ingénierie Réseau & Maintenance IT',
      title1En: 'Master Physical Hardware &',
      title1Fr: 'Maîtrisez le Matériel Réel &',
      title2En: 'Enterprise Networks in Sandbox',
      title2Fr: 'Réseaux d’Entreprise en Sandbox',
      subtitleEn:
        'Zero-setup browser virtual machines, live Cisco IOS-XE command-line sandboxes, and hardware multimeter telemetry powered by Socratic AI.',
      subtitleFr:
        'Machines virtuelles sans configuration, consoles Cisco IOS-XE en direct dans le navigateur, et télémétrie matérielle guidée par IA socratique.',
    },
    featuredCourses: [
      {
        id: 'mod-hw-01',
        track: 'hardware',
        titleEn: 'PC Hardware Engineering & Diagnostics',
        titleFr: 'Ingénierie Matérielle PC & Diagnostic',
        descriptionEn:
          'Deep dive into UEFI firmware, power rail schematics, VRM architecture, DDR5 memory timings, and component-level fault isolation.',
        descriptionFr:
          'Maîtrise du firmware UEFI, schémas électriques, architecture VRM, timings DDR5 et isolation de pannes au composant.',
        level: 'Foundational -> Advanced',
        duration: '6 Weeks',
        labsCount: 16,
        certification: 'CompTIA A+ Aligned',
        topics: [
          'Multimeter DC Rail & Continuity Probing',
          'Motherboard POST Code Hex Diagnostics',
          'NVMe RAID & ZFS File System Recovery',
          'Thermal Throttling & MOSFET Stress Analysis',
        ],
      },
      {
        id: 'mod-net-01',
        track: 'networking',
        titleEn: 'Enterprise Routing & Switching (CCNA / Net+)',
        titleFr: 'Routage & Commutation Entreprise (CCNA / Net+)',
        descriptionEn:
          'Configure multi-area OSPF topologies, BGP peering, 802.1Q VLAN trunks, STP root bridges, and dynamic NAT on live simulated IOS routers.',
        descriptionFr:
          'Configurez OSPF multi-zones, peering BGP, trunks VLAN 802.1Q, ponts racines STP et NAT dynamique sur routeurs IOS simulés.',
        level: 'Intermediate',
        duration: '8 Weeks',
        labsCount: 24,
        certification: 'Cisco CCNA Ready',
        topics: [
          'IPv4/IPv6 VLSM Subnetting & Summarization',
          'Inter-VLAN Routing (ROAS & Layer 3 Switches)',
          'OSPF Neighbor Adjacency & DR/BDR Election',
          'HSRP High Availability & EtherChannel LACP',
        ],
      },
      {
        id: 'mod-sec-01',
        track: 'security',
        titleEn: 'Network Defense & Zero-Trust ACLs',
        titleFr: 'Défense Réseau & ACLs Zero-Trust',
        descriptionEn:
          'Defend enterprise perimeters by inspecting TCP packet payloads, mitigating ARP spoofing, and deploying stateful firewall policies.',
        descriptionFr:
          'Protégez les périmètres d’entreprise par inspection de paquets TCP, prévention ARP spoofing et pare-feu dynamiques.',
        level: 'Intermediate -> Advanced',
        duration: '6 Weeks',
        labsCount: 18,
        certification: 'CompTIA Security+ Aligned',
        topics: [
          'Extended Stateful ACL Filtering & Logging',
          '802.1X NAC Authentication & DAI Protection',
          'IPSec Site-to-Site VPN IKEv2 Tunneling',
          'Wireshark Packet Capture & Anomaly Hunting',
        ],
      },
    ],
    testimonials: [
      {
        id: 't1',
        name: 'Marcus Vance',
        roleEn: 'Senior NOC Engineer',
        roleFr: 'Ingénieur NOC Senior',
        company: 'CloudScale Telco',
        quoteEn:
          'The Socratic AI caught an asymmetric OSPF area mismatch I would have spent hours missing. Walking into my Cisco interview felt natural because I had run these topologies fifty times.',
        quoteFr:
          'L’IA socratique a repéré une asymétrie de zone OSPF que j’aurais mise des heures à trouver. Passer mon entretien Cisco était naturel après cinquante répétitions en sandbox.',
        impactMetricEn: 'Promoted to Tier-3 NOC within 4 months',
        impactMetricFr: 'Promu NOC Niveau 3 en 4 mois',
      },
      {
        id: 't2',
        name: 'Elena Rostova',
        roleEn: 'Lead Hardware Technician',
        roleFr: 'Technicienne Matériel Principale',
        company: 'Aerospace Systems Corp',
        quoteEn:
          'Most platforms skip physical troubleshooting. Being able to probe a motherboard power rail in 3D before touching expensive server blades gave our junior technicians massive confidence.',
        quoteFr:
          'La plupart des plateformes négligent la maintenance physique. Tester les rails d’alimentation en 3D avant d’intervenir sur nos serveurs a transformé nos équipes.',
        impactMetricEn: 'Reduced hardware RMA error rates by 38%',
        impactMetricFr: 'Réduction de 38 % des erreurs RMA matériel',
      },
      {
        id: 't3',
        name: 'David Chen',
        roleEn: 'IT Infrastructure Apprentice -> SysAdmin',
        roleFr: 'Apprenti Infra IT -> Administrateur Système',
        company: 'Nexus Global Logistics',
        quoteEn:
          'The Wireshark dissection paired with Linux systemctl debugging made me job-ready. My manager even verified my cryptographic certificate URL during onboarding.',
        quoteFr:
          'L’analyse Wireshark combinée au débogage Linux systemctl m’a rendu opérationnel immédiatement. Mon employeur a vérifié mon certificat via l’URL cryptographique.',
        impactMetricEn: 'Cleared CCNA 200-301 on first attempt',
        impactMetricFr: 'CCNA 200-301 obtenu du premier coup',
      },
    ],
    faqs: [
      {
        id: 'faq-1',
        questionEn: 'Do I need to purchase physical Cisco routers or tools to complete the labs?',
        questionFr: 'Dois-je acheter du matériel Cisco physique pour réussir les laboratoires ?',
        answerEn:
          'No. Everything executes directly in your browser using lightweight WebAssembly network simulators and 3D hardware twins with zero setup required.',
        answerFr:
          'Non. Tout s’exécute directement dans votre navigateur grâce aux simulateurs WebAssembly et aux jumeaux matériels 3D, sans installation.',
      },
      {
        id: 'faq-2',
        questionEn: 'How does the Socratic AI mentor teach instead of just giving away the answer?',
        questionFr: 'Comment le tuteur IA socratique guide-t-il sans donner directement la solution ?',
        answerEn:
          'The AI reads live device tables, points out subtle contradictions (e.g. down line protocol vs admin down), and prompts you with targeted diagnostic questions.',
        answerFr:
          'L’IA analyse vos sorties CLI, identifie les anomalies (protocole down vs admin down) et vous pose des questions diagnostiques ciblées.',
      },
      {
        id: 'faq-3',
        questionEn: 'Can employers verify my course certificates and hands-on hours?',
        questionFr: 'Les employeurs peuvent-ils vérifier mes certificats et heures de pratique ?',
        answerEn:
          'Yes. Every completed certification track mints a SHA-256 tamper-proof signature verifiable live at the Public Certificate Verification portal.',
        answerFr:
          'Oui. Chaque parcours validé génère une signature SHA-256 vérifiable instantanément sur le portail public de vérification.',
      },
    ],
    updatedAt: new Date().toISOString(),
    updatedBy: 'system:default',
  };
}

let cachedSettings: PlatformSettings = getDefaultPlatformSettings();
let cachedCms: LandingCmsConfig = getDefaultLandingCmsConfig();
const memoryAiUsageLogs: AiUsageLogRecord[] = [];
const dynamicRateBuckets = new Map<string, { count: number; resetAt: number }>();

export function sanitizeSettingsPatch(
  current: PlatformSettings,
  patch: Partial<PlatformSettings>,
  actorEmail: string
): PlatformSettings {
  const timeout =
    typeof patch.sessionTimeoutMinutes === 'number'
      ? Math.min(1440, Math.max(5, Math.round(patch.sessionTimeoutMinutes)))
      : current.sessionTimeoutMinutes;
  const maxReq =
    typeof patch.aiMaxRequestsPerWindow === 'number'
      ? Math.min(200, Math.max(1, Math.round(patch.aiMaxRequestsPerWindow)))
      : current.aiMaxRequestsPerWindow;
  const winMin =
    typeof patch.aiRateWindowMinutes === 'number'
      ? Math.min(60, Math.max(1, Math.round(patch.aiRateWindowMinutes)))
      : current.aiRateWindowMinutes;

  const allowedSections: GuardianVisibleSection[] = Array.isArray(patch.guardianAllowedSections)
    ? patch.guardianAllowedSections.filter((s): s is GuardianVisibleSection =>
        ['attendance', 'grades', 'certificates', 'fees'].includes(s)
      )
    : current.guardianAllowedSections;

  return {
    ...current,
    sessionTimeoutMinutes: timeout,
    requireStaff2FA:
      typeof patch.requireStaff2FA === 'boolean' ? patch.requireStaff2FA : current.requireStaff2FA,
    maintenanceMode:
      typeof patch.maintenanceMode === 'boolean' ? patch.maintenanceMode : current.maintenanceMode,
    maintenanceMessageEn:
      typeof patch.maintenanceMessageEn === 'string' && patch.maintenanceMessageEn.trim()
        ? patch.maintenanceMessageEn.trim().slice(0, 300)
        : current.maintenanceMessageEn,
    maintenanceMessageFr:
      typeof patch.maintenanceMessageFr === 'string' && patch.maintenanceMessageFr.trim()
        ? patch.maintenanceMessageFr.trim().slice(0, 300)
        : current.maintenanceMessageFr,
    aiTutorEnabled:
      typeof patch.aiTutorEnabled === 'boolean' ? patch.aiTutorEnabled : current.aiTutorEnabled,
    liveChatbotEnabled:
      typeof patch.liveChatbotEnabled === 'boolean'
        ? patch.liveChatbotEnabled
        : current.liveChatbotEnabled,
    aiMaxRequestsPerWindow: maxReq,
    aiRateWindowMinutes: winMin,
    guardianAllowedSections: allowedSections.length ? allowedSections : current.guardianAllowedSections,
    enforceAdultStudentConsent:
      typeof patch.enforceAdultStudentConsent === 'boolean'
        ? patch.enforceAdultStudentConsent
        : current.enforceAdultStudentConsent,
    rpoHours:
      typeof patch.rpoHours === 'number'
        ? Math.min(72, Math.max(1, Math.round(patch.rpoHours)))
        : current.rpoHours,
    rtoHours:
      typeof patch.rtoHours === 'number'
        ? Math.min(72, Math.max(1, Math.round(patch.rtoHours)))
        : current.rtoHours,
    retentionDays: patch.retentionDays
      ? {
          studentRecords: Math.max(30, Math.round(patch.retentionDays.studentRecords ?? current.retentionDays.studentRecords)),
          aiChatLogs: Math.max(7, Math.round(patch.retentionDays.aiChatLogs ?? current.retentionDays.aiChatLogs)),
          labAttempts: Math.max(30, Math.round(patch.retentionDays.labAttempts ?? current.retentionDays.labAttempts)),
          videoWatchData: Math.max(14, Math.round(patch.retentionDays.videoWatchData ?? current.retentionDays.videoWatchData)),
        }
      : current.retentionDays,
    lastBackupAt: patch.lastBackupAt ?? current.lastBackupAt,
    lastRestoreVerifiedAt: patch.lastRestoreVerifiedAt ?? current.lastRestoreVerifiedAt,
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail,
  };
}

export async function getPlatformSettings(db?: Pick<Firestore, 'collection'> | null): Promise<PlatformSettings> {
  if (db) {
    try {
      const snap = await db.collection('system_settings').doc('platform').get();
      if (snap.exists) {
        cachedSettings = sanitizeSettingsPatch(
          getDefaultPlatformSettings(),
          snap.data() as Partial<PlatformSettings>,
          String(snap.data()?.updatedBy || 'firestore')
        );
      }
    } catch {
      // Gracefully use live cached policy when Admin DB IAM is unavailable
    }
  }
  return cachedSettings;
}

export async function savePlatformSettings(
  patch: Partial<PlatformSettings>,
  actorEmail: string,
  db?: Pick<Firestore, 'collection'> | null
): Promise<{ settings: PlatformSettings; firestoreSynced: boolean }> {
  const next = sanitizeSettingsPatch(cachedSettings, patch, actorEmail);
  cachedSettings = next;

  let firestoreSynced = false;
  if (db) {
    try {
      await db.collection('system_settings').doc('platform').set(next);
      firestoreSynced = true;
    } catch {
      firestoreSynced = false;
    }
  }
  return { settings: next, firestoreSynced };
}

export async function resetPlatformSettings(
  actorEmail: string,
  db?: Pick<Firestore, 'collection'> | null
): Promise<{ settings: PlatformSettings; firestoreSynced: boolean }> {
  const defaults = {
    ...getDefaultPlatformSettings(),
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail,
  };
  cachedSettings = defaults;
  let firestoreSynced = false;
  if (db) {
    try {
      await db.collection('system_settings').doc('platform').set(defaults);
      firestoreSynced = true;
    } catch {
      firestoreSynced = false;
    }
  }
  return { settings: defaults, firestoreSynced };
}

export async function getLandingCmsConfig(db?: Pick<Firestore, 'collection'> | null): Promise<LandingCmsConfig> {
  if (db) {
    try {
      const snap = await db.collection('site_config').doc('landing').get();
      if (snap.exists) {
        const data = snap.data() as Partial<LandingCmsConfig>;
        cachedCms = {
          ...getDefaultLandingCmsConfig(),
          ...data,
          id: 'landing',
        };
      }
    } catch {
      // Gracefully use live cached CMS when Admin DB IAM is unavailable
    }
  }
  return cachedCms;
}

export async function saveLandingCmsConfig(
  cms: Partial<LandingCmsConfig>,
  actorEmail: string,
  db?: Pick<Firestore, 'collection'> | null
): Promise<{ cms: LandingCmsConfig; firestoreSynced: boolean }> {
  const next: LandingCmsConfig = {
    ...cachedCms,
    banner: cms.banner ?? cachedCms.banner,
    featuredCourses: Array.isArray(cms.featuredCourses) ? cms.featuredCourses : cachedCms.featuredCourses,
    testimonials: Array.isArray(cms.testimonials) ? cms.testimonials : cachedCms.testimonials,
    faqs: Array.isArray(cms.faqs) ? cms.faqs : cachedCms.faqs,
    id: 'landing',
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail,
  };
  cachedCms = next;

  let firestoreSynced = false;
  if (db) {
    try {
      await db.collection('site_config').doc('landing').set(next);
      firestoreSynced = true;
    } catch {
      firestoreSynced = false;
    }
  }
  return { cms: next, firestoreSynced };
}

export function checkDynamicAiRateLimit(
  identity: string,
  settings: PlatformSettings
): { allowed: boolean; remaining: number; retryAfterSeconds: number; limit: number } {
  const limit = Math.max(1, settings.aiMaxRequestsPerWindow || 20);
  const windowMs = Math.max(1, settings.aiRateWindowMinutes || 1) * 60_000;
  const now = Date.now();
  const bucket = dynamicRateBuckets.get(identity);

  if (!bucket || bucket.resetAt <= now) {
    dynamicRateBuckets.set(identity, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0, limit };
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      limit,
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds: 0,
    limit,
  };
}

export function clearDynamicRateLimitsForTest() {
  dynamicRateBuckets.clear();
}

export async function recordAiUsage(
  input: Omit<AiUsageLogRecord, 'id' | 'timestamp'>,
  db?: Pick<Firestore, 'collection'> | null
): Promise<AiUsageLogRecord> {
  const entry: AiUsageLogRecord = {
    id: `aiu-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...input,
  };
  memoryAiUsageLogs.unshift(entry);
  if (memoryAiUsageLogs.length > 250) {
    memoryAiUsageLogs.length = 250;
  }
  if (db) {
    try {
      await db.collection('ai_usage_logs').doc(entry.id).set(entry);
    } catch {
      // Ignore if Admin IAM is unavailable; kept in runtime telemetry log
    }
  }
  return entry;
}

export async function listAiUsageLogs(
  db?: Pick<Firestore, 'collection'> | null
): Promise<{ logs: AiUsageLogRecord[]; firestoreSynced: boolean }> {
  if (db) {
    try {
      const snap = await db.collection('ai_usage_logs').orderBy('timestamp', 'desc').limit(150).get();
      const dbLogs = snap.docs.map((d) => d.data() as AiUsageLogRecord);
      const merged = [...dbLogs];
      for (const m of memoryAiUsageLogs) {
        if (!merged.some((x) => x.id === m.id)) merged.push(m);
      }
      merged.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      return { logs: merged.slice(0, 150), firestoreSynced: true };
    } catch {
      // Fallback to runtime log buffer
    }
  }
  return { logs: [...memoryAiUsageLogs], firestoreSynced: false };
}

export async function purgeAiUsageLogs(
  olderThanDays: number,
  db?: Pick<Firestore, 'collection'> | null
): Promise<{ purgedCount: number; firestoreSynced: boolean }> {
  const cutoffIso = new Date(Date.now() - Math.max(0, olderThanDays) * 86_400_000).toISOString();
  let purgedCount = 0;

  for (let i = memoryAiUsageLogs.length - 1; i >= 0; i -= 1) {
    if (olderThanDays <= 0 || memoryAiUsageLogs[i].timestamp < cutoffIso) {
      memoryAiUsageLogs.splice(i, 1);
      purgedCount += 1;
    }
  }

  let firestoreSynced = false;
  if (db) {
    try {
      const snap =
        olderThanDays <= 0
          ? await db.collection('ai_usage_logs').limit(200).get()
          : await db.collection('ai_usage_logs').where('timestamp', '<', cutoffIso).limit(200).get();
      for (const docSnap of snap.docs) {
        await db.collection('ai_usage_logs').doc(docSnap.id).delete();
        purgedCount += 1;
      }
      firestoreSynced = true;
    } catch {
      firestoreSynced = false;
    }
  }

  return { purgedCount, firestoreSynced };
}
