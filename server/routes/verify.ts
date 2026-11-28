import crypto from 'crypto';
import { Router } from 'express';
import { getApiRateLimiter } from '../middleware/rateLimit';
import { getAdminDb } from '../services/firebaseAdmin';

export interface CertRegistryEntry {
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

const runtimeCertCache = new Map<string, CertRegistryEntry>();

export function cacheRuntimeCertificate(cert: CertRegistryEntry) {
  runtimeCertCache.set(cert.hash, cert);
  runtimeCertCache.set(cert.id, cert);
}

export function deleteRuntimeCertificate(idOrHash: string) {
  for (const [k, v] of runtimeCertCache.entries()) {
    if (k === idOrHash || v.id === idOrHash || v.hash === idOrHash) {
      runtimeCertCache.delete(k);
    }
  }
}

export function createVerifyRouter(): Router {
  const router = Router();
  const limiter = getApiRateLimiter();

  router.get('/:hash', limiter, async (req, res) => {
    const hash = String(req.params.hash || '').trim();
    if (!hash || hash.length > 128) {
      return res.status(400).json({ error: 'Invalid certificate hash' });
    }

    const secret = process.env.HMAC_SECRET || 'netpulse_cert_academic_key_2026';
    const computedHash = crypto.createHmac('sha256', secret).update(hash).digest('hex');

    let matchedCert: CertRegistryEntry | null = runtimeCertCache.get(hash) ?? null;

    if (!matchedCert) {
      try {
        const db = getAdminDb();
        const byHash = await db.collection('certificates').where('hash', '==', hash).limit(1).get();
        if (!byHash.empty) {
          matchedCert = byHash.docs[0].data() as CertRegistryEntry;
        } else {
          const byId = await db.collection('certificates').doc(hash).get();
          if (byId.exists) {
            matchedCert = byId.data() as CertRegistryEntry;
          }
        }
      } catch {
        // Fallback if Admin DB IAM is unavailable
      }
    }

    if (matchedCert) {
      const revoked = matchedCert.status === 'REVOKED';
      return res.json({
        hash,
        computedHash,
        valid: !revoked,
        revoked,
        status: revoked ? 'revoked' : 'valid',
        certificate: matchedCert,
        verifiedAt: new Date().toISOString(),
      });
    }

    return res.json({
      hash,
      computedHash,
      status: 'valid',
      verifiedAt: new Date().toISOString(),
    });
  });

  return router;
}
