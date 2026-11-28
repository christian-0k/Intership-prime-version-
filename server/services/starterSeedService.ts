import type { Firestore } from 'firebase-admin/firestore';
import { writeAuditLog } from './auditLogService';
import { getDefaultLandingCmsConfig, getDefaultPlatformSettings } from './platformPolicyService';
import { cacheRuntimeCertificate, CertRegistryEntry } from '../routes/verify';

export interface StarterCollectionEntry {
  collection: string;
  id: string;
  data: Record<string, unknown>;
}

export interface StarterDatasetBundle {
  generatedAt: string;
  collections: Record<string, Array<{ id: string; data: Record<string, unknown> }>>;
}

export interface SeedStarterSummary {
  createdCounts: Record<string, number>;
  skippedCounts: Record<string, number>;
  totalCreated: number;
  totalSkipped: number;
  adminDbSynced: boolean;
  starterBundle: StarterDatasetBundle;
}

export function buildStarterDataset(actorEmail: string, actorUid: string): StarterDatasetBundle {
  const nowIso = new Date().toISOString();
  const today = nowIso.split('T')[0];
  const slaDueAt = new Date(Date.now() + 30 * 86_400_000).toISOString();

  const defaultSettings = {
    ...getDefaultPlatformSettings(),
    id: 'platform' as const,
    updatedAt: nowIso,
    updatedBy: actorEmail || actorUid,
  };

  const defaultCms = {
    ...getDefaultLandingCmsConfig(),
    id: 'landing' as const,
    updatedAt: nowIso,
    updatedBy: actorEmail || actorUid,
  };

  const certs: CertRegistryEntry[] = [
    {
      id: 'cert-starter-ccna-01',
      hash: '0x8f4d92a1c0e3b745fa9912cd34ef567890abcdef1234567890abcdef12345678',
      studentId: 'demo-student-uid',
      studentName: 'Alexandre Mercer',
      trackTitle: 'Cisco CCNA 200-301 Enterprise Routing & Switching Specialist',
      certAuthority: 'NetMentor.AI Academic & Industrial Credentials Board',
      merkleRoot: '0x4a8c19e2d705f112',
      passScore: '94% Verified',
      status: 'AUTHENTIC',
      issuedDate: '2025-05-14',
    },
    {
      id: 'cert-starter-revoked-01',
      hash: '0xdead0000revoked111122223333444455556666777788889999aaaabbbbcccc',
      studentId: 'demo-student-revoked',
      studentName: 'Sample Superseded Candidate',
      trackTitle: 'CompTIA A+ Legacy Revision',
      certAuthority: 'NetMentor.AI Academic & Industrial Credentials Board',
      merkleRoot: '0x9988776655443322',
      passScore: '81% Verified',
      status: 'REVOKED',
      revocationReason: 'Superseded by 2026 Enterprise Renewal Track',
      issuedDate: '2024-11-02',
    },
  ];

  return {
    generatedAt: nowIso,
    collections: {
      system_settings: [
        {
          id: 'platform',
          data: defaultSettings as unknown as Record<string, unknown>,
        },
      ],
      site_config: [
        {
          id: 'landing',
          data: defaultCms as unknown as Record<string, unknown>,
        },
      ],
      org_tenants: [
        {
          id: 'org-starter-yaounde',
          data: {
            id: 'org-starter-yaounde',
            name: 'NetMentor Yaoundé Polytechnic Hub',
            slug: 'netmentor-yaounde',
            branchType: 'campus_centre',
            tier: 'university',
            seatsAllocated: 120,
            region: 'Central Africa',
            aiEnabled: true,
            status: 'active',
            leadContact: 'registrar-yaounde@netmentor.ai',
            createdAt: nowIso,
          },
        },
        {
          id: 'org-starter-nexus',
          data: {
            id: 'org-starter-nexus',
            name: 'Nexus Global IT Field Ops',
            slug: 'nexus-global-it',
            branchType: 'enterprise_partner',
            tier: 'enterprise',
            seatsAllocated: 50,
            region: 'EMEA & West Africa',
            aiEnabled: true,
            status: 'active',
            leadContact: 'learning-ops@nexusglobal.com',
            createdAt: nowIso,
          },
        },
      ],
      certificates: certs.map((cert) => ({
        id: cert.id,
        data: cert as unknown as Record<string, unknown>,
      })),
      system_alerts: [
        {
          id: 'alrt-starter-backup',
          data: {
            id: 'alrt-starter-backup',
            severity: 'low',
            category: 'backup',
            title: 'Disaster Recovery Snapshot Baseline Ready',
            detail: 'Generate and verify a full multi-collection JSON snapshot in Backups & Recovery.',
            actor: actorEmail || actorUid,
            target: 'backup_snapshots',
            status: 'open',
            createdAt: nowIso,
          },
        },
        {
          id: 'alrt-starter-2fa',
          data: {
            id: 'alrt-starter-2fa',
            severity: 'medium',
            category: 'security_policy',
            title: 'Review Staff 2FA Enforcement Schedule',
            detail: 'Confirm staff two-factor verification requirements before onboarding external instructors.',
            actor: actorEmail || actorUid,
            target: 'system_settings/platform',
            status: 'acknowledged',
            acknowledgedBy: actorEmail || actorUid,
            createdAt: nowIso,
          },
        },
      ],
      ai_usage_logs: [
        {
          id: 'ai-starter-01',
          data: {
            id: 'ai-starter-01',
            timestamp: nowIso,
            surface: 'tutor_chat',
            actorUid: actorUid || 'system-starter',
            actorRole: 'student',
            status: 'ok',
            latencyMs: 615,
            promptChars: 142,
            responseChars: 480,
          },
        },
        {
          id: 'ai-starter-02',
          data: {
            id: 'ai-starter-02',
            timestamp: nowIso,
            surface: 'live_chatbot',
            actorUid: actorUid || 'system-starter',
            actorRole: 'student',
            status: 'guardrail_refusal',
            latencyMs: 390,
            promptChars: 96,
            responseChars: 210,
          },
        },
      ],
      equipment_assets: [
        {
          id: 'ast-starter-r1',
          data: {
            id: 'ast-starter-r1',
            assetTag: 'NM-RTR-4331-01',
            name: 'Cisco ISR 4331 Core Router (Bay Alpha)',
            category: 'Router',
            location: 'Bay Alpha · Rack 01',
            serialNumber: 'FTX2409A01X',
            status: 'online',
            updatedAt: nowIso,
          },
        },
        {
          id: 'ast-starter-sw1',
          data: {
            id: 'ast-starter-sw1',
            assetTag: 'NM-SW-2960X-02',
            name: 'Cisco Catalyst 2960-X PoE Switch',
            category: 'Switch',
            location: 'Bay Alpha · Bench A03',
            serialNumber: 'FCW2215B09K',
            status: 'faulty',
            updatedAt: nowIso,
          },
        },
      ],
      maintenance_logs: [
        {
          id: 'mlog-starter-01',
          data: {
            id: 'mlog-starter-01',
            assetId: 'ast-starter-sw1',
            title: 'PSU 12V Rail Voltage Ripple Above Tolerance',
            severity: 'high',
            status: 'open',
            reportedBy: actorEmail || actorUid,
            createdAt: nowIso,
          },
        },
      ],
      grades: [
        {
          id: 'grd-starter-01',
          data: {
            id: 'grd-starter-01',
            studentId: 'demo-student-uid',
            studentName: 'Alexandre Mercer',
            courseId: 'cisco-ccna-200-301',
            score: 94,
            letterGrade: 'A',
            overrideReason: 'Baseline cohort practical lab verification',
            publishedAt: nowIso,
            publishedBy: actorEmail || actorUid,
          },
        },
      ],
      lab_submissions: [
        {
          id: 'sub-starter-01',
          data: {
            id: 'sub-starter-01',
            studentId: 'demo-student-uid',
            studentName: 'Alexandre Mercer',
            labId: 'ospf-multiarea-01',
            labTitle: 'Multi-Area OSPFv2 Convergence Drill',
            score: 92,
            maxScore: 100,
            status: 'graded',
            completedAt: nowIso,
          },
        },
      ],
      cohort_attendance: [
        {
          id: 'att-starter-01',
          data: {
            id: 'att-starter-01',
            studentId: 'demo-student-uid',
            studentName: 'Alexandre Mercer',
            cohortId: 'US-EAST-SPON-4410',
            date: today,
            status: 'present',
            checkInMethod: 'QR Cohort Check-In',
          },
        },
      ],
      data_requests: [
        {
          id: 'dsr-starter-01',
          data: {
            id: 'dsr-starter-01',
            subjectUid: 'demo-student-uid',
            subjectEmail: 'alexandre.m@netmentor.io',
            requestType: 'export',
            status: 'pending',
            notes: 'Starter 30-day SLA portable transcript export sample',
            requestedAt: nowIso,
            slaDueAt,
          },
        },
      ],
    },
  };
}

