import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest';
import type { Server } from 'node:http';
import { createApiApp } from '../server/app';
import {
  executeLinkGuardian,
  executeRoleChange,
  RbacAuthAdapter,
  RbacError,
  RbacStoreAdapter,
  RbacUserRecord,
} from '../server/services/rbacService';
import { createRateLimiter } from '../server/middleware/rateLimit';
import express from 'express';

function createMemoryHarness(initialUsers: RbacUserRecord[]) {
  const users = new Map<string, RbacUserRecord>(initialUsers.map((u) => [u.id, { ...u }]));
  const guardianLinks: Array<{ id: string; guardianId: string; studentId: string }> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const claimsLog: Array<{ uid: string; claims: Record<string, unknown> }> = [];
  const revokedTokens: string[] = [];

  const store: RbacStoreAdapter = {
    async getUser(uid) {
      const u = users.get(uid);
      return u ? { ...u } : null;
    },
    async updateUser(uid, data) {
      const existing = users.get(uid);
      if (existing) {
        users.set(uid, { ...existing, ...data } as RbacUserRecord);
      }
    },
    async countActiveSystemAdmins() {
      let count = 0;
      for (const u of users.values()) {
        if (u.role === 'system_admin' && u.status === 'active') count += 1;
      }
      return count;
    },
    async createGuardianLink(link) {
      guardianLinks.push({ id: link.id, guardianId: link.guardianId, studentId: link.studentId });
    },
    async appendAudit(entry) {
      const doc = { id: `audit-${auditLogs.length + 1}`, ...entry, merkleHash: '0xmock' };
      auditLogs.push(doc);
      return { id: doc.id, merkleHash: '0xmock', timestamp: new Date().toISOString() };
    },
  };

  const auth: RbacAuthAdapter = {
    async setCustomUserClaims(uid, claims) {
      claimsLog.push({ uid, claims });
    },
    async revokeRefreshTokens(uid) {
      revokedTokens.push(uid);
    },
  };

  return { users, guardianLinks, auditLogs, claimsLog, revokedTokens, store, auth };
}

