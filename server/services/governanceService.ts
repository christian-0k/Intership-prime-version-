import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { writeAuditLog } from './auditLogService';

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

export interface BackupCollectionPayload {
  [collectionName: string]: Array<Record<string, unknown> & { id?: string }>;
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

export const RESTORABLE_COLLECTIONS = [
  'users',
  'guardian_links',
  'org_tenants',
  'certificates',
  'grades',
  'lab_submissions',
  'cohort_attendance',
  'equipment_assets',
  'maintenance_logs',
  'system_alerts',
  'system_settings',
  'site_config',
  'data_requests',
] as const;

export type RestorableCollectionName = (typeof RESTORABLE_COLLECTIONS)[number];

export function computePayloadChecksum(collections: BackupCollectionPayload): string {
  const ordered: Record<string, unknown> = {};
  for (const key of Object.keys(collections).sort()) {
    ordered[key] = collections[key];
  }
  return (
    'sha256:' +
    crypto.createHash('sha256').update(JSON.stringify(ordered)).digest('hex')
  );
}

export async function emitSystemAlert(
  db: Pick<Firestore, 'collection'> | null,
  input: Omit<SystemAlertRecord, 'id' | 'status' | 'createdAt'>
): Promise<SystemAlertRecord> {
  const alert: SystemAlertRecord = {
    id: `alrt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    status: 'open',
    createdAt: new Date().toISOString(),
    ...input,
  };
  if (db) {
    try {
      await db.collection('system_alerts').doc(alert.id).set(alert);
    } catch {
      // Non-fatal if Admin IAM unavailable in preview container
    }
  }
  return alert;
}

export function generateSignedCertificateRecord(params: {
  studentId: string;
  studentName: string;
  trackTitle: string;
  passScore?: string;
  certAuthority?: string;
}): {
  id: string;
  hash: string;
  studentId: string;
  studentName: string;
  trackTitle: string;
  certAuthority: string;
  merkleRoot: string;
  passScore: string;
  status: 'AUTHENTIC' | 'REVOKED';
  issuedDate: string;
} {
  const issuedDate = new Date().toISOString().split('T')[0];
  const secret = process.env.HMAC_SECRET || 'netpulse_cert_academic_key_2026';
  const rawSeed = `${params.studentId}:${params.trackTitle}:${issuedDate}:${crypto.randomBytes(4).toString('hex')}`;
  const hash = '0x' + crypto.createHmac('sha256', secret).update(rawSeed).digest('hex');
  const merkleRoot = '0x' + crypto.createHash('sha256').update(hash).digest('hex').slice(0, 16);
  const id = `cert-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;

  return {
    id,
    hash,
    studentId: params.studentId,
    studentName: params.studentName.trim().slice(0, 120),
    trackTitle: params.trackTitle.trim().slice(0, 200),
    certAuthority: params.certAuthority?.trim() || 'NetMentor.AI Academic & Industrial Credentials Board',
    merkleRoot,
    passScore: params.passScore?.trim() || 'Verified Completion',
    status: 'AUTHENTIC',
    issuedDate,
  };
}

export function verifyBackupBundle(bundle: {
  checksum?: string;
  collections?: BackupCollectionPayload;
}): BackupVerificationReport {
  const verifiedAt = new Date().toISOString();
  const errors: string[] = [];

  if (!bundle || typeof bundle !== 'object' || !bundle.collections || typeof bundle.collections !== 'object') {
    return {
      valid: false,
      checksumMatches: false,
      expectedChecksum: String(bundle?.checksum || ''),
      computedChecksum: '',
      totalRecords: 0,
      collectionCounts: {},
      errors: ['Backup bundle must contain a collections object.'],
      verifiedAt,
    };
  }

  const collectionCounts: Record<string, number> = {};
  let totalRecords = 0;

  for (const [colName, rows] of Object.entries(bundle.collections)) {
    if (!RESTORABLE_COLLECTIONS.includes(colName as RestorableCollectionName) && colName !== 'system_audit_logs') {
      errors.push(`Unsupported collection in bundle: ${colName}`);
      continue;
    }
    if (!Array.isArray(rows)) {
      errors.push(`Collection ${colName} is not an array.`);
      continue;
    }
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row || typeof row !== 'object' || !row.id || typeof row.id !== 'string') {
        errors.push(`Invalid document without string id in ${colName} at index ${i}`);
      }
    }
    collectionCounts[colName] = rows.length;
    totalRecords += rows.length;
  }

  const computedChecksum = computePayloadChecksum(bundle.collections);
  const expectedChecksum = String(bundle.checksum || '');
  const checksumMatches = !expectedChecksum || expectedChecksum === computedChecksum;
  if (!checksumMatches) {
    errors.push('SHA-256 backup checksum mismatch — payload may have been modified.');
  }

  return {
    valid: errors.length === 0,
    checksumMatches,
    expectedChecksum,
    computedChecksum,
    totalRecords,
    collectionCounts,
    errors,
    verifiedAt,
  };
}

export async function restoreCollectionsToFirestore(
  db: Pick<Firestore, 'collection'>,
  collections: BackupCollectionPayload,
  selectedCollections: string[],
  actor: { uid: string; email: string }
): Promise<{ restoredCollections: string[]; restoredCount: number }> {
  const restoredCollections: string[] = [];
  let restoredCount = 0;

  for (const colName of selectedCollections) {
    if (!RESTORABLE_COLLECTIONS.includes(colName as RestorableCollectionName)) {
      continue;
    }
    const rows = collections[colName];
    if (!Array.isArray(rows)) continue;

    for (const row of rows) {
      if (!row || typeof row !== 'object' || typeof row.id !== 'string') continue;
      await db.collection(colName).doc(row.id).set(row);
      restoredCount += 1;
    }
    restoredCollections.push(colName);
  }

  await writeAuditLog(db, {
    actorUid: actor.uid,
    actor: actor.email,
    actorRole: 'system_admin',
    action: 'BACKUP_RESTORED',
    target: restoredCollections.join(',') || 'none',
    reason: `Selective restore executed across ${restoredCount} records`,
    status: 'WARN',
  });

  return { restoredCollections, restoredCount };
}

export function buildPortableSubjectExport(
  subjectUid: string,
  sources: {
    user?: Record<string, unknown> | null;
    grades?: Array<Record<string, unknown>>;
    submissions?: Array<Record<string, unknown>>;
    attendance?: Array<Record<string, unknown>>;
    certificates?: Array<Record<string, unknown>>;
    guardianLinks?: Array<Record<string, unknown>>;
  }
) {
  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: '1.0',
    subjectUid,
    profile: sources.user || null,
    grades: sources.grades || [],
    labSubmissions: sources.submissions || [],
    cohortAttendance: sources.attendance || [],
    certificates: sources.certificates || [],
    guardianLinks: sources.guardianLinks || [],
  };
}
