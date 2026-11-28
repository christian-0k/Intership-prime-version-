import { Router } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { getApiRateLimiter } from '../middleware/rateLimit';
import { getAdminDb } from '../services/firebaseAdmin';
import { getLandingCmsConfig, getPlatformSettings } from '../services/platformPolicyService';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PublicRouterDeps {
  db?: Pick<Firestore, 'collection'> | null;
}

export function createPublicRouter(deps: PublicRouterDeps = {}): Router {
  const router = Router();
  const apiLimiter = getApiRateLimiter();

  function safeDb() {
    if ('db' in deps) {
      return deps.db ?? null;
    }
    try {
      return getAdminDb();
    } catch {
      return null;
    }
  }

  router.get('/config', async (_req, res) => {
    const db = safeDb();
    const [settings, cms] = await Promise.all([
      getPlatformSettings(db),
      getLandingCmsConfig(db),
    ]);
    return res.json({ settings, cms });
  });

  router.post('/inquiries', apiLimiter, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const inquiryType =
      body.inquiryType === 'enterprise_demo' ? 'enterprise_demo' : body.inquiryType === 'enrollment' ? 'enrollment' : null;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
    const track = typeof body.track === 'string' ? body.track.trim().slice(0, 160) : '';

    if (!inquiryType || !fullName || !EMAIL_RE.test(email) || !track) {
      return res.status(400).json({
        error: 'Valid inquiryType, fullName, email, and track are required.',
      });
    }

    const receivedAt = new Date().toISOString();
    const attemptId =
      typeof body.attemptId === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(body.attemptId.trim())
        ? body.attemptId.trim()
        : `inq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const record = {
      id: attemptId,
      inquiryType,
      fullName,
      email,
      track,
      experienceLevel: typeof body.experienceLevel === 'string' ? body.experienceLevel.slice(0, 64) : null,
      companyName: typeof body.companyName === 'string' ? body.companyName.slice(0, 120) : null,
      teamSize: typeof body.teamSize === 'number' && Number.isFinite(body.teamSize) ? Math.max(1, Math.min(10000, body.teamSize)) : null,
      estimatedMonthlyUsd:
        typeof body.estimatedMonthlyUsd === 'number' && Number.isFinite(body.estimatedMonthlyUsd)
          ? Math.max(0, body.estimatedMonthlyUsd)
          : null,
      receivedAt,
      status: 'received',
    };

    const db = safeDb();
    let storedInDb = false;
    if (db) {
      try {
        await db.collection('public_inquiries').doc(attemptId).set(record, { merge: true });
        storedInDb = true;
      } catch {
        storedInDb = false;
      }
    }

    return res.status(201).json({
      ok: true,
      id: attemptId,
      receivedAt,
      storedInDb,
      message:
        inquiryType === 'enterprise_demo'
          ? 'Enterprise demo inquiry recorded. Our training advisors will respond shortly.'
          : 'Enrollment pass application recorded.',
    });
  });

  router.get('/portfolio/:uid', apiLimiter, async (req, res) => {
    const uid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,128}$/.test(uid)) {
      return res.status(400).json({ error: 'Invalid portfolio identifier.' });
    }

    const db = safeDb();
    if (!db) {
      return res.status(503).json({
        error: 'Public portfolio server lookup unavailable; use direct Firestore client read.',
        code: 'CLIENT_FIRESTORE_FALLBACK',
      });
    }

    try {
      const snap = await db.collection('public_portfolios').doc(uid).get();
      if (!snap.exists) {
        return res.status(404).json({ error: 'Public competency portfolio not found.' });
      }
      const raw = (snap.data() || {}) as Record<string, unknown>;
      if (raw.enabled !== true) {
        return res.status(404).json({ error: 'This competency portfolio is private.' });
      }

      // Strictly strip any accidental PII keys before returning
      const portfolio = {
        uid: String(raw.uid || uid),
        enabled: true,
        displayName: String(raw.displayName || 'Certified Candidate'),
        headlineEn: typeof raw.headlineEn === 'string' ? raw.headlineEn : '',
        headlineFr: typeof raw.headlineFr === 'string' ? raw.headlineFr : '',
        track: raw.track || 'dual',
        certReadiness: Number(raw.certReadiness || 0),
        completedLabs: Number(raw.completedLabs || 0),
        domainScores: Array.isArray(raw.domainScores) ? raw.domainScores : [],
        verifiedCertIds: Array.isArray(raw.verifiedCertIds) ? raw.verifiedCertIds : [],
        clearedLabTitles: Array.isArray(raw.clearedLabTitles) ? raw.clearedLabTitles : [],
        updatedAt: String(raw.updatedAt || new Date().toISOString()),
      };

      const certIds = (portfolio.verifiedCertIds as unknown[]).map(String).slice(0, 12);
      const certificates: Array<Record<string, unknown>> = [];
      for (const certId of certIds) {
        if (!/^[a-zA-Z0-9_-]{3,128}$/.test(certId)) continue;
        const cSnap = await db.collection('certificates').doc(certId).get();
        if (cSnap.exists) {
          const c = cSnap.data() || {};
          if (c.status === 'AUTHENTIC' && c.studentId === uid) {
            certificates.push({
              id: c.id || certId,
              hash: c.hash,
              studentName: portfolio.displayName,
              trackTitle: c.trackTitle,
              certAuthority: c.certAuthority || 'NetMentor.AI Credentials Board',
              passScore: c.passScore || 'Verified',
              issuedDate: c.issuedDate,
              status: 'AUTHENTIC',
            });
          }
        }
      }

      return res.json({ portfolio, certificates });
    } catch {
      return res.status(503).json({
        error: 'Unable to query public portfolio on server.',
        code: 'CLIENT_FIRESTORE_FALLBACK',
      });
    }
  });

  return router;
}


