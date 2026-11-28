import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import express from 'express';
import { createApiApp } from '../server/app';
import { createSyncRouter } from '../server/routes/sync';
import { createCertificatesRouter } from '../server/routes/certificates';
import { createVerifyRouter } from '../server/routes/verify';
import {
  authoredLabToOfflineDefinition,
  evaluateAuthoredYamlAttempt,
  parseAuthoredLabYaml,
  simulateAuthoredCliOutput,
} from '../shared/authoredLabRunner';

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

const SAMPLE_OSPF_YAML = `
lab_id: "LAB-NET-99"
title: "CCNA OSPF EXSTART MTU Mismatch Remediation"
target_certification: "Cisco CCNA 200-301"
duration_minutes: 25
topology:
  - hostname: "R1-CORE"
    area: "0"
    interfaces:
      - name: "Gi0/1"
        ip: "10.0.0.1/30"
        peer: "R2-EDGE"
  - hostname: "R2-EDGE"
    area: "0"
    interfaces:
      - name: "Gi0/1"
        ip: "10.0.0.2/30"
        peer: "R1-CORE"
injected_fault:
  type: "MTU_MISMATCH"
  target_interface: "R1-CORE:Gi0/1"
  local_mtu: 1400
  peer_mtu: 1500
rubrics:
  - id: "r1"
    description: "Diagnose OSPF EXSTART MTU mismatch on R1-CORE"
    points: 30
  - id: "r2"
    description: "Align interface Gi0/1 MTU to 1500 in configuration terminal"
    points: 40
  - id: "r3"
    description: "Verify neighbor FULL adjacency with show or ping"
    points: 30
`;

describe('Phase 2: Authored YAML Lab Runner & Evaluator', () => {
  it('parses authored YAML into topology, fault profile, and offline definition', () => {
    const parsed = parseAuthoredLabYaml(SAMPLE_OSPF_YAML);
    expect(parsed.labId).toBe('LAB-NET-99');
    expect(parsed.routers).toHaveLength(2);
    expect(parsed.fault.type).toBe('MTU_MISMATCH');
    expect(parsed.fault.targetInterface).toBe('R1-CORE:Gi0/1');
    expect(parsed.rubrics).toHaveLength(3);

    const def = authoredLabToOfflineDefinition({
      id: 'authored-ospf-99',
      title: 'CCNA OSPF EXSTART MTU Mismatch Remediation',
      track: 'networking',
      yamlContent: SAMPLE_OSPF_YAML,
      updatedAt: '2026-11-20T12:00:00Z',
    });
    expect(def.id).toBe('authored-ospf-99');
    expect(def.category).toBe('network');
    expect(def.cliHostname).toBe('R1-CORE');
    expect(def.hints).toHaveLength(3);
  });

  it('deterministically evaluates passing and failing authored YAML command logs', () => {
    const passing = evaluateAuthoredYamlAttempt(
      SAMPLE_OSPF_YAML,
      {
        commands: [
          'show ip ospf neighbor',
          'configure terminal',
          'interface Gi0/1',
          'ip mtu 1500',
          'end',
          'ping 10.0.0.2',
        ],
      },
      'authored-ospf-99'
    );
    expect(passing.score).toBe(100);
    expect(passing.passed).toBe(true);

    const cliLines = simulateAuthoredCliOutput(
      SAMPLE_OSPF_YAML,
      'ip mtu 1500',
      [
        'show ip ospf neighbor',
        'configure terminal',
        'interface Gi0/1',
        'ip mtu 1500',
        'ping 10.0.0.2',
      ],
      'authored-ospf-99'
    );
    expect(cliLines.some((l) => l.includes('EXSTART -> FULL'))).toBe(true);

    const failing = evaluateAuthoredYamlAttempt(
      SAMPLE_OSPF_YAML,
      {
        commands: ['show ip ospf neighbor'],
      },
      'authored-ospf-99'
    );
    expect(failing.score).toBe(30);
    expect(failing.passed).toBe(false);
  });
});