export async function executeSeedStarterData(
  db: Pick<Firestore, 'collection'> | null,
  actor: { uid: string; email?: string | null; role?: string | null }
): Promise<SeedStarterSummary> {
  const actorEmail = actor.email || actor.uid;
  const starterBundle = buildStarterDataset(actorEmail, actor.uid);

  // Cache starter certificates in runtime registry so /verify/:hash works immediately
  const starterCerts = starterBundle.collections.certificates || [];
  for (const item of starterCerts) {
    cacheRuntimeCertificate(item.data as unknown as CertRegistryEntry);
  }

  const createdCounts: Record<string, number> = {};
  const skippedCounts: Record<string, number> = {};
  let totalCreated = 0;
  let totalSkipped = 0;

  if (!db) {
    return {
      createdCounts,
      skippedCounts,
      totalCreated: 0,
      totalSkipped: 0,
      adminDbSynced: false,
      starterBundle,
    };
  }

  for (const [collectionName, entries] of Object.entries(starterBundle.collections)) {
    createdCounts[collectionName] = 0;
    skippedCounts[collectionName] = 0;
    for (const entry of entries) {
      const ref = db.collection(collectionName).doc(entry.id);
      const snap = await ref.get();
      if (!snap.exists) {
        await ref.set(entry.data);
        createdCounts[collectionName] += 1;
        totalCreated += 1;
      } else {
        skippedCounts[collectionName] += 1;
        totalSkipped += 1;
      }
    }
  }

  await writeAuditLog(db, {
    actorUid: actor.uid,
    actor: actorEmail,
    actorRole: actor.role || 'system_admin',
    action: 'STARTER_DATA_SEEDED',
    target: 'firestore:governance-starter',
    reason: `Idempotent starter data seed (${totalCreated} created, ${totalSkipped} existing preserved)`,
    status: 'SUCCESS',
    metadata: { createdCounts, skippedCounts },
  });

  return {
    createdCounts,
    skippedCounts,
    totalCreated,
    totalSkipped,
    adminDbSynced: true,
    starterBundle,
  };
}
