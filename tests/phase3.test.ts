import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import express from 'express';
import { createApiApp } from '../server/app';
import { createSyncRouter } from '../server/routes/sync';
import { createTutorRouter } from '../server/routes/tutor';
import { evaluateHardware3dAttempt } from '../shared/hardwareScenarios';
import { computeCohortAnalytics, formatCohortAnalyticsCsv } from '../shared/cohortAnalytics';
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
              const matches: Array<{ data: () => Record<string, unknown> }> = [];
              for (const docData of col.values()) {
                if (docData[field] === value) {
                  matches.push({ data: () => ({ ...docData }) });
                }
              }
              return {
                docs: matches,
                forEach(cb: (d: { data: () => Record<string, unknown> }) => void) {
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

describe('Phase 3: 3D Hardware Lab Deterministic Verifier & Maintenance Cert Auto-Issuance', () => {
  it('enforces ESD wrist-strap grounding, deducts -15 per violation, and passes clean guided replay', () => {
    // Attempt swap_reseat BEFORE grounding ESD strap -> blocked & penalized
    const unsafe = evaluateHardware3dAttempt({
      scenarioId: 'psu_12v_sag',
      assemblyId: 'atx_bench',
      actions: [
        { toolUsed: 'multimeter', partId: 'psu_unit' },
        { toolUsed: 'swap_reseat', partId: 'psu_unit' },
      ],
    });
    expect(unsafe).not.toBeNull();
    expect(unsafe!.passed).toBe(false);
    expect(unsafe!.esdGrounded).toBe(false);
    expect(unsafe!.esdViolationCount).toBe(1);
    expect(unsafe!.score).toBe(10); // 25 pts (probe_fault_rail) - 15 penalty = 10

    // Clean full guided run -> 100%, passed=true, 0 ESD violations
    const clean = evaluateHardware3dAttempt({
      scenarioId: 'psu_12v_sag',
      assemblyId: 'atx_bench',
      actions: [
        { toolUsed: 'esd_strap', partId: 'bench_chassis' },
        { toolUsed: 'multimeter', partId: 'atx_harness' },
        { toolUsed: 'swap_reseat', partId: 'psu_unit' },
        { toolUsed: 'multimeter', partId: 'psu_unit' },
      ],
    });
    expect(clean).not.toBeNull();
    expect(clean!.passed).toBe(true);
    expect(clean!.esdGrounded).toBe(true);
    expect(clean!.esdViolationCount).toBe(0);
    expect(clean!.score).toBe(100);
    expect(clean!.stepsCompleted).toHaveLength(4);
  });

  it('verifies hardware_3d runs via POST /api/sync/attempts, writes server-verified sim runs, and auto-issues CompTIA A+ certificate', async () => {
    const stub = createInMemoryFirestoreStub();
    await stub.db.collection('users').doc('stu-hw-phase3').set({
      uid: 'stu-hw-phase3',
      displayName: 'Nadia Benali',
      email: 'nadia@netmentor.io',
      role: 'student',
      enrolledTrack: 'maintenance',
    });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/sync',
      createSyncRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-hw-phase3',
            email: 'nadia@netmentor.io',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
        auditWriter: async () => ({
          id: 'aud-hw-1',
          merkleHash: '0xhw1',
          timestamp: new Date().toISOString(),
          actorUid: 'stu-hw-phase3',
          actor: 'nadia@netmentor.io',
          actorRole: 'student',
          action: 'OFFLINE_3D_LAB_VERIFIED',
          target: '3d-hw',
          reason: 'test',
          status: 'SUCCESS',
        }),
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/sync/attempts`;

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attempts: [
            {
              attemptId: 'att-3d-psu-1',
              type: 'hardware_3d',
              contentVersion: 'hardware-3d-v1',
              payload: {
                scenarioId: 'psu_12v_sag',
                assemblyId: 'atx_bench',
                actions: [
                  { toolUsed: 'esd_strap', partId: 'bench_chassis' },
                  { toolUsed: 'multimeter', partId: 'atx_harness' },
                  { toolUsed: 'swap_reseat', partId: 'psu_unit' },
                  { toolUsed: 'multimeter', partId: 'psu_unit' },
                ],
              },
            },
            {
              attemptId: 'att-3d-dimm-2',
              type: 'hardware_3d',
              contentVersion: 'hardware-3d-v1',
              payload: {
                scenarioId: 'dimm_post_55',
                assemblyId: 'atx_bench',
                actions: [
                  { toolUsed: 'esd_strap', partId: 'bench_chassis' },
                  { toolUsed: 'inspect', partId: 'post_display' },
                  { toolUsed: 'swap_reseat', partId: 'dimm_b2' },
                  { toolUsed: 'inspect', partId: 'post_display' },
                ],
              },
            },
          ],
        }),
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.results).toHaveLength(2);
      expect(body.results[0]).toMatchObject({
        attemptId: 'att-3d-psu-1',
        status: 'synced',
        officialScore: 100,
        passed: true,
        canonicalLabId: '3d-hw-psu-12v-sag',
      });
      expect(body.results[1]).toMatchObject({
        attemptId: 'att-3d-dimm-2',
        status: 'synced',
        officialScore: 100,
        passed: true,
        canonicalLabId: '3d-hw-dimm-post-55',
      });

      // Verified hardware_sim_runs & grades persisted
      const simRuns = Array.from(stub.collections.get('hardware_sim_runs')?.values() || []);
      expect(simRuns).toHaveLength(2);
      expect(simRuns.every((r) => r.verifiedByServer === true)).toBe(true);
      expect(stub.collections.get('grades')?.size).toBe(2);

      // CompTIA A+ Maintenance certificate automatically minted (>= 2 passed maintenance labs)
      expect(Array.isArray(body.issuedCertificates)).toBe(true);
      expect(body.issuedCertificates).toHaveLength(1);
      expect(body.issuedCertificates[0].trackTitle).toBe(
        'CompTIA A+ Hardware & Diagnostics Specialist'
      );
      expect(body.issuedCertificates[0].hash).toMatch(/^nm-mai-/);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('Phase 3: Multimodal CLI Diagnostic Endpoint Validation & Admin Kill-Switch', () => {
  let publicServer: Server;
  let publicUrl: string;
  let authedServer: Server;
  let authedUrl: string;
  let stub: ReturnType<typeof createInMemoryFirestoreStub>;

  // 1x1 transparent PNG base64
  const TINY_PNG_B64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  beforeAll(async () => {
    const publicApp = createApiApp();
    await new Promise<void>((resolve) => {
      publicServer = publicApp.listen(0, '127.0.0.1', () => {
        publicUrl = `http://127.0.0.1:${(publicServer.address() as { port: number }).port}`;
        resolve();
      });
    });

    stub = createInMemoryFirestoreStub();
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: true,
      aiMaxRequestsPerWindow: 25,
      aiRateWindowMinutes: 1,
    });

    const authedApp = express();
    authedApp.use(express.json({ limit: '6mb' }));
    authedApp.use(
      '/api/tutor',
      createTutorRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-diag-1',
            email: 'diag@netmentor.io',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
      })
    );
    await new Promise<void>((resolve) => {
      authedServer = authedApp.listen(0, '127.0.0.1', () => {
        authedUrl = `http://127.0.0.1:${(authedServer.address() as { port: number }).port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await Promise.all([
      new Promise<void>((resolve) => publicServer.close(() => resolve())),
      new Promise<void>((resolve) => authedServer.close(() => resolve())),
    ]);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${publicUrl}/api/tutor/analyze-cli`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logDump: 'show ip ospf neighbor' }),
    });
    expect(res.status).toBe(401);
  });

  it('rejects unsupported MIME types (400) and > 3MB images (400)', async () => {
    const badMime = await fetch(`${authedUrl}/api/tutor/analyze-cli`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logDump: 'show vlan brief',
        imageBase64: TINY_PNG_B64,
        imageMimeType: 'image/gif',
      }),
    });
    expect(badMime.status).toBe(400);
    const badMimeBody = await badMime.json();
    expect(badMimeBody.code).toBe('INVALID_IMAGE_MIME');

    // > 3MB decoded byte length (4.2M base64 chars -> ~3.15MB)
    const oversizedB64 = Buffer.alloc(3_200_000, 1).toString('base64');
    const tooLarge = await fetch(`${authedUrl}/api/tutor/analyze-cli`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logDump: 'POST 0x55',
        imageBase64: oversizedB64,
        imageMimeType: 'image/png',
      }),
    });
    expect(tooLarge.status).toBe(400);
    const tooLargeBody = await tooLarge.json();
    expect(tooLargeBody.code).toBe('IMAGE_TOO_LARGE');
  });

  it('enforces System Admin AI kill-switch (503 AI_DISABLED_BY_ADMIN) and returns structured multimodal diagnostics when active', async () => {
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: false,
      aiMaxRequestsPerWindow: 25,
      aiRateWindowMinutes: 1,
    });

    const pausedRes = await fetch(`${authedUrl}/api/tutor/analyze-cli`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logDump: '%OSPF-5-ADJCHG: EXSTART neighbor stuck',
      }),
    });
    expect(pausedRes.status).toBe(503);
    const pausedJson = await pausedRes.json();
    expect(pausedJson.code).toBe('AI_DISABLED_BY_ADMIN');

    // Re-enable AI Tutor and verify structured response with CLI + screenshot
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: true,
      aiMaxRequestsPerWindow: 25,
      aiRateWindowMinutes: 1,
    });

    const okRes = await fetch(`${authedUrl}/api/tutor/analyze-cli`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logDump: 'R1# show ip ospf neighbor\n10.0.0.2 0 EXSTART/DR Gi0/1 MTU mismatch',
        environmentType: 'Cisco IOS-XE Router',
        imageBase64: TINY_PNG_B64,
        imageMimeType: 'image/png',
        language: 'en',
      }),
    });
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.hasImage).toBe(true);
    expect(['critical', 'high', 'medium', 'low']).toContain(okJson.severity);
    expect(typeof okJson.rootCauseSummary).toBe('string');
    expect(okJson.rootCauseSummary.length).toBeGreaterThan(5);
    expect(Array.isArray(okJson.findings)).toBe(true);
    expect(okJson.findings.length).toBeGreaterThan(0);
    expect(Array.isArray(okJson.verificationCommands)).toBe(true);
    expect(Array.isArray(okJson.socraticQuestions)).toBe(true);
    expect(typeof okJson.analysis).toBe('string');

    // Recorded usage telemetry in ai_usage_logs
    const usageLogs = Array.from(stub.collections.get('ai_usage_logs')?.values() || []);
    expect(usageLogs.some((l) => l.status === 'disabled_by_policy')).toBe(true);
    expect(usageLogs.some((l) => l.status === 'ok' && l.surface === 'tutor_multimodal')).toBe(true);
  });
});

