import crypto from 'crypto';
import { getGuidedScenarioById } from '../../shared/hardwareScenarios';
import { getAdminDb } from './firebaseAdmin';
import { writeAuditLog } from './auditLogService';
import { cacheRuntimeCertificate, CertRegistryEntry } from '../routes/verify';

export interface IssuedTrackResult {
  issued: CertRegistryEntry[];
  alreadyEarned: string[];
  eligibleTracks: string[];
}

interface TrackSpec {
  key: 'networking' | 'maintenance' | 'dual';
  trackTitle: string;
  skills: string[];
  minLabs: number;
}

const TRACK_SPECS: Record<'networking' | 'maintenance' | 'dual', TrackSpec> = {
  networking: {
    key: 'networking',
    trackTitle: 'Cisco CCNA & Enterprise Networking Specialist',
    skills: [
      '802.1Q VLAN Trunking & Native VLAN Alignment',
      'IPv4 VLSM Subnetting & Gateway Recovery',
      'OSPFv2 Adjacency & MTU Diagnostics',
      'Catalyst Port Security & Structured Cabling',
    ],
    minLabs: 2,
  },
  maintenance: {
    key: 'maintenance',
    trackTitle: 'CompTIA A+ Hardware & Diagnostics Specialist',
    skills: [
      'DDR5 Dual-Channel & POST Diagnostics',
      'ATX Power Rail Multimeter Testing',
      'NVMe S.M.A.R.T. Cloning & EFI Boot Repair',
      'ESD Safety & Bench Fault Isolation',
    ],
    minLabs: 2,
  },
  dual: {
    key: 'dual',
    trackTitle: 'Dual-Track IT Infrastructure & Hardware Engineer',
    skills: [
      'Enterprise Cisco IOS Routing & Switching',
      'Workstation & Server Hardware Diagnostics',
      'Structured TIA/EIA-568B Copper Termination',
      'Cross-Layer Root Cause Troubleshooting',
    ],
    minLabs: 4,
  },
};

function isNetworkingLab(labId: string, labTitle: string): boolean {
  const scenario3d = getGuidedScenarioById(labId);
  if (scenario3d) {
    return scenario3d.track === 'networking';
  }
  const s = `${labId} ${labTitle}`.toLowerCase();
  return (
    s.includes('3d-net-') ||
    s.includes('net') ||
    s.includes('vlan') ||
    s.includes('ospf') ||
    s.includes('subnet') ||
    s.includes('cabling') ||
    s.includes('switch') ||
    s.includes('sfp') ||
    s.includes('rack') ||
    s.includes('ccna')
  );
}

function isMaintenanceLab(labId: string, labTitle: string): boolean {
  const scenario3d = getGuidedScenarioById(labId);
  if (scenario3d) {
    return scenario3d.track === 'maintenance';
  }
  const s = `${labId} ${labTitle}`.toLowerCase();
  return (
    s.includes('3d-hw-') ||
    s.includes('hw') ||
    s.includes('post') ||
    s.includes('psu') ||
    s.includes('storage') ||
    s.includes('atx') ||
    s.includes('dimm') ||
    s.includes('thermal') ||
    s.includes('motherboard') ||
    s.includes('aplus')
  );
}

