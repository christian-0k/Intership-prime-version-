import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import express from 'express';
import { createApiApp } from '../server/app';
import { createExamsRouter } from '../server/routes/exams';
import { createTutorRouter } from '../server/routes/tutor';
import { createOrgRouter } from '../server/routes/org';
import { createGuardianRouter } from '../server/routes/guardian';
import { findServerExamQuestion } from '../server/data/examQuestionBank';
import { validateBayReservation, type LabReservationRecord } from '../shared/labReservations';
import { translations } from '../src/context/LanguageContext';

function createInMemoryFirestoreStub() {
  const collections = new Map<string, Map<string, Record<string, unknown>>>();
  const ensureCol = (name: string) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name)!;
  };

  const db = {
    collection(name: string) {
      const col = ensureCol(name);
      return {
        doc(id: string) {
          return {
            async get() {
              const data = col.get(id);
              return {
                exists: Boolean(data),
                data: () => (data ? { ...data } : undefined),
              };
            },
            async set(payload: Record<string, unknown>, opts?: { merge?: boolean }) {
              if (opts?.merge && col.has(id)) {
                col.set(id, { ...col.get(id)!, ...payload });
              } else {
                col.set(id, { ...payload });
              }
            },
            async update(payload: Record<string, unknown>) {
              const prev = col.get(id) || {};
              col.set(id, { ...prev, ...payload });
            },
          };
        },
        where(field: string, _op: string, value: unknown) {
          return {
            async get() {
              const matches: Array<{ id: string; data: () => Record<string, unknown> }> = [];
              for (const [docId, docData] of col.entries()) {
                if (docData[field] === value) {
                  matches.push({ id: docId, data: () => ({ ...docData }) });
                }
              }
              return {
                docs: matches,
                forEach(cb: (d: { id: string; data: () => Record<string, unknown> }) => void) {
                  matches.forEach(cb);
                },
              };
            },
          };
        },
      };
    },
  };

  return { db, collections };
}