describe('RBAC Governance Service (FR-13.1 to FR-13.6)', () => {
  let harness: ReturnType<typeof createMemoryHarness>;

  beforeEach(() => {
    harness = createMemoryHarness([
      { id: 'sys-1', email: 'sys1@netmentor.io', role: 'system_admin', status: 'active' },
      { id: 'sys-2', email: 'sys2@netmentor.io', role: 'system_admin', status: 'active' },
      { id: 'adm-1', email: 'adm1@netmentor.io', role: 'admin', status: 'active' },
      { id: 'pending-1', email: 'pend1@netmentor.io', role: null, status: 'pending' },
      { id: 'stu-1', email: 'stu1@netmentor.io', role: 'student', status: 'active' },
      { id: 'guard-1', email: 'guard1@netmentor.io', role: 'guardian', status: 'active', linkedStudentIds: [] },
    ]);
  });

  it('prevents self-role modification', async () => {
    await expect(
      executeRoleChange(harness.auth, harness.store, {
        actorUid: 'sys-1',
        actorEmail: 'sys1@netmentor.io',
        actorRole: 'system_admin',
        targetUid: 'sys-1',
        newRole: 'student',
        reason: 'Self demote attempt',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'SELF_ROLE_CHANGE_FORBIDDEN' });
  });

  it('allows admin to assign student or guardian, and blocks staff/admin escalation', async () => {
    const ok = await executeRoleChange(harness.auth, harness.store, {
      actorUid: 'adm-1',
      actorEmail: 'adm1@netmentor.io',
      actorRole: 'admin',
      targetUid: 'pending-1',
      newRole: 'student',
      newStatus: 'active',
      reason: 'Approved batch 2026',
    });
    expect(ok.newRole).toBe('student');
    expect(harness.claimsLog[0]).toMatchObject({
      uid: 'pending-1',
      claims: { role: 'student', status: 'active' },
    });
    expect(harness.auditLogs).toHaveLength(1);

    await expect(
      executeRoleChange(harness.auth, harness.store, {
        actorUid: 'adm-1',
        actorEmail: 'adm1@netmentor.io',
        actorRole: 'admin',
        targetUid: 'stu-1',
        newRole: 'instructor',
        reason: 'Unauthorized promotion',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'ADMIN_CANNOT_ASSIGN_PRIVILEGED_ROLE' });
  });

  it('enforces minimum 2 active system_admin invariant (409) and revokes refresh tokens on demotion', async () => {
    // Only 2 active system_admins exist (sys-1, sys-2) -> demoting sys-2 must fail with 409
    await expect(
      executeRoleChange(harness.auth, harness.store, {
        actorUid: 'sys-1',
        actorEmail: 'sys1@netmentor.io',
        actorRole: 'system_admin',
        targetUid: 'sys-2',
        newRole: 'admin',
        reason: 'Attempt to drop below 2 system admins',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'MIN_SYSADMIN_INVARIANT' });

    // Add a 3rd system_admin first
    await executeRoleChange(harness.auth, harness.store, {
      actorUid: 'sys-1',
      actorEmail: 'sys1@netmentor.io',
      actorRole: 'system_admin',
      targetUid: 'adm-1',
      newRole: 'system_admin',
      newStatus: 'active',
      reason: 'Promote backup sysadmin',
    });

    // Now demoting sys-2 succeeds and revokes refresh tokens
    await executeRoleChange(harness.auth, harness.store, {
      actorUid: 'sys-1',
      actorEmail: 'sys1@netmentor.io',
      actorRole: 'system_admin',
      targetUid: 'sys-2',
      newRole: 'instructor',
      newStatus: 'active',
      reason: 'Reassign duties',
    });
    expect(harness.revokedTokens).toContain('sys-2');
  });

  it('links guardian to student and updates custom claims & audit trail', async () => {
    const res = await executeLinkGuardian(harness.auth, harness.store, {
      actorUid: 'adm-1',
      actorEmail: 'adm1@netmentor.io',
      actorRole: 'admin',
      guardianUid: 'guard-1',
      studentUid: 'stu-1',
      relationship: 'Parent',
    });

    expect(res.linkedStudentIds).toEqual(['stu-1']);
    expect(harness.guardianLinks).toHaveLength(1);
    expect(harness.claimsLog[0]).toMatchObject({
      uid: 'guard-1',
      claims: { role: 'guardian', status: 'active', linkedStudentIds: ['stu-1'] },
    });
    expect(harness.auditLogs[0]).toMatchObject({ action: 'GUARDIAN_LINKED', status: 'SUCCESS' });
  });
});

describe('API Auth, RBAC & Rate Limit HTTP Endpoints', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('returns 200 on /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
  });

  it('returns 401 on protected AI and Admin routes without Bearer token', async () => {
    const tutorChat = await fetch(`${baseUrl}/api/tutor/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'show vlan brief' }),
    });
    expect(tutorChat.status).toBe(401);

    const tutorAnalyze = await fetch(`${baseUrl}/api/tutor/analyze-cli`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'show ip int brief', output: 'up', scenarioTitle: 'Test' }),
    });
    expect(tutorAnalyze.status).toBe(401);

    const adminUsers = await fetch(`${baseUrl}/api/admin/users`);
    expect(adminUsers.status).toBe(401);

    const changeRole = await fetch(`${baseUrl}/api/admin/change-role`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUid: 'u1', newRole: 'admin', reason: 'test' }),
    });
    expect(changeRole.status).toBe(401);
  });

  it('enforces sliding-window 429 rate limiting', async () => {
    const miniApp = express();
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'test' });
    miniApp.post('/limited', limiter, (_req, res) => res.json({ ok: true }));

    const miniServer = await new Promise<Server>((resolve) => {
      const s = miniApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = miniServer.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/limited`;

    try {
      const r1 = await fetch(url, { method: 'POST' });
      const r2 = await fetch(url, { method: 'POST' });
      const r3 = await fetch(url, { method: 'POST' });
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r3.status).toBe(429);
      const body = await r3.json();
      expect(body.code).toBe('RATE_LIMIT_EXCEEDED');
    } finally {
      await new Promise<void>((resolve) => miniServer.close(() => resolve()));
    }
  });
});

describe('Root System Admin OAuth Bootstrap (christiansiabenankam@gmail.com)', () => {
  it('promotes verified root email on initial sign-in and upgrades existing pending profiles while blocking unverified emails', async () => {
    const { createAuthRouter, DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL } = await import('../server/routes/auth');
    const docs = new Map<string, Record<string, unknown>>();
    const claimsSet: Array<{ uid: string; claims: Record<string, unknown> }> = [];
    const audits: Array<Record<string, unknown>> = [];

    const mockDb = {
      collection(name: string) {
        return {
          doc(id: string) {
            return {
              async get() {
                const d = docs.get(`${name}/${id}`);
                return { exists: Boolean(d), data: () => (d ? { ...d } : undefined) };
              },
              async set(payload: Record<string, unknown>) {
                docs.set(`${name}/${id}`, { ...payload });
              },
              async update(payload: Record<string, unknown>) {
                const prev = docs.get(`${name}/${id}`) || {};
                docs.set(`${name}/${id}`, { ...prev, ...payload });
              },
              async delete() {
                docs.delete(`${name}/${id}`);
              },
            };
          },
          where() {
            return {
              async get() {
                return { docs: [] };
              },
            };
          },
        };
      },
    };

    let currentAuthCtx: { uid: string; email: string; emailVerified: boolean; role: null; status: 'pending'; linkedStudentIds: string[] } = {
      uid: 'google-uid-christian',
      email: DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL,
      emailVerified: true,
      role: null,
      status: 'pending',
      linkedStudentIds: [],
    };

    const app = express();
    app.use(express.json());
    app.use(
      '/api/auth',
      createAuthRouter({
        db: mockDb as never,
        tokenVerifier: {
          async verifyIdToken() {
            return {
              uid: currentAuthCtx.uid,
              email: currentAuthCtx.email,
              email_verified: currentAuthCtx.emailVerified,
            };
          },
        },
        adminAuth: {
          async getUser(uid) {
            return {
              uid,
              email: currentAuthCtx.email,
              emailVerified: currentAuthCtx.emailVerified,
              displayName: 'Christian Siaben',
            };
          },
          async setCustomUserClaims(uid, claims) {
            claimsSet.push({ uid, claims });
          },
        },
        auditWriter: async (_db, entry) => {
          const rec = { id: `aud-${audits.length + 1}`, timestamp: new Date().toISOString(), merkleHash: '0x1', ...entry };
          audits.push(rec);
          return rec;
        },
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/api/auth/bootstrap`;

    try {
      // 1. First-time verified sign-in for christiansiabenankam@gmail.com
      const r1 = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock-jwt-1' },
        body: '{}',
      });
      expect(r1.status).toBe(201);
      const b1 = await r1.json();
      expect(b1.claimsUpdated).toBe(true);
      expect(b1.user.role).toBe('system_admin');
      expect(b1.user.status).toBe('active');
      expect(claimsSet[0]).toEqual({
        uid: 'google-uid-christian',
        claims: { role: 'system_admin', status: 'active', linkedStudentIds: [] },
      });

      // 2. Existing pending doc for verified root email gets auto-upgraded
      docs.set('users/github-uid-christian', {
        id: 'github-uid-christian',
        email: DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL,
        role: null,
        status: 'pending',
        createdAt: '2026-01-01T00:00:00.000Z',
      });
      currentAuthCtx = {
        uid: 'github-uid-christian',
        email: DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL,
        emailVerified: true,
        role: null,
        status: 'pending',
        linkedStudentIds: [],
      };
      const r2 = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock-jwt-2' },
        body: '{}',
      });
      expect(r2.status).toBe(200);
      const b2 = await r2.json();
      expect(b2.claimsUpdated).toBe(true);
      expect(b2.user.role).toBe('system_admin');
      expect(b2.user.status).toBe('active');

      // 3. Unverified matching email is rejected from system_admin promotion
      currentAuthCtx = {
        uid: 'spoof-uid-1',
        email: DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL,
        emailVerified: false,
        role: null,
        status: 'pending',
        linkedStudentIds: [],
      };
      const r3 = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock-jwt-3' },
        body: '{}',
      });
      expect(r3.status).toBe(201);
      const b3 = await r3.json();
      expect(b3.user.role).toBeNull();
      expect(b3.user.status).toBe('pending');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('falls back to cryptographic JWT verification on Identity Toolkit IAM errors while still rejecting expired/revoked tokens', async () => {
    const { createRequireAuth } = await import('../server/middleware/auth');
    const { DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL } = await import('../server/routes/auth');

    const verifier = {
      async verifyIdToken(token: string, checkRevoked?: boolean) {
        if (token === 'expired-token') {
          const err = new Error('Firebase ID token has expired.') as Error & { code: string };
          err.code = 'auth/id-token-expired';
          throw err;
        }
        if (checkRevoked) {
          throw new Error('Error fetching identitytoolkit configuration on project 242992538162');
        }
        return {
          uid: 'root-uid-jwt-fallback',
          email: DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL,
          email_verified: true,
        };
      },
    };

    const app = express();
    app.get('/protected', createRequireAuth(verifier), (req, res) => {
      res.json(req.authContext);
    });

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/protected`;

    try {
      const okRes = await fetch(url, { headers: { Authorization: 'Bearer valid-root-jwt' } });
      expect(okRes.status).toBe(200);
      const okBody = await okRes.json();
      expect(okBody).toMatchObject({
        uid: 'root-uid-jwt-fallback',
        email: DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL,
        emailVerified: true,
        role: 'system_admin',
        status: 'active',
      });

      const expRes = await fetch(url, { headers: { Authorization: 'Bearer expired-token' } });
      expect(expRes.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('degrades gracefully when Admin Firestore returns PERMISSION_DENIED without demoting verified root system_admin', async () => {
    const { createAuthRouter, DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL } = await import('../server/routes/auth');

    const failingDb = {
      collection() {
        return {
          doc() {
            return {
              async get() {
                throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
              },
            };
          },
        };
      },
    };

    let ctxEmail = DEFAULT_ROOT_SYSTEM_ADMIN_EMAIL;
    let ctxVerified = true;

    const app = express();
    app.use(express.json());
    app.use(
      '/api/auth',
      createAuthRouter({
        db: failingDb as never,
        tokenVerifier: {
          async verifyIdToken() {
            return {
              uid: 'uid-cross-project',
              email: ctxEmail,
              email_verified: ctxVerified,
            };
          },
        },
        adminAuth: {
          async getUser() {
            throw new Error('identitytoolkit disabled on container project');
          },
          async setCustomUserClaims() {
            throw new Error('identitytoolkit disabled on container project');
          },
        },
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/api/auth/bootstrap`;

    try {
      const rootRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock-jwt-root' },
        body: '{}',
      });
      expect(rootRes.status).toBe(200);
      const rootBody = await rootRes.json();
      expect(rootBody.adminDbSynced).toBe(false);
      expect(rootBody.user.role).toBe('system_admin');
      expect(rootBody.user.status).toBe('active');

      ctxEmail = 'student.applicant@example.com';
      ctxVerified = false;
      const nonRootRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock-jwt-student' },
        body: '{}',
      });
      expect(nonRootRes.status).toBe(200);
      const nonRootBody = await nonRootRes.json();
      expect(nonRootBody.adminDbSynced).toBe(false);
      expect(nonRootBody.user.role).toBeNull();
      expect(nonRootBody.user.status).toBe('pending');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('System Admin PRD Governance, Lifecycle CRUD & Recovery Controls', () => {
  it('automatically downgrades expired temporary role grants while leaving active or system_admin grants intact', async () => {
    const { resolveExpiredRoleGrant } = await import('../server/services/rbacService');

    const activeTemp = resolveExpiredRoleGrant({
      role: 'instructor',
      status: 'active',
      roleExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      fallbackRole: 'student',
    });
    expect(activeTemp.expired).toBe(false);
    expect(activeTemp.effectiveRole).toBe('instructor');

    const expiredTemp = resolveExpiredRoleGrant({
      role: 'admin',
      status: 'active',
      roleExpiresAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      fallbackRole: 'instructor',
    });
    expect(expiredTemp.expired).toBe(true);
    expect(expiredTemp.effectiveRole).toBe('instructor');
    expect(expiredTemp.expiredFromRole).toBe('admin');

    const sysAdmin = resolveExpiredRoleGrant({
      role: 'system_admin',
      status: 'active',
      roleExpiresAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      fallbackRole: 'student',
    });
    expect(sysAdmin.expired).toBe(false);
    expect(sysAdmin.effectiveRole).toBe('system_admin');
  });

  it('enforces typed-UID permanent user deletion, self-delete ban, and Min-2 active system_admin invariant', async () => {
    const {
      executePermanentDeleteUser,
      executeCreateUser,
      executeBulkImportStudents,
    } = await import('../server/services/rbacService');

    const userMap = new Map<string, RbacUserRecord>([
      ['sys-1', { id: 'sys-1', email: 'sys1@netmentor.io', role: 'system_admin', status: 'active' }],
      ['sys-2', { id: 'sys-2', email: 'sys2@netmentor.io', role: 'system_admin', status: 'active' }],
      ['stu-del', { id: 'stu-del', email: 'studel@netmentor.io', role: 'student', status: 'active' }],
    ]);
    const deletedAuthIds: string[] = [];
    const alerts: Array<Record<string, unknown>> = [];
    const audits: Array<Record<string, unknown>> = [];

    const store: RbacStoreAdapter = {
      async getUser(uid) {
        return userMap.get(uid) ?? null;
      },
      async createUser(u) {
        userMap.set(u.id, { ...u });
      },
      async updateUser(uid, data) {
        const cur = userMap.get(uid);
        if (cur) userMap.set(uid, { ...cur, ...data } as RbacUserRecord);
      },
      async deleteUserDoc(uid) {
        userMap.delete(uid);
      },
      async countActiveSystemAdmins() {
        let count = 0;
        for (const u of userMap.values()) {
          if (u.role === 'system_admin' && u.status === 'active') count += 1;
        }
        return count;
      },
      async createGuardianLink() {},
      async appendAudit(entry) {
        audits.push(entry as unknown as Record<string, unknown>);
      },
      async emitAlert(alert) {
        alerts.push(alert);
      },
    };

    const auth: RbacAuthAdapter = {
      async setCustomUserClaims() {},
      async revokeRefreshTokens() {},
      async deleteUser(uid) {
        deletedAuthIds.push(uid);
      },
    };

    // 1. Self-delete blocked
    await expect(
      executePermanentDeleteUser(auth, store, {
        actorUid: 'sys-1',
        actorEmail: 'sys1@netmentor.io',
        actorRole: 'system_admin',
        targetUid: 'sys-1',
        confirmUid: 'sys-1',
        reason: 'Attempt self delete',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'SELF_DELETE_FORBIDDEN' });

    // 2. Typed-UID mismatch rejected
    await expect(
      executePermanentDeleteUser(auth, store, {
        actorUid: 'sys-1',
        actorEmail: 'sys1@netmentor.io',
        actorRole: 'system_admin',
        targetUid: 'stu-del',
        confirmUid: 'wrong-uid',
        reason: 'Valid removal reason',
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'UID_CONFIRMATION_MISMATCH' });

    // 3. Min-2 system_admin deletion guard
    await expect(
      executePermanentDeleteUser(auth, store, {
        actorUid: 'sys-1',
        actorEmail: 'sys1@netmentor.io',
        actorRole: 'system_admin',
        targetUid: 'sys-2',
        confirmUid: 'sys-2',
        reason: 'Remove second admin',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'MIN_SYSADMIN_INVARIANT' });

    // 4. Valid permanent student deletion succeeds, logs audit & alert
    const delRes = await executePermanentDeleteUser(auth, store, {
      actorUid: 'sys-1',
      actorEmail: 'sys1@netmentor.io',
      actorRole: 'system_admin',
      targetUid: 'stu-del',
      confirmUid: 'stu-del',
      reason: 'GDPR erasure compliance request',
    });
    expect(delRes.deletedUid).toBe('stu-del');
    expect(userMap.has('stu-del')).toBe(false);
    expect(deletedAuthIds).toContain('stu-del');
    expect(alerts.some((a) => a.category === 'account_deletion')).toBe(true);

    // 5. Create user + CSV bulk import validation
    const created = await executeCreateUser(auth, store, {
      actorUid: 'sys-1',
      actorEmail: 'sys1@netmentor.io',
      actorRole: 'system_admin',
      email: 'NewTech@Example.com',
      displayName: 'New Tech',
      role: 'lab_tech',
    });
    expect(created.email).toBe('newtech@example.com');
    expect(created.role).toBe('lab_tech');

    const batch = await executeBulkImportStudents(auth, store, {
      actorUid: 'sys-1',
      actorEmail: 'sys1@netmentor.io',
      actorRole: 'system_admin',
      rows: [
        { email: 'a@cohort.edu', displayName: 'Alice Cohort', track: 'networking', preferredLanguage: 'en' },
        { email: 'a@cohort.edu', displayName: 'Alice Duplicate' },
        { email: 'bad-email', displayName: 'Bad Row' },
      ],
    });
    expect(batch.imported).toHaveLength(1);
    expect(batch.rejected).toHaveLength(2);
    expect(audits.some((a) => a.action === 'BULK_CSV_IMPORT')).toBe(true);
  });

  it('verifies backup bundle SHA-256 checksums, detects tampering, and exposes public config & certificate revocation over HTTP', async () => {
    const {
      computePayloadChecksum,
      verifyBackupBundle,
      generateSignedCertificateRecord,
    } = await import('../server/services/governanceService');
    const { cacheRuntimeCertificate, deleteRuntimeCertificate } = await import('../server/routes/verify');

    const collections = {
      users: [{ id: 'u-1', email: 'u1@netmentor.io', role: 'student', status: 'active' }],
      org_tenants: [{ id: 'org-1', name: 'Campus Alpha', slug: 'campus-alpha', seatsAllocated: 50, status: 'active' }],
    };
    const checksum = computePayloadChecksum(collections);
    const okReport = verifyBackupBundle({ checksum, collections });
    expect(okReport.valid).toBe(true);
    expect(okReport.checksumMatches).toBe(true);
    expect(okReport.totalRecords).toBe(2);

    const tamperedReport = verifyBackupBundle({
      checksum,
      collections: {
        ...collections,
        users: [{ id: 'u-1', email: 'tampered@evil.io', role: 'system_admin', status: 'active' }],
      },
    });
    expect(tamperedReport.valid).toBe(false);
    expect(tamperedReport.checksumMatches).toBe(false);

    const cert = generateSignedCertificateRecord({
      studentId: 'stu-1',
      studentName: 'Alexandre Mercer',
      trackTitle: 'CCNA 200-301',
    });
    expect(cert.status).toBe('AUTHENTIC');
    expect(cert.hash.startsWith('0x')).toBe(true);

    cacheRuntimeCertificate({
      ...cert,
      status: 'REVOKED',
      revocationReason: 'Academic integrity audit revocation',
    });

    const app = createApiApp();
    const srv = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = srv.address() as { port: number };
    const urlBase = `http://127.0.0.1:${addr.port}`;

    try {
      const cfgRes = await fetch(`${urlBase}/api/public/config`);
      expect(cfgRes.status).toBe(200);
      const cfg = await cfgRes.json();
      expect(cfg.settings).toBeDefined();
      expect(cfg.cms).toBeDefined();

      const revRes = await fetch(`${urlBase}/api/verify/${encodeURIComponent(cert.hash)}`);
      expect(revRes.status).toBe(200);
      const revBody = await revRes.json();
      expect(revBody.valid).toBe(false);
      expect(revBody.revoked).toBe(true);
      expect(revBody.certificate.status).toBe('REVOKED');
    } finally {
      deleteRuntimeCertificate(cert.hash);
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it('seeds starter governance data idempotently without overwriting existing docs and validates staff 2FA endpoint', async () => {
    const { executeSeedStarterData } = await import('../server/services/starterSeedService');
    const { createAuthRouter } = await import('../server/routes/auth');

    const storeMap = new Map<string, Record<string, unknown>>([
      [
        'system_settings/platform',
        {
          id: 'platform',
          sessionTimeoutMinutes: 30,
          maintenanceMode: true,
          aiTutorEnabled: false,
          liveChatbotEnabled: true,
          updatedAt: '2026-01-01T00:00:00.000Z',
          updatedBy: 'custom-admin',
        },
      ],
    ]);

    const mockDb = {
      collection(colName: string) {
        return {
          doc(id: string) {
            const key = `${colName}/${id}`;
            return {
              async get() {
                const d = storeMap.get(key);
                return { exists: Boolean(d), data: () => (d ? { ...d } : undefined) };
              },
              async set(payload: Record<string, unknown>) {
                storeMap.set(key, { ...payload });
              },
              async update(payload: Record<string, unknown>) {
                const prev = storeMap.get(key) || {};
                storeMap.set(key, { ...prev, ...payload });
              },
            };
          },
          orderBy() {
            return {
              limit() {
                return {
                  async get() {
                    return { empty: true, docs: [] };
                  },
                };
              },
            };
          },
        };
      },
    };

    const firstSeed = await executeSeedStarterData(mockDb as never, {
      uid: 'root-uid-1',
      email: 'christiansiabenankam@gmail.com',
      role: 'system_admin',
    });
    expect(firstSeed.adminDbSynced).toBe(true);
    expect(firstSeed.skippedCounts.system_settings).toBe(1);
    expect(firstSeed.totalCreated).toBeGreaterThanOrEqual(10);
    // Customized existing platform settings must be preserved intact
    expect(storeMap.get('system_settings/platform')?.sessionTimeoutMinutes).toBe(30);
    expect(storeMap.get('system_settings/platform')?.maintenanceMode).toBe(true);

    // Second click skips every already-present document
    const secondSeed = await executeSeedStarterData(mockDb as never, {
      uid: 'root-uid-1',
      email: 'christiansiabenankam@gmail.com',
      role: 'system_admin',
    });
    expect(secondSeed.totalCreated).toBe(0);
    expect(secondSeed.totalSkipped).toBe(firstSeed.totalCreated + firstSeed.totalSkipped);

    // Verify staff 2FA endpoint validation + persistence
    storeMap.set('users/staff-inst-1', { id: 'staff-inst-1', role: 'instructor', status: 'active' });
    const app = express();
    app.use(express.json());
    app.use(
      '/api/auth',
      createAuthRouter({
        db: mockDb as never,
        tokenVerifier: {
          async verifyIdToken() {
            return {
              uid: 'staff-inst-1',
              email: 'inst@netmentor.io',
              email_verified: true,
              role: 'instructor',
              status: 'active',
            };
          },
        },
        auditWriter: async (_db, entry) => ({
          id: 'aud-2fa-1',
          timestamp: new Date().toISOString(),
          merkleHash: '0x2fa',
          ...entry,
        }),
      })
    );

    const srv = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = srv.address() as { port: number };
    const twoFaUrl = `http://127.0.0.1:${addr.port}/api/auth/verify-2fa`;

    try {
      const badCode = await fetch(twoFaUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer staff-jwt' },
        body: JSON.stringify({ code: '12' }),
      });
      expect(badCode.status).toBe(400);

      const goodCode = await fetch(twoFaUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer staff-jwt' },
        body: JSON.stringify({ code: '482910' }),
      });
      expect(goodCode.status).toBe(200);
      const body = await goodCode.json();
      expect(body.twoFactorVerified).toBe(true);
      expect(storeMap.get('users/staff-inst-1')?.twoFactorVerified).toBe(true);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});