describe('Phase 2: Server-Signed Certificate Auto-Issuance, RBAC & Verification', () => {
  let publicServer: Server;
  let publicUrl: string;
  let studentServer: Server;
  let studentUrl: string;
  let instructorServer: Server;
  let instructorUrl: string;
  let stub: ReturnType<typeof createInMemoryFirestoreStub>;

  beforeAll(async () => {
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      publicServer = app.listen(0, '127.0.0.1', () => {
        const addr = publicServer.address() as { port: number };
        publicUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    stub = createInMemoryFirestoreStub();

    // Seed published authored networking lab, user profile, guardian consent link, and 1 prior networking submission
    await stub.db.collection('users').doc('student-phase2-1').set({
      uid: 'student-phase2-1',
      displayName: 'Maya Chen',
      email: 'maya@netmentor.io',
      role: 'student',
      enrolledTrack: 'networking',
    });
    await stub.db.collection('guardian_links').doc('link_guard1_student1').set({
      id: 'link_guard1_student1',
      guardianId: 'guardian-phase2-1',
      studentId: 'student-phase2-1',
      consentStatus: 'granted',
    });
    await stub.db.collection('authored_labs').doc('authored-ospf-99').set({
      id: 'authored-ospf-99',
      title: 'CCNA OSPF EXSTART MTU Mismatch Remediation',
      track: 'networking',
      targetCert: 'Cisco CCNA 200-301',
      yamlContent: SAMPLE_OSPF_YAML,
      status: 'published',
      authorUid: 'inst-1',
      updatedAt: '2026-11-20T12:00:00Z',
    });
    await stub.db.collection('lab_submissions').doc('prior-vlan-1').set({
      id: 'prior-vlan-1',
      studentId: 'student-phase2-1',
      labId: 'lab-vlan-trunking-01',
      labTitle: '802.1Q VLAN Trunking Diagnostics',
      score: 95,
      maxScore: 100,
      status: 'graded',
    });

    const studentApp = express();
    studentApp.use(express.json());
    const studentAuth = (
      req: express.Request,
      _res: express.Response,
      next: express.NextFunction
    ) => {
      req.authContext = {
        uid: 'student-phase2-1',
        email: 'maya@netmentor.io',
        emailVerified: true,
        role: 'student',
        status: 'active',
        linkedStudentIds: [],
      };
      next();
    };
    studentApp.use(
      '/api/sync',
      createSyncRouter({
        db: stub.db as never,
        authMiddleware: studentAuth,
        auditWriter: async () => ({
          id: 'audit-stu',
          merkleHash: '0xstu',
          timestamp: new Date().toISOString(),
          actorUid: 'student-phase2-1',
          actor: 'maya@netmentor.io',
          actorRole: 'student',
          action: 'TEST',
          target: 'test',
          reason: 'test',
          status: 'SUCCESS',
        }),
      })
    );
    studentApp.use(
      '/api/certificates',
      createCertificatesRouter({
        db: stub.db as never,
        authMiddleware: studentAuth,
        auditWriter: async () => ({
          id: 'audit-cert',
          merkleHash: '0xcert',
          timestamp: new Date().toISOString(),
          actorUid: 'student-phase2-1',
          actor: 'maya@netmentor.io',
          actorRole: 'student',
          action: 'CERTIFICATE_AUTO_ISSUED',
          target: 'cert',
          reason: 'test',
          status: 'SUCCESS',
        }),
      })
    );
    studentApp.use('/api/verify', createVerifyRouter());

    await new Promise<void>((resolve) => {
      studentServer = studentApp.listen(0, '127.0.0.1', () => {
        const addr = studentServer.address() as { port: number };
        studentUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const instApp = express();
    instApp.use(express.json());
    instApp.use(
      '/api/certificates',
      createCertificatesRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'inst-phase2-1',
            email: 'prof@netmentor.io',
            emailVerified: true,
            role: 'instructor',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
        auditWriter: async () => ({
          id: 'audit-inst',
          merkleHash: '0xinst',
          timestamp: new Date().toISOString(),
          actorUid: 'inst-phase2-1',
          actor: 'prof@netmentor.io',
          actorRole: 'instructor',
          action: 'CERTIFICATE_AUTO_ISSUED',
          target: 'cert',
          reason: 'test',
          status: 'SUCCESS',
        }),
      })
    );
    await new Promise<void>((resolve) => {
      instructorServer = instApp.listen(0, '127.0.0.1', () => {
        const addr = instructorServer.address() as { port: number };
        instructorUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await Promise.all([
      new Promise<void>((resolve) => publicServer.close(() => resolve())),
      new Promise<void>((resolve) => studentServer.close(() => resolve())),
      new Promise<void>((resolve) => instructorServer.close(() => resolve())),
    ]);
  });

  it('rejects unauthenticated POST /api/certificates/evaluate with 401', async () => {
    const res = await fetch(`${publicUrl}/api/certificates/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'student-phase2-1' }),
    });
    expect(res.status).toBe(401);
  });

  it('blocks a student from evaluating another student via POST /api/certificates/evaluate', async () => {
    const res = await fetch(`${studentUrl}/api/certificates/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'other-student-99' }),
    });
    expect(res.status).toBe(403);
  });

  it('re-grades a published authored YAML lab in /api/sync/attempts, auto-issues an HMAC certificate, notifies student & guardian, and verifies at /api/verify/:hash', async () => {
    const res = await fetch(`${studentUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'att-authored-ospf-99',
            type: 'lab_attempt',
            contentVersion: 'authored-1.0',
            payload: {
              labId: 'authored-ospf-99',
              localScore: 12, // tampered low client score should be ignored by server evaluator
              commands: [
                'show ip ospf neighbor',
                'configure terminal',
                'interface Gi0/1',
                'ip mtu 1500',
                'end',
                'ping 10.0.0.2',
              ],
            },
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results).toHaveLength(1);
    expect(body.results[0].status).toBe('synced');
    expect(body.results[0].officialScore).toBe(100);
    expect(body.results[0].passed).toBe(true);

    expect(Array.isArray(body.issuedCertificates)).toBe(true);
    expect(body.issuedCertificates).toHaveLength(1);
    const cert = body.issuedCertificates[0];
    expect(cert.studentName).toBe('Maya Chen');
    expect(cert.trackTitle).toBe('Cisco CCNA & Enterprise Networking Specialist');
    expect(cert.hash).toMatch(/^nm-net-/);

    // Persisted in certificates & bilingual notifications created for both student and consented guardian
    const certCol = stub.collections.get('certificates');
    expect(certCol?.size).toBe(1);

    const notifCol = stub.collections.get('notifications');
    const notifs = Array.from(notifCol?.values() || []);
    expect(notifs.some((n) => n.recipientUid === 'student-phase2-1' && n.category === 'certificate')).toBe(true);
    expect(notifs.some((n) => n.recipientUid === 'guardian-phase2-1' && n.category === 'certificate')).toBe(true);

    // Public verification endpoint returns valid=true
    const verifyRes = await fetch(`${studentUrl}/api/verify/${encodeURIComponent(cert.hash)}`);
    expect(verifyRes.status).toBe(200);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.valid).toBe(true);
    expect(verifyJson.certificate.studentName).toBe('Maya Chen');
  });

  it('is idempotent on repeat POST /api/certificates/evaluate and allows staff cross-student evaluation', async () => {
    const selfRepeatRes = await fetch(`${studentUrl}/api/certificates/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(selfRepeatRes.status).toBe(200);
    const selfJson = await selfRepeatRes.json();
    expect(selfJson.ok).toBe(true);
    expect(selfJson.issued).toHaveLength(0);
    expect(selfJson.alreadyEarned).toContain('Cisco CCNA & Enterprise Networking Specialist');

    const instRes = await fetch(`${instructorUrl}/api/certificates/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'student-phase2-1' }),
    });
    expect(instRes.status).toBe(200);
    const instJson = await instRes.json();
    expect(instJson.ok).toBe(true);
    expect(instJson.eligibleTracks).toContain('Cisco CCNA & Enterprise Networking Specialist');
  });
});