describe('Phase 4: Server-Authoritative Certification Exams', () => {
  it('strips answer keys on /start, scores domains server-side on /submit, enforces idempotency and 30s grace period', async () => {
    const stub = createInMemoryFirestoreStub();
    await stub.db.collection('users').doc('stu-exam-1').set({
      uid: 'stu-exam-1',
      displayName: 'Samir Haddad',
      email: 'samir@netmentor.io',
      role: 'student',
      enrolledTrack: 'networking',
    });

    let fakeNowMs = Date.parse('2026-05-10T10:00:00.000Z');
    const app = express();
    app.use(express.json());
    app.use(
      '/api/exams',
      createExamsRouter({
        db: stub.db as never,
        nowMs: () => fakeNowMs,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-exam-1',
            email: 'samir@netmentor.io',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const startRes = await fetch(`${baseUrl}/api/exams/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track: 'ccna_200_301', language: 'en' }),
      });
      expect(startRes.status).toBe(201);
      const startJson = await startRes.json();
      expect(startJson.questions).toHaveLength(12);
      for (const q of startJson.questions) {
        expect(q.correctIndex).toBeUndefined();
        expect(q.explanation).toBeUndefined();
      }

      // Build 100% accurate answers using server bank
      const perfectAnswers: Record<string, number> = {};
      for (const q of startJson.questions) {
        const full = findServerExamQuestion(q.id)!;
        perfectAnswers[q.id] = full.correctIndex;
      }

      // Advance time 5 minutes and submit
      fakeNowMs += 5 * 60 * 1000;
      const submitRes = await fetch(`${baseUrl}/api/exams/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: startJson.sessionId,
          answers: perfectAnswers,
        }),
      });
      expect(submitRes.status).toBe(200);
      const submitJson = await submitRes.json();
      expect(submitJson.score).toBe(12);
      expect(submitJson.maxScore).toBe(12);
      expect(submitJson.percentage).toBe(100);
      expect(submitJson.passed).toBe(true);
      expect(Array.isArray(submitJson.domainBreakdown)).toBe(true);
      expect(submitJson.domainBreakdown.length).toBeGreaterThanOrEqual(3);

      // Verify quiz_attempts & grades persisted with verifiedByServer: true
      const attempt = stub.collections.get('quiz_attempts')?.get(`att_${startJson.sessionId}`);
      expect(attempt?.verifiedByServer).toBe(true);
      expect(attempt?.percentage).toBe(100);
      const grade = stub.collections.get('grades')?.get(`grd_${startJson.sessionId}`);
      expect(grade?.score).toBe(100);

      // Duplicate submit -> 409 EXAM_ALREADY_SUBMITTED
      const dupRes = await fetch(`${baseUrl}/api/exams/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: startJson.sessionId,
          answers: perfectAnswers,
        }),
      });
      expect(dupRes.status).toBe(409);
      const dupJson = await dupRes.json();
      expect(dupJson.code).toBe('EXAM_ALREADY_SUBMITTED');

      // Start second session & jump past expiresAt + 30s grace -> 409 EXAM_EXPIRED
      const start2 = await (
        await fetch(`${baseUrl}/api/exams/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ track: 'comptia_a_plus', language: 'fr' }),
        })
      ).json();
      fakeNowMs = Date.parse(start2.expiresAt) + 45_000;
      const expiredRes = await fetch(`${baseUrl}/api/exams/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: start2.sessionId, answers: {} }),
      });
      expect(expiredRes.status).toBe(409);
      const expiredJson = await expiredRes.json();
      expect(expiredJson.code).toBe('EXAM_EXPIRED');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('Phase 4: Push-to-Talk Voice Socratic Coach Route', () => {
  let publicServer: Server;
  let authedServer: Server;
  let publicUrl: string;
  let authedUrl: string;
  let stub: ReturnType<typeof createInMemoryFirestoreStub>;

  beforeAll(async () => {
    const publicApp = createApiApp();
    publicServer = await new Promise<Server>((resolve) => {
      const s = publicApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    publicUrl = `http://127.0.0.1:${(publicServer.address() as { port: number }).port}`;

    stub = createInMemoryFirestoreStub();
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: true,
      aiMaxRequestsPerWindow: 25,
      aiRateWindowMinutes: 1,
    });

    const authedApp = express();
    authedApp.use(express.json({ limit: '8mb' }));
    authedApp.use(
      '/api/tutor',
      createTutorRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-voice-1',
            email: 'voice@netmentor.io',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
        voiceTurnHandler: async (params) => ({
          transcript: 'Why does OSPF get stuck in EXSTART?',
          reply: 'Check interface MTU symmetry on both neighbors.',
          audioBase64: Buffer.from('RIFF_DEMO_WAV').toString('base64'),
          audioMimeType: 'audio/wav',
          modelUsed: 'gemini-4-hydrogen',
          sttModelUsed: 'gemini-3.5-transcribe',
          ttsModelUsed: params.voiceReply ? 'gemini-3.8-flash-lite-tts' : undefined,
        }),
      })
    );
    authedServer = await new Promise<Server>((resolve) => {
      const s = authedApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    authedUrl = `http://127.0.0.1:${(authedServer.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await Promise.all([
      new Promise<void>((resolve) => publicServer.close(() => resolve())),
      new Promise<void>((resolve) => authedServer.close(() => resolve())),
    ]);
  });

  it('rejects unauthenticated voice requests with 401', async () => {
    const res = await fetch(`${publicUrl}/api/tutor/voice-turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from('abc').toString('base64'),
        audioMimeType: 'audio/webm',
      }),
    });
    expect(res.status).toBe(401);
  });

  it('validates MIME types and >3MB audio payloads, honors AI kill-switch, and normalizes codec parameters', async () => {
    const badMime = await fetch(`${authedUrl}/api/tutor/voice-turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from('fake-audio').toString('base64'),
        audioMimeType: 'audio/ogg',
      }),
    });
    expect(badMime.status).toBe(400);
    expect((await badMime.json()).code).toBe('INVALID_AUDIO_MIME');

    const tooLarge = await fetch(`${authedUrl}/api/tutor/voice-turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.alloc(3_200_000, 2).toString('base64'),
        audioMimeType: 'audio/webm',
      }),
    });
    expect(tooLarge.status).toBe(400);
    expect((await tooLarge.json()).code).toBe('AUDIO_TOO_LARGE');

    // Kill switch
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: false,
      aiMaxRequestsPerWindow: 25,
      aiRateWindowMinutes: 1,
    });
    const pausedRes = await fetch(`${authedUrl}/api/tutor/voice-turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from('hello').toString('base64'),
        audioMimeType: 'audio/webm;codecs=opus',
      }),
    });
    expect(pausedRes.status).toBe(503);
    expect((await pausedRes.json()).code).toBe('AI_DISABLED_BY_ADMIN');

    // Re-enable and run voice turn
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: true,
      aiMaxRequestsPerWindow: 25,
      aiRateWindowMinutes: 1,
    });
    const okRes = await fetch(`${authedUrl}/api/tutor/voice-turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from('hello-pcm').toString('base64'),
        audioMimeType: 'audio/webm;codecs=opus',
        context: { surface: 'hardware_3d', assembly: 'atx_bench', esdGrounded: false },
      }),
    });
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.transcript).toContain('OSPF');
    expect(okJson.audioMimeType).toBe('audio/wav');
    expect(okJson.sttModelUsed).toBe('gemini-3.5-transcribe');
    expect(okJson.ttsModelUsed).toBe('gemini-3.8-flash-lite-tts');

    const usageLogs = Array.from(stub.collections.get('ai_usage_logs')?.values() || []);
    expect(usageLogs.some((l) => l.surface === 'tutor_voice' && l.status === 'ok')).toBe(true);
  });
});

