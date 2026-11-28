import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import express from 'express';
import { createApiApp } from '../server/app';
import { createSyncRouter } from '../server/routes/sync';
import {
  OFFLINE_LAB_PACK,
  OFFLINE_PACK_MANIFEST_VERSION,
  T568B_CANONICAL_ORDER,
  evaluateLabAttempt,
} from '../shared/offlineLabs';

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

describe('Offline 8-Lab Pack & Deterministic Rubric Evaluator', () => {
  it('contains 8 self-contained labs (5 network + 3 hardware) with bilingual copy and 3-tier hints', () => {
    expect(OFFLINE_LAB_PACK).toHaveLength(8);
    const networkLabs = OFFLINE_LAB_PACK.filter((l) => l.category === 'network');
    const hardwareLabs = OFFLINE_LAB_PACK.filter((l) => l.category === 'hardware');
    expect(networkLabs).toHaveLength(5);
    expect(hardwareLabs).toHaveLength(3);

    for (const lab of OFFLINE_LAB_PACK) {
      expect(lab.title.en.length).toBeGreaterThan(5);
      expect(lab.title.fr.length).toBeGreaterThan(5);
      expect(lab.hints).toHaveLength(3);
      expect(lab.hints.map((h) => h.tier)).toEqual([1, 2, 3]);
    }
  });

  it('deterministically scores passing and failing attempts across all 8 offline labs', () => {
    const passingPayloads: Record<string, Parameters<typeof evaluateLabAttempt>[1]> = {
      'lab-vlan-trunking-01': {
        commands: [
          'configure terminal',
          'interface g0/1',
          'switchport mode trunk',
          'switchport trunk native vlan 99',
          'show interfaces trunk',
        ],
      },
      'lab-subnet-vlsm-02': {
        commands: [
          'configure terminal',
          'interface g0/0',
          'ip address 192.168.10.65 255.255.255.192',
          'no shutdown',
          'ping 192.168.10.70',
        ],
      },
      'lab-cabling-ping-03': {
        pinOrder: [...T568B_CANONICAL_ORDER],
        actions: ['crimp_rj45', 'test_wiremap', 'run_icmp_ping'],
      },
      'lab-switch-sec-04': {
        commands: [
          'configure terminal',
          'interface g0/2',
          'shutdown',
          'no shutdown',
          'switchport port-security',
          'switchport port-security maximum 2',
          'show port-security',
        ],
      },
      'lab-ospf-adj-05': {
        commands: [
          'configure terminal',
          'router ospf 1',
          'no network 10.10.0.0 0.0.0.3 area 1',
          'network 10.10.0.0 0.0.0.3 area 0',
          'show ip ospf neighbor',
        ],
      },
      'lab-hw-post-06': {
        actions: ['inspect_post_code', 'connect_esd_strap', 'reseat_dimm_b2', 'run_post_verify'],
      },
      'lab-hw-psu-07': {
        actions: ['bridge_ps_on', 'probe_12v_rail', 'probe_5v_3v_rails', 'replace_psu_verify'],
      },
      'lab-hw-storage-08': {
        actions: ['smart_ctl_scan', 'clone_healthy_nvme', 'rebuild_efi_bcd', 'verify_os_boot'],
      },
    };

    for (const lab of OFFLINE_LAB_PACK) {
      const passRes = evaluateLabAttempt(lab.id, passingPayloads[lab.id]);
      expect(passRes.score).toBe(100);
      expect(passRes.passed).toBe(true);

      const failRes = evaluateLabAttempt(lab.id, { commands: [], actions: [], pinOrder: [] });
      expect(failRes.score).toBe(0);
      expect(failRes.passed).toBe(false);
    }
  });
});