function buildCertificateSignature(studentId: string, trackKey: string): {
  id: string;
  hash: string;
  merkleRoot: string;
} {
  const secret = process.env.HMAC_SECRET || 'netpulse_cert_academic_key_2026';
  const safeStudent = studentId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const id = `cert_${safeStudent}_${trackKey}`.slice(0, 128);
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${id}:${studentId}:${trackKey}:netmentor-2026`)
    .digest('hex');
  return {
    id,
    hash: `nm-${trackKey.slice(0, 3)}-${digest.slice(0, 16)}`,
    merkleRoot: `0x${digest.slice(16, 48)}`,
  };
}

export async function evaluateAndIssueTrackCertificates(params: {
  db: ReturnType<typeof getAdminDb>;
  studentId: string;
  studentName?: string;
  actorUid?: string;
  auditWriter?: typeof writeAuditLog;
}): Promise<IssuedTrackResult> {
  const { db, studentId } = params;
  const audit = params.auditWriter || writeAuditLog;
  const issued: CertRegistryEntry[] = [];
  const alreadyEarned: string[] = [];
  const eligibleTracks: string[] = [];

  if (!db || !studentId) {
    return { issued, alreadyEarned, eligibleTracks };
  }

  let resolvedName = params.studentName || studentId;
  const passedLabs = new Map<string, { score: number; title: string }>();
  const passedQuizzes: Array<{ track: string; score: number }> = [];
  const existingTrackTitles = new Set<string>();
  const linkedGuardians: string[] = [];

  try {
    const userDoc = await db.collection('users').doc(studentId).get();
    if (userDoc.exists) {
      const u = userDoc.data() || {};
      resolvedName = String(u.displayName || u.name || u.email || resolvedName).slice(0, 120);
    }
  } catch {
    // Minimal mocked DB fallback
  }

  try {
    const subsSnap = await db.collection('lab_submissions').where('studentId', '==', studentId).get();
    subsSnap.forEach((doc) => {
      const d = doc.data() || {};
      const score = Number(d.score ?? 0);
      if (d.status === 'graded' && score >= 70 && d.labId) {
        const lid = String(d.labId);
        const prev = passedLabs.get(lid);
        if (!prev || score > prev.score) {
          passedLabs.set(lid, { score, title: String(d.labTitle || lid) });
        }
      }
    });
  } catch {
    // Non-fatal
  }

  try {
    const quizSnap = await db.collection('quiz_attempts').where('userId', '==', studentId).get();
    quizSnap.forEach((doc) => {
      const d = doc.data() || {};
      const pct = Number(d.percentage ?? d.score ?? 0);
      if (pct >= 70) {
        passedQuizzes.push({ track: String(d.track || 'dual'), score: pct });
      }
    });
  } catch {
    // Non-fatal
  }

  try {
    const certSnap = await db.collection('certificates').where('studentId', '==', studentId).get();
    certSnap.forEach((doc) => {
      const d = doc.data() || {};
      if (d.status === 'AUTHENTIC' && d.trackTitle) {
        existingTrackTitles.add(String(d.trackTitle));
      }
    });
  } catch {
    // Non-fatal
  }

  try {
    const linkSnap = await db
      .collection('guardian_links')
      .where('studentId', '==', studentId)
      .get();
    linkSnap.forEach((doc) => {
      const d = doc.data() || {};
      if (d.consentStatus === 'granted' && d.guardianId) {
        linkedGuardians.push(String(d.guardianId));
      }
    });
  } catch {
    // Non-fatal
  }

  const netLabs = Array.from(passedLabs.entries()).filter(([id, meta]) =>
    isNetworkingLab(id, meta.title)
  );
  const hwLabs = Array.from(passedLabs.entries()).filter(([id, meta]) =>
    isMaintenanceLab(id, meta.title)
  );
  const allScores = Array.from(passedLabs.values()).map((l) => l.score);
  const avgScore =
    allScores.length > 0
      ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length)
      : 85;

  const netQuizPass = passedQuizzes.some((q) => q.track === 'networking' || q.track === 'dual');
  const hwQuizPass = passedQuizzes.some((q) => q.track === 'maintenance' || q.track === 'dual');

  const qualifiedKeys: Array<'networking' | 'maintenance' | 'dual'> = [];
  if (netLabs.length >= 2 || (netLabs.length >= 1 && netQuizPass)) {
    qualifiedKeys.push('networking');
  }
  if (hwLabs.length >= 2 || (hwLabs.length >= 1 && hwQuizPass)) {
    qualifiedKeys.push('maintenance');
  }
  if (passedLabs.size >= 4 && netLabs.length >= 1 && hwLabs.length >= 1) {
    qualifiedKeys.push('dual');
  }

  const nowIso = new Date().toISOString();
  const issuedDate = nowIso.slice(0, 10);

  for (const key of qualifiedKeys) {
    const spec = TRACK_SPECS[key];
    eligibleTracks.push(spec.trackTitle);

    if (existingTrackTitles.has(spec.trackTitle)) {
      alreadyEarned.push(spec.trackTitle);
      continue;
    }

    const sig = buildCertificateSignature(studentId, key);
    const certRecord: CertRegistryEntry & { skillsVerified?: string[] } = {
      id: sig.id,
      hash: sig.hash,
      studentId,
      studentName: resolvedName,
      trackTitle: spec.trackTitle,
      certAuthority: 'NetMentor.AI Academic & Industrial Credentials Board',
      merkleRoot: sig.merkleRoot,
      passScore: `${avgScore}% Verified Avg (${passedLabs.size} Labs)`,
      status: 'AUTHENTIC',
      issuedDate,
      skillsVerified: spec.skills,
    };

    await db.collection('certificates').doc(sig.id).set(certRecord, { merge: true });
    cacheRuntimeCertificate(certRecord);
    issued.push(certRecord);

    const notifId = `notif_cert_${sig.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    await db
      .collection('notifications')
      .doc(notifId)
      .set(
        {
          id: notifId,
          recipientUid: studentId,
          recipientRole: 'student',
          category: 'certificate',
          titleEn: `Certificate Earned: ${spec.trackTitle}`,
          titleFr: `Certificat Obtenu : ${spec.trackTitle}`,
          bodyEn: `Cryptographic credential ${sig.hash} issued automatically (${avgScore}% avg across ${passedLabs.size} verified labs).`,
          bodyFr: `Certificat cryptographique ${sig.hash} délivré automatiquement (${avgScore}% de moyenne sur ${passedLabs.size} labos).`,
          targetPath: `/verify/${sig.hash}`,
          read: false,
          createdBy: params.actorUid || 'system_cert_issuer',
          createdAt: nowIso,
        },
        { merge: true }
      );

    for (const guardId of linkedGuardians) {
      const gNotifId = `notif_gcert_${guardId}_${sig.id}`
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 128);
      await db
        .collection('notifications')
        .doc(gNotifId)
        .set(
          {
            id: gNotifId,
            recipientUid: guardId,
            recipientRole: 'guardian',
            category: 'certificate',
            titleEn: `${resolvedName} earned ${spec.trackTitle}`,
            titleFr: `${resolvedName} a obtenu : ${spec.trackTitle}`,
            bodyEn: `Credential ${sig.hash} is now verifiable on the public registry.`,
            bodyFr: `Le certificat ${sig.hash} est désormais vérifiable sur le registre public.`,
            targetPath: '/guardian/grades',
            read: false,
            createdBy: params.actorUid || 'system_cert_issuer',
            createdAt: nowIso,
          },
          { merge: true }
        );
    }

    await audit(db, {
      actorUid: params.actorUid || studentId,
      actor: resolvedName,
      actorRole: 'system_cert_issuer',
      action: 'CERTIFICATE_AUTO_ISSUED',
      target: `${sig.hash} (${studentId})`,
      reason: `Track graduation met: ${spec.trackTitle}`,
      status: 'SUCCESS',
    });
  }

  return { issued, alreadyEarned, eligibleTracks };
}
