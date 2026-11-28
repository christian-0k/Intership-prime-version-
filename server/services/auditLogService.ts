import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';

export interface AuditLogInput {
  actorUid: string;
  actor: string;
  actorRole: string;
  action: string;
  target: string;
  oldRole?: string | null;
  newRole?: string | null;
  reason?: string;
  status: 'SUCCESS' | 'WARN' | 'DENIED' | 'FAIL';
  metadata?: Record<string, unknown>;
}

export interface AuditLogEntry extends AuditLogInput {
  id: string;
  timestamp: string;
  merkleHash: string;
}

export async function writeAuditLog(
  db: Pick<Firestore, 'collection'>,
  input: AuditLogInput
): Promise<AuditLogEntry> {
  const id = `aud-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  const timestamp = new Date().toISOString();

  const payloadWithoutHash = {
    id,
    timestamp,
    actorUid: input.actorUid,
    actor: input.actor,
    actorRole: input.actorRole,
    action: input.action,
    target: input.target,
    oldRole: input.oldRole ?? null,
    newRole: input.newRole ?? null,
    reason: input.reason ?? '',
    status: input.status,
    metadata: input.metadata ?? {},
  };

  const secret = process.env.HMAC_SECRET || 'netpulse_audit_chain_default';
  const merkleHash =
    '0x' +
    crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(payloadWithoutHash))
      .digest('hex')
      .slice(0, 32);

  const entry: AuditLogEntry = {
    ...payloadWithoutHash,
    merkleHash,
  };

  await db.collection('system_audit_logs').doc(id).set(entry);
  return entry;
}