describe('Phase 3: Cohort Analytics & Bilingual EN/FR Parity', () => {
  it('computes cohort metrics, at-risk filtering, and CSV export accurately', () => {
    const summary = computeCohortAnalytics({
      cohorts: [
        {
          id: 'coh-net-1',
          name: 'CCNA Spring Cohort',
          code: 'CCNA-26A',
          track: 'networking',
          instructorId: 'inst-1',
          studentIds: ['s1', 's2'],
          status: 'active',
          createdAt: '2026-01-10',
          updatedAt: '2026-01-10',
        },
      ],
      students: [
        { id: 's1', name: 'Alice', email: 'alice@edu.io', track: 'networking', certReadiness: 90 },
        { id: 's2', name: 'Bob', email: 'bob@edu.io', track: 'networking', certReadiness: 50 },
        { id: 's3', name: 'Claire', email: 'claire@edu.io', track: 'maintenance', certReadiness: 80 },
      ],
      submissions: [
        { id: 'sub1', studentId: 's1', score: 92, maxScore: 100, status: 'graded' },
        { id: 'sub2', studentId: 's2', score: 45, maxScore: 100, status: 'graded' },
      ],
      grades: [
        { id: 'g1', studentId: 's1', score: 92 },
        { id: 'g2', studentId: 's2', score: 58 },
      ],
      quizAttempts: [
        { id: 'q1', userId: 's1', passed: true },
        { id: 'q2', userId: 's2', passed: false },
      ],
      certificates: [
        { id: 'c1', studentId: 's1', status: 'AUTHENTIC', trackTitle: 'Cisco CCNA Specialist' },
        { id: 'c2', studentId: 's3', status: 'REVOKED', trackTitle: 'CompTIA A+ Specialist' },
      ],
      selectedCohortId: 'coh-net-1',
    });

    expect(summary.totalStudents).toBe(2);
    expect(summary.avgReadiness).toBe(70);
    expect(summary.quizPassRate).toBe(50);
    expect(summary.labPassRate).toBe(50);
    expect(summary.avgGrade).toBe(75);
    expect(summary.authenticCertsCount).toBe(1);
    expect(summary.atRiskStudents.map((s) => s.id)).toEqual(['s2']);

    const csv = formatCohortAnalyticsCsv(summary);
    expect(csv).toContain('CohortID,Code,Name,Track,Status');
    expect(csv).toContain('"coh-net-1","CCNA-26A","CCNA Spring Cohort","networking","active","2","70%","50%","50%","75%","1"');
  });

  it('guarantees every translation key in LanguageContext has non-empty EN and FR strings', () => {
    const keys = Object.keys(translations);
    expect(keys.length).toBeGreaterThan(200);
    for (const key of keys) {
      const entry = translations[key];
      expect(typeof entry.en, `Missing en translation for ${key}`).toBe('string');
      expect(typeof entry.fr, `Missing fr translation for ${key}`).toBe('string');
      expect(entry.en.trim().length, `Empty en string for ${key}`).toBeGreaterThan(0);
      expect(entry.fr.trim().length, `Empty fr string for ${key}`).toBeGreaterThan(0);
    }
  });
});