describe('Offline Sync Endpoints (/api/sync/manifest & /api/sync/attempts)', () => {
  let publicServer: Server;
  let publicUrl: string;
  let syncServer: Server;
  let syncUrl: string;
  let stub: ReturnType<typeof createInMemoryFirestoreStub>;
  const audits: Array<Record<string, unknown>> = [];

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
    const syncApp = express();
    syncApp.use(express.json());
    syncApp.use(
      '/api/sync',
      createSyncRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'student-offline-1',
            email: 'alex@netmentor.io',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
        auditWriter: async (_db, entry) => {
          const full = {
            id: `audit-${audits.length + 1}`,
            merkleHash: '0xtest',
            timestamp: new Date().toISOString(),
            ...entry,
          };
          audits.push(full as unknown as Record<string, unknown>);
          return full;
        },
      })
    );

    await new Promise<void>((resolve) => {
      syncServer = syncApp.listen(0, '127.0.0.1', () => {
        const addr = syncServer.address() as { port: number };
        syncUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await Promise.all([
      new Promise<void>((resolve) => publicServer.close(() => resolve())),
      new Promise<void>((resolve) => syncServer.close(() => resolve())),
    ]);
  });

  it('serves the canonical manifest of 8 labs at GET /api/sync/manifest', async () => {
    const res = await fetch(`${publicUrl}/api/sync/manifest`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.manifestVersion).toBe(OFFLINE_PACK_MANIFEST_VERSION);
    expect(body.labs).toHaveLength(8);
    expect(body.courses).toHaveLength(2);
  });

  it('rejects unauthenticated POST /api/sync/attempts with 401', async () => {
    const res = await fetch(`${publicUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'att-unauth-1',
            type: 'lab_attempt',
            contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
            payload: { labId: 'lab-vlan-trunking-01', commands: [] },
          },
        ],
      }),
    });
    expect(res.status).toBe(401);
  });

  it('ignores client-tampered localScore and deterministically re-grades from command log', async () => {
    const res = await fetch(`${syncUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'att-tampered-1',
            type: 'lab_attempt',
            contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
            payload: {
              labId: 'lab-vlan-trunking-01',
              commands: ['show version'], // Insufficient to earn points
              localScore: 100,
              passed: true,
              deviceId: 'dev-test-1',
            },
          },
        ],
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results[0]).toMatchObject({
      attemptId: 'att-tampered-1',
      status: 'synced',
      officialScore: 0,
      passed: false,
    });

    const sub = stub.collections.get('lab_submissions')?.get('att-tampered-1');
    expect(sub?.score).toBe(0);
    expect(sub?.status).toBe('graded');

    const grade = stub.collections.get('grades')?.get('grade-att-tampered-1');
    expect(grade?.score).toBe(0);
    expect(grade?.syncedFromOffline).toBe(true);
  });

  it('awards official grade on valid log replay, supports idempotency, and flags version conflicts', async () => {
    const validRes = await fetch(`${syncUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'att-valid-1',
            type: 'lab_attempt',
            contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
            payload: {
              labId: 'lab-hw-psu-07',
              actions: ['bridge_ps_on', 'probe_12v_rail', 'probe_5v_3v_rails', 'replace_psu_verify'],
              deviceId: 'dev-test-1',
            },
          },
          {
            attemptId: 'att-stale-1',
            type: 'lab_attempt',
            contentVersion: '2024.01.0',
            payload: {
              labId: 'lab-hw-psu-07',
              actions: ['bridge_ps_on'],
              deviceId: 'dev-test-1',
            },
          },
        ],
      }),
    });

    expect(validRes.status).toBe(200);
    const body = await validRes.json();
    expect(body.results[0]).toMatchObject({
      attemptId: 'att-valid-1',
      status: 'synced',
      officialScore: 100,
      passed: true,
    });
    expect(body.results[1]).toMatchObject({
      attemptId: 'att-stale-1',
      status: 'conflict',
      serverState: {
        canonicalVersion: OFFLINE_PACK_MANIFEST_VERSION,
        serverSummary: {
          labId: 'lab-hw-psu-07',
        },
      },
    });

    const userDoc = stub.collections.get('users')?.get('student-offline-1');
    expect(userDoc?.completedLabs).toBe(1);

    const flaggedSub = stub.collections.get('lab_submissions')?.get('att-stale-1');
    expect(flaggedSub?.status).toBe('flagged');

    // Idempotent replay check
    const replayRes = await fetch(`${syncUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'att-valid-1',
            type: 'lab_attempt',
            contentVersion: OFFLINE_PACK_MANIFEST_VERSION,
            payload: { labId: 'lab-hw-psu-07', actions: [] },
          },
        ],
      }),
    });
    const replayBody = await replayRes.json();
    expect(replayBody.results[0]).toMatchObject({
      attemptId: 'att-valid-1',
      status: 'synced',
      officialScore: 100,
      message: 'Already verified (idempotent replay)',
    });
  });

  it('persists course_progress lesson notes and profile_update while rejecting student access to staff sync mutations', async () => {
    const res = await fetch(`${syncUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'prog-note-1',
            type: 'course_progress',
            payload: {
              courseId: 'ccna-200-301',
              lessonId: 'les-ospf-01',
              lessonTitle: 'OSPF Areas',
              completed: true,
              noteText: 'Remember MTU must match across DR/BDR interfaces.',
            },
          },
          {
            attemptId: 'prof-upd-1',
            type: 'profile_update',
            payload: {
              displayName: 'Alex Mercer CCNA',
              enrolledTrack: 'Cisco CCNA',
              preferredLanguage: 'fr',
            },
          },
          {
            attemptId: 'stu-forbid-grade',
            type: 'instructor_grade',
            payload: { submissionId: 'sub-1', studentId: 'stu-1', score: 100, action: 'grade_sign' },
          },
          {
            attemptId: 'stu-forbid-equip',
            type: 'lab_equipment_update',
            payload: { assetId: 'BENCH-A01', status: 'faulty' },
          },
          {
            attemptId: 'stu-forbid-org',
            type: 'org_seat_action',
            payload: { action: 'invite', memberId: 'tm-x', email: 'x@corp.com' },
          },
          {
            attemptId: 'stu-forbid-guard',
            type: 'guardian_ack',
            payload: { action: 'update_rules', attFloor: 80, failThreshold: 2 },
          },
        ],
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results[0]).toMatchObject({ attemptId: 'prog-note-1', status: 'synced' });
    expect(body.results[1]).toMatchObject({ attemptId: 'prof-upd-1', status: 'synced' });
    expect(body.results[2]).toMatchObject({ attemptId: 'stu-forbid-grade', status: 'failed' });
    expect(body.results[3]).toMatchObject({ attemptId: 'stu-forbid-equip', status: 'failed' });
    expect(body.results[4]).toMatchObject({ attemptId: 'stu-forbid-org', status: 'failed' });
    expect(body.results[5]).toMatchObject({ attemptId: 'stu-forbid-guard', status: 'failed' });

    const noteDoc = stub.collections.get('lesson_notes')?.get('student-offline-1_les-ospf-01');
    expect(noteDoc?.text).toBe('Remember MTU must match across DR/BDR interfaces.');
    const userDoc = stub.collections.get('users')?.get('student-offline-1');
    expect(userDoc?.preferredLanguage).toBe('fr');
  });
});

describe('Phase 1 Multi-Portal Staff Sync RBAC & Public Inquiries API', () => {
  let activeRole: 'instructor' | 'lab_tech' | 'org_manager' | 'guardian' = 'instructor';
  let staffServer: Server;
  let staffUrl: string;
  let publicAppServer: Server;
  let publicAppUrl: string;
  let stub: ReturnType<typeof createInMemoryFirestoreStub>;

  beforeAll(async () => {
    stub = createInMemoryFirestoreStub();
    const staffApp = express();
    staffApp.use(express.json());
    staffApp.use(
      '/api/sync',
      createSyncRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: `staff-${activeRole}-1`,
            email: `${activeRole}@netmentor.io`,
            emailVerified: true,
            role: activeRole,
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
        auditWriter: async (_db, entry) => ({
          id: 'aud-staff-1',
          merkleHash: '0xstaff',
          timestamp: new Date().toISOString(),
          ...entry,
        }),
      })
    );

    const pubApp = createApiApp();
    await Promise.all([
      new Promise<void>((resolve) => {
        staffServer = staffApp.listen(0, '127.0.0.1', () => {
          const addr = staffServer.address() as { port: number };
          staffUrl = `http://127.0.0.1:${addr.port}`;
          resolve();
        });
      }),
      new Promise<void>((resolve) => {
        publicAppServer = pubApp.listen(0, '127.0.0.1', () => {
          const addr = publicAppServer.address() as { port: number };
          publicAppUrl = `http://127.0.0.1:${addr.port}`;
          resolve();
        });
      }),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      new Promise<void>((resolve) => staffServer.close(() => resolve())),
      new Promise<void>((resolve) => publicAppServer.close(() => resolve())),
    ]);
  });

  it('validates and records public enrollment and enterprise demo inquiries at POST /api/public/inquiries', async () => {
    const invalidRes = await fetch(`${publicAppUrl}/api/public/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inquiryType: 'enrollment',
        fullName: '',
        email: 'not-an-email',
        track: '',
      }),
    });
    expect(invalidRes.status).toBe(400);

    const enrollRes = await fetch(`${publicAppUrl}/api/public/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId: 'inq-enroll-test-1',
        inquiryType: 'enrollment',
        fullName: 'Maya Lin',
        email: 'maya.lin@example.org',
        track: 'Cisco CCNA',
        experienceLevel: 'Intermediate',
      }),
    });
    expect(enrollRes.status).toBe(201);
    const enrollBody = await enrollRes.json();
    expect(enrollBody).toMatchObject({ ok: true, id: 'inq-enroll-test-1' });

    const demoRes = await fetch(`${publicAppUrl}/api/public/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId: 'inq-demo-test-1',
        inquiryType: 'enterprise_demo',
        fullName: 'Jordan Vance',
        email: 'jordan@acme.io',
        track: 'Team Workforce Upskilling',
        companyName: 'Acme Corp',
        teamSize: 50,
        estimatedMonthlyUsd: 4250,
      }),
    });
    expect(demoRes.status).toBe(201);
    const demoBody = await demoRes.json();
    expect(demoBody).toMatchObject({ ok: true, id: 'inq-demo-test-1' });
  });

  it('allows authorized staff roles to sync instructor, lab_tech, org_manager, and guardian mutations', async () => {
    activeRole = 'instructor';
    const instRes = await fetch(`${staffUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'inst-grade-1',
            type: 'instructor_grade',
            payload: { submissionId: 'sub-8812', studentId: 'stu-1', studentName: 'Alex', labTitle: 'OSPF', score: 92, action: 'grade_sign' },
          },
          {
            attemptId: 'inst-att-1',
            type: 'instructor_attendance',
            payload: { cohortId: 'CCNA-1', studentId: 'stu-1', studentName: 'Alex', date: '2026-11-16', status: 'present' },
          },
          {
            attemptId: 'inst-lab-1',
            type: 'instructor_lab_draft',
            payload: { labDraftId: 'LAB-OSPF-9', title: 'OSPF Lab', yamlContent: 'lab_id: "LAB-OSPF-9"' },
          },
        ],
      }),
    });
    const instBody = await instRes.json();
    expect(instBody.results.every((r: { status: string }) => r.status === 'synced')).toBe(true);

    activeRole = 'lab_tech';
    const labRes = await fetch(`${staffUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'lab-eq-1',
            type: 'lab_equipment_update',
            payload: { assetId: 'BENCH-A03', assetName: 'Bench Alpha-03', status: 'online', bay: 'Alpha' },
          },
          {
            attemptId: 'lab-maint-1',
            type: 'lab_maintenance_log',
            payload: { logId: 'maint-1', assetId: 'BENCH-A03', title: 'PSU swapped', severity: 'low', status: 'resolved' },
          },
          {
            attemptId: 'lab-spares-1',
            type: 'lab_spares_adjust',
            payload: { action: 'approve_po', targetId: 'PO-2025-081', sku: 'PO-2025-081', itemName: 'Cat6 Spares', quantityDelta: 1 },
          },
        ],
      }),
    });
    const labBody = await labRes.json();
    expect(labBody.results.every((r: { status: string }) => r.status === 'synced')).toBe(true);

    activeRole = 'org_manager';
    const orgRes = await fetch(`${staffUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'org-seat-1',
            type: 'org_seat_action',
            payload: { action: 'invite', memberId: 'tm-99', email: 'new.eng@nexusglobal.com', roleLabel: 'NOC Tier 1' },
          },
        ],
      }),
    });
    const orgBody = await orgRes.json();
    expect(orgBody.results[0].status).toBe('synced');

    activeRole = 'guardian';
    const guardRes = await fetch(`${staffUrl}/api/sync/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempts: [
          {
            attemptId: 'guard-ack-1',
            type: 'guardian_ack',
            payload: { action: 'update_rules', emailAlerts: true, smsAlerts: true, webhookAlerts: false, attFloor: 85, failThreshold: 2 },
          },
        ],
      }),
    });
    const guardBody = await guardRes.json();
    expect(guardBody.results[0].status).toBe('synced');
  });
});