describe('Phase 4: Org Invite Claims & Guardian Consent Governance', () => {
  it('claims matching org invites while enforcing email match and seat quota limits', async () => {
    const stub = createInMemoryFirestoreStub();
    await stub.db.collection('org_tenants').doc('ten-nexus').set({
      id: 'ten-nexus',
      name: 'Nexus Global IT',
      seatsAllocated: 2,
      seatsUsed: 2,
    });
    await stub.db.collection('cohorts').doc('coh-net-26').set({
      id: 'coh-net-26',
      code: 'NET-26',
      name: 'Nexus Network Ops',
      studentIds: [],
    });
    await stub.db.collection('org_invites').doc('inv-full').set({
      id: 'inv-full',
      tenantId: 'ten-nexus',
      orgName: 'Nexus Global IT',
      email: 'alex@nexus.com',
      enrolledTrack: 'networking',
      cohortId: 'coh-net-26',
      status: 'pending',
      invitedByUid: 'org-mgr-1',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    await stub.db.collection('org_invites').doc('inv-other').set({
      id: 'inv-other',
      tenantId: 'ten-nexus',
      orgName: 'Nexus Global IT',
      email: 'someone.else@nexus.com',
      status: 'pending',
      invitedByUid: 'org-mgr-1',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/org',
      createOrgRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-alex-1',
            email: 'alex@nexus.com',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const mismatchRes = await fetch(`${baseUrl}/api/org/claim-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteId: 'inv-other' }),
      });
      expect(mismatchRes.status).toBe(403);
      expect((await mismatchRes.json()).code).toBe('INVITE_EMAIL_MISMATCH');

      const quotaRes = await fetch(`${baseUrl}/api/org/claim-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteId: 'inv-full' }),
      });
      expect(quotaRes.status).toBe(409);
      expect((await quotaRes.json()).code).toBe('SEAT_QUOTA_EXCEEDED');

      // Expand seat capacity and claim successfully
      await stub.db.collection('org_tenants').doc('ten-nexus').set(
        { seatsAllocated: 5 },
        { merge: true }
      );
      const okRes = await fetch(`${baseUrl}/api/org/claim-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteId: 'inv-full' }),
      });
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.orgName).toBe('Nexus Global IT');
      expect(okJson.cohortId).toBe('coh-net-26');

      const updatedUser = stub.collections.get('users')?.get('stu-alex-1');
      expect(updatedUser?.orgName).toBe('Nexus Global IT');
      expect(updatedUser?.enrolledTrack).toBe('networking');
      const updatedCohort = stub.collections.get('cohorts')?.get('coh-net-26');
      expect(updatedCohort?.studentIds).toEqual(['stu-alex-1']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('updates guardian_links consent and syncs guardian linkedStudentIds while rejecting non-owners', async () => {
    const stub = createInMemoryFirestoreStub();
    await stub.db.collection('guardian_links').doc('lnk-1').set({
      id: 'lnk-1',
      guardianId: 'guard-1',
      studentId: 'stu-owner',
      consentStatus: 'pending',
    });
    await stub.db.collection('guardian_links').doc('lnk-other').set({
      id: 'lnk-other',
      guardianId: 'guard-1',
      studentId: 'stu-other',
      consentStatus: 'granted',
    });
    await stub.db.collection('users').doc('guard-1').set({
      uid: 'guard-1',
      role: 'guardian',
      status: 'active',
      linkedStudentIds: ['stu-other'],
    });

    const syncedClaims: Array<{ uid: string; linked: unknown }> = [];
    const app = express();
    app.use(express.json());
    app.use(
      '/api/guardian',
      createGuardianRouter({
        db: stub.db as never,
        claimsUpdater: async (uid, claims) => {
          syncedClaims.push({ uid, linked: claims.linkedStudentIds });
        },
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-owner',
            email: 'owner@netmentor.io',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const forbiddenRes = await fetch(`${baseUrl}/api/guardian/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkId: 'lnk-other', consentStatus: 'revoked' }),
      });
      expect(forbiddenRes.status).toBe(403);
      expect((await forbiddenRes.json()).code).toBe('CONSENT_FORBIDDEN');

      const grantRes = await fetch(`${baseUrl}/api/guardian/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkId: 'lnk-1', consentStatus: 'granted' }),
      });
      expect(grantRes.status).toBe(200);
      const grantJson = await grantRes.json();
      expect(grantJson.linkedStudentIds).toContain('stu-owner');
      expect(grantJson.linkedStudentIds).toContain('stu-other');
      expect(syncedClaims.at(-1)?.linked).toEqual(['stu-owner', 'stu-other']);

      const revokeRes = await fetch(`${baseUrl}/api/guardian/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkId: 'lnk-1', consentStatus: 'revoked' }),
      });
      expect(revokeRes.status).toBe(200);
      const revokeJson = await revokeRes.json();
      expect(revokeJson.linkedStudentIds).toEqual(['stu-other']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('Phase 4: Conflict-Free Bay Scheduling & EN/FR Parity', () => {
  it('blocks faulty benches and overlapping reservations while allowing back-to-back slots', () => {
    const existing: LabReservationRecord[] = [
      {
        id: 'res-1',
        assetId: 'bench-a1',
        assetTag: 'BENCH-A1',
        bay: 'Bay-01',
        reservedByUid: 'tech-1',
        reservedByName: 'Elena Rostova',
        purpose: 'VLAN Trunking Assessment',
        startIso: '2026-06-01T09:00:00.000Z',
        endIso: '2026-06-01T11:00:00.000Z',
        status: 'scheduled',
        createdAt: '2026-05-30T00:00:00.000Z',
        updatedAt: '2026-05-30T00:00:00.000Z',
      },
    ];

    const faultyResult = validateBayReservation({
      candidate: {
        assetId: 'bench-a2',
        bay: 'Bay-02',
        purpose: 'Switch Replacement',
        startIso: '2026-06-01T09:00:00.000Z',
        endIso: '2026-06-01T10:00:00.000Z',
      },
      asset: {
        id: 'bench-a2',
        assetTag: 'BENCH-A2',
        name: 'Catalyst Bay 2',
        bay: 'Bay-02',
        status: 'faulty',
      },
      existingReservations: existing,
    });
    expect(faultyResult.valid).toBe(false);
    expect(faultyResult.reasonCode).toBe('ASSET_FAULTY');

    const conflictResult = validateBayReservation({
      candidate: {
        assetId: 'bench-a1',
        bay: 'Bay-01',
        purpose: 'OSPF Lab',
        startIso: '2026-06-01T10:30:00.000Z',
        endIso: '2026-06-01T12:00:00.000Z',
      },
      asset: {
        id: 'bench-a1',
        assetTag: 'BENCH-A1',
        name: 'Catalyst Bay 1',
        bay: 'Bay-01',
        status: 'online',
      },
      existingReservations: existing,
    });
    expect(conflictResult.valid).toBe(false);
    expect(conflictResult.reasonCode).toBe('TIME_CONFLICT');

    // Back-to-back starting exactly at 11:00 -> valid
    const backToBack = validateBayReservation({
      candidate: {
        assetId: 'bench-a1',
        bay: 'Bay-01',
        purpose: 'Afternoon Hardware Build',
        startIso: '2026-06-01T11:00:00.000Z',
        endIso: '2026-06-01T13:00:00.000Z',
      },
      asset: {
        id: 'bench-a1',
        assetTag: 'BENCH-A1',
        name: 'Catalyst Bay 1',
        bay: 'Bay-01',
        status: 'online',
      },
      existingReservations: existing,
    });
    expect(backToBack.valid).toBe(true);
  });

  it('includes all Phase 4 EN and FR translation keys with non-empty strings', () => {
    const requiredKeys = [
      'exam.modePractice',
      'exam.modeTimedDrill',
      'exam.modeCertExam',
      'exam.startOfficial',
      'exam.submitExam',
      'voice.holdToAsk',
      'voice.recording',
      'orgInvites.title',
      'orgInvites.claimBtn',
      'billing.generateInvoice',
      'billing.printInvoice',
      'consent.title',
      'consent.grantBtn',
      'consent.revokeBtn',
      'consent.printDigest',
      'portal.labSchedule',
      'labSchedule.title',
      'labSchedule.bookBtn',
    ];
    for (const key of requiredKeys) {
      expect(translations[key]?.en?.trim().length).toBeGreaterThan(0);
      expect(translations[key]?.fr?.trim().length).toBeGreaterThan(0);
    }
  });
});
