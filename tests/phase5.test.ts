import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import express from 'express';
import {
  assignStepScheduleDates,
  computeSm2NextState,
  evaluateEarlyWarningCandidates,
  generateSessionCode,
  mergeUpcomingMilestones,
  projectCohortMilestones,
  recalculateDailyStudyGoal,
  validateNetMentorYaml,
  type FlashcardRecord,
  type StudyMilestoneRecord,
  type StudyPlanRecord,
} from '../shared/phase5';
import { createApiApp } from '../server/app';
import { createTutorRouter } from '../server/routes/tutor';
import { createInstructorRouter } from '../server/routes/instructor';
import { createAttendanceRouter } from '../server/routes/attendance';
import { createGuardianRouter } from '../server/routes/guardian';
import { createPublicRouter } from '../server/routes/public';
import { createSyncRouter } from '../server/routes/sync';
import { translations } from '../src/context/LanguageContext';

interface StubDoc {
  id: string;
  data: () => Record<string, unknown>;
}

function createPhase5FirestoreStub() {
  const collections = new Map<string, Map<string, Record<string, unknown>>>();
  const ensureCol = (name: string) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name)!;
  };

  function makeQuery(
    col: Map<string, Record<string, unknown>>,
    filters: Array<{ field: string; value: unknown }>,
    limitCount?: number
  ) {
    return {
      where(field: string, _op: string, value: unknown) {
        return makeQuery(col, [...filters, { field, value }], limitCount);
      },
      limit(count: number) {
        return makeQuery(col, filters, count);
      },
      async get() {
        let matches: StubDoc[] = [];
        for (const [docId, docData] of col.entries()) {
          if (filters.every((f) => docData[f.field] === f.value)) {
            matches.push({ id: docId, data: () => ({ ...docData }) });
          }
        }
        if (typeof limitCount === 'number') {
          matches = matches.slice(0, limitCount);
        }
        return {
          empty: matches.length === 0,
          size: matches.length,
          docs: matches,
          forEach(cb: (d: StubDoc) => void) {
            matches.forEach(cb);
          },
        };
      },
    };
  }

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
          return makeQuery(col, [{ field, value }]);
        },
        limit(count: number) {
          return makeQuery(col, [], count);
        },
      };
    },
  };

  return { db, collections };
}

describe('Phase 5: SM-2 Spaced Repetition, Early-Warning Policy & YAML/Code Helpers', () => {
  it('computes deterministic SM-2 intervals, lapses, and ease bounds', () => {
    const baseMs = Date.parse('2026-06-01T12:00:00.000Z');
    const step1 = computeSm2NextState(
      { intervalDays: 0, easeFactor: 2.5, repetitions: 0, reviewCount: 0 },
      2,
      baseMs
    );
    expect(step1.intervalDays).toBe(1);
    expect(step1.repetitions).toBe(1);
    expect(step1.reviewCount).toBe(1);

    const step2 = computeSm2NextState(step1, 2, baseMs);
    expect(step2.intervalDays).toBe(6);
    expect(step2.repetitions).toBe(2);

    const step3 = computeSm2NextState(step2, 2, baseMs);
    expect(step3.intervalDays).toBe(15);
    expect(step3.repetitions).toBe(3);

    const easyBoost = computeSm2NextState(
      { intervalDays: 10, easeFactor: 3.15, repetitions: 4, reviewCount: 4 },
      3,
      baseMs
    );
    expect(easyBoost.easeFactor).toBe(3.2);

    const lapse = computeSm2NextState(
      { intervalDays: 15, easeFactor: 1.4, repetitions: 3, reviewCount: 3 },
      0,
      baseMs
    );
    expect(lapse.repetitions).toBe(0);
    expect(lapse.intervalDays).toBe(1);
    expect(lapse.easeFactor).toBe(1.3);
  });

  it('evaluates ATT-01 and ASSESS-02 alerts while enforcing adult consent and allowedSections', () => {
    const candidates = evaluateEarlyWarningCandidates(
      [
        {
          studentId: 'stu-consented',
          studentName: 'Lina Benali',
          consentStatus: 'granted',
          attendanceRate: 72,
          recentScores: [62, 58, 91],
        },
        {
          studentId: 'stu-revoked',
          studentName: 'Marc Tremblay',
          consentStatus: 'revoked',
          attendanceRate: 40,
          recentScores: [45, 50],
        },
        {
          studentId: 'stu-pending',
          studentName: 'Nadia Osei',
          consentStatus: 'pending',
          attendanceRate: 55,
          recentScores: [48, 52],
        },
      ],
      {
        guardianId: 'guard-99',
        attFloor: 85,
        failThreshold: 2,
        preferredChannel: 'email',
        enforceAdultStudentConsent: true,
        allowedSections: ['attendance', 'grades'],
      }
    );

    expect(candidates).toHaveLength(2);
    expect(candidates.map((c) => c.ruleCode)).toEqual(['ATT-01', 'ASSESS-02']);
    expect(candidates.every((c) => c.studentId === 'stu-consented')).toBe(true);
    expect(candidates[0].channel).toBe('email');

    const gradesOnly = evaluateEarlyWarningCandidates(
      [
        {
          studentId: 'stu-consented',
          studentName: 'Lina Benali',
          consentStatus: 'granted',
          attendanceRate: 60,
          recentScores: [60, 65],
        },
      ],
      {
        guardianId: 'guard-99',
        attFloor: 85,
        failThreshold: 2,
        preferredChannel: 'portal',
        enforceAdultStudentConsent: true,
        allowedSections: ['grades'],
      }
    );
    expect(gradesOnly).toHaveLength(1);
    expect(gradesOnly[0].ruleCode).toBe('ASSESS-02');
  });

  it('validates NetMentor YAML structure and generates 6-char session codes', () => {
    const goodYaml = `
lab_id: "LAB-OSPF-99"
title: "OSPF Area 0 Recovery"
target_certification: "Cisco CCNA 200-301"
topology:
  nodes:
    - R1
rubrics:
  - verify_adjacency
`;
    const valid = validateNetMentorYaml(goodYaml);
    expect(valid.valid).toBe(true);
    expect(valid.labId).toBe('LAB-OSPF-99');

    const invalid = validateNetMentorYaml('title: "Incomplete"');
    expect(invalid.valid).toBe(false);
    expect(invalid.errors).toHaveLength(3);

    const code = generateSessionCode();
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
  });
});

describe('Phase 5: Adaptive Study Planner, Flashcard Deck & Instructor AI Co-Author Routes', () => {
  let publicServer: Server;
  let publicUrl: string;

  beforeAll(async () => {
    const publicApp = createApiApp();
    publicServer = await new Promise<Server>((resolve) => {
      const s = publicApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    publicUrl = `http://127.0.0.1:${(publicServer.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => publicServer.close(() => resolve()));
  });

  it('rejects unauthenticated requests on study-plan and instructor ai-author with 401', async () => {
    const res1 = await fetch(`${publicUrl}/api/tutor/study-plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track: 'networking' }),
    });
    expect(res1.status).toBe(401);

    const res2 = await fetch(`${publicUrl}/api/instructor/ai-author`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'yaml_lab', topic: 'OSPF DR/BDR' }),
    });
    expect(res2.status).toBe(401);
  });

  it('generates and persists study plans & flashcards while respecting AI kill-switch', async () => {
    const stub = createPhase5FirestoreStub();
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: true,
      aiMaxRequestsPerWindow: 30,
      aiRateWindowMinutes: 1,
    });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/tutor',
      createTutorRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-study-1',
            email: 'study@netmentor.io',
            emailVerified: true,
            role: 'student',
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
        studyPlanHandler: async (input) => ({
          targetCert: input.targetCert || 'Cisco CCNA 200-301',
          track: input.track,
          weakestDomains: input.weakestDomains || [],
          summaryEn: 'Focus on VLAN trunking and OSPF timers.',
          summaryFr: 'Concentrez-vous sur le trunking VLAN et les minuteurs OSPF.',
          steps: [
            {
              id: 'step-1',
              dayNumber: 1,
              domain: 'VLAN & Trunking',
              titleEn: 'Repair 802.1Q Native VLAN Mismatch',
              titleFr: 'Corriger le VLAN natif 802.1Q',
              actionType: 'cli_lab',
              targetId: 'lab-vlan-trunking-01',
              estimatedMinutes: 25,
              completed: false,
              rationaleEn: 'Lowest recent domain mastery.',
              rationaleFr: 'Domaine le plus faible récemment.',
            },
          ],
          modelUsed: 'gemini-3.1-flash-lite',
          offlineFallback: false,
        }),
        flashcardsHandler: async () => ({
          cards: [
            {
              domain: 'VLAN & Trunking',
              track: 'networking',
              frontEn: 'Which command sets native VLAN 99 on a trunk?',
              frontFr: 'Quelle commande définit le VLAN natif 99 ?',
              backEn: 'switchport trunk native vlan 99',
              backFr: 'switchport trunk native vlan 99',
              hintEn: 'Interface config mode',
              hintFr: 'Mode configuration d’interface',
            },
          ],
          modelUsed: 'gemini-3.1-flash-lite',
          offlineFallback: false,
        }),
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const planRes = await fetch(`${baseUrl}/api/tutor/study-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          track: 'networking',
          weakestDomains: ['VLAN & Trunking'],
          language: 'en',
          dueFlashcardsCount: 4,
          recentScores: [64, 72],
          upcomingMilestones: [
            {
              id: 'ms-ccna-test',
              titleEn: 'CCNA Checkpoint',
              targetDate: '2026-06-10',
              targetReadiness: 85,
              source: 'learner',
            },
          ],
        }),
      });
      expect(planRes.status).toBe(200);
      const planJson = await planRes.json();
      expect(planJson.plan.userId).toBe('stu-study-1');
      expect(planJson.plan.steps).toHaveLength(1);
      expect(planJson.plan.primaryMilestoneDate).toBe('2026-06-10');
      expect(typeof planJson.plan.dailyGoalMinutes).toBe('number');
      expect(planJson.dailyGoal).toBeDefined();
      expect(planJson.dailyGoal.dailyMinutesTarget).toBeGreaterThanOrEqual(15);
      expect(stub.collections.get('study_plans')?.has(planJson.plan.id)).toBe(true);

      const cardsRes = await fetch(`${baseUrl}/api/tutor/flashcards/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track: 'networking', focusDomains: ['VLAN & Trunking'], count: 4 }),
      });
      expect(cardsRes.status).toBe(200);
      const cardsJson = await cardsRes.json();
      expect(cardsJson.cards).toHaveLength(1);
      expect(stub.collections.get('flashcards')?.has(cardsJson.cards[0].id)).toBe(true);

      // Kill switch blocks study-plan
      await stub.db.collection('system_settings').doc('platform').set({
        aiTutorEnabled: false,
        aiMaxRequestsPerWindow: 30,
        aiRateWindowMinutes: 1,
      });
      const disabledRes = await fetch(`${baseUrl}/api/tutor/study-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track: 'dual' }),
      });
      expect(disabledRes.status).toBe(503);
      expect((await disabledRes.json()).code).toBe('AI_DISABLED_BY_ADMIN');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('enforces instructor RBAC on /api/instructor/ai-author and returns YAML validation', async () => {
    const stub = createPhase5FirestoreStub();
    await stub.db.collection('system_settings').doc('platform').set({
      aiTutorEnabled: true,
      aiMaxRequestsPerWindow: 30,
      aiRateWindowMinutes: 1,
    });

    let activeRole: 'student' | 'instructor' = 'student';
    const app = express();
    app.use(express.json());
    app.use(
      '/api/instructor',
      createInstructorRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'usr-author-1',
            email: 'author@netmentor.io',
            emailVerified: true,
            role: activeRole,
            status: 'active',
            linkedStudentIds: [],
          };
          next();
        },
        aiAuthorHandler: async (params) => {
          if (params.mode === 'quiz_questions') {
            return {
              mode: 'quiz_questions',
              summaryEn: 'Generated 2 bilingual BGP quiz items.',
              summaryFr: '2 questions BGP EN/FR générées.',
              questions: [
                {
                  id: 'q-bgp-1',
                  domain: 'BGP Routing',
                  difficulty: 'Intermediate',
                  questionEn: 'Which TCP port does BGP use?',
                  questionFr: 'Quel port TCP BGP utilise-t-il ?',
                  optionsEn: ['179', '161', '22', '520'],
                  optionsFr: ['179', '161', '22', '520'],
                  correctIndex: 0,
                  explanationEn: 'BGP establishes neighbor sessions over TCP/179.',
                  explanationFr: 'BGP établit ses sessions sur TCP/179.',
                },
              ],
              modelUsed: 'gemini-4-hydrogen',
              offlineFallback: false,
            };
          }
          return {
            mode: 'yaml_lab',
            summaryEn: 'Generated OSPF topology YAML.',
            summaryFr: 'Topologie OSPF YAML générée.',
            yamlContent: 'lab_id: "LAB-AI-OSPF"\ntitle: "OSPF Area 0"\ntopology:\n  nodes: [R1, R2]\nrubrics:\n  - cmd: "show ip ospf neighbor"\n',
            modelUsed: 'gemini-4-hydrogen',
            offlineFallback: false,
          };
        },
      })
    );

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const forbiddenRes = await fetch(`${baseUrl}/api/instructor/ai-author`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'yaml_lab', topic: 'OSPF Area 0' }),
      });
      expect(forbiddenRes.status).toBe(403);

      activeRole = 'instructor';
      const yamlRes = await fetch(`${baseUrl}/api/instructor/ai-author`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'yaml_lab', topic: 'OSPF Area 0', track: 'networking' }),
      });
      expect(yamlRes.status).toBe(200);
      const yamlJson = await yamlRes.json();
      expect(yamlJson.yamlValidation.valid).toBe(true);
      expect(yamlJson.yamlValidation.labId).toBe('LAB-AI-OSPF');

      const quizRes = await fetch(`${baseUrl}/api/instructor/ai-author`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'quiz_questions', topic: 'BGP Peering', count: 1 }),
      });
      expect(quizRes.status).toBe(200);
      const quizJson = await quizRes.json();
      expect(quizJson.questions).toHaveLength(1);
      expect(quizJson.questions[0].questionFr).toContain('BGP');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('Phase 5: Live QR Attendance, Automated Alerts, Public Portfolio & Sync', () => {
  it('opens a QR attendance session, validates student check-in, and rejects closed/expired codes', async () => {
    const stub = createPhase5FirestoreStub();
    let actor: { uid: string; role: 'student' | 'instructor'; email: string } = {
      uid: 'stu-qr-1',
      role: 'student',
      email: 'qr@netmentor.io',
    };

    const app = express();
    app.use(express.json());
    app.use(
      '/api/attendance',
      createAttendanceRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: actor.uid,
            email: actor.email,
            emailVerified: true,
            role: actor.role,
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
      // Student cannot start a host session
      const studentDeny = await fetch(`${baseUrl}/api/attendance/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cohortId: 'CCNA-2026-ALPHA' }),
      });
      expect(studentDeny.status).toBe(403);

      // Instructor starts session
      actor = { uid: 'inst-qr-1', role: 'instructor', email: 'inst@netmentor.io' };
      const startRes = await fetch(`${baseUrl}/api/attendance/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cohortId: 'CCNA-2026-ALPHA',
          bay: 'Bay-02',
          durationMinutes: 30,
        }),
      });
      expect(startRes.status).toBe(201);
      const startJson = await startRes.json();
      const sessionCode = startJson.session.code;
      const sessionId = startJson.session.id;

      // Student checks in using code
      actor = { uid: 'stu-qr-1', role: 'student', email: 'qr@netmentor.io' };
      const checkInRes = await fetch(`${baseUrl}/api/attendance/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sessionCode, studentName: 'Amira K.' }),
      });
      expect(checkInRes.status).toBe(200);
      const checkInJson = await checkInRes.json();
      expect(checkInJson.record.checkInMethod).toBe('qr_scanner');
      expect(checkInJson.record.status).toBe('present');
      expect(checkInJson.session.checkInCount).toBe(1);

      // Expired session -> 410 SESSION_EXPIRED
      await stub.db.collection('attendance_sessions').doc(sessionId).set(
        { expiresAt: new Date(Date.now() - 60_000).toISOString() },
        { merge: true }
      );
      const expiredRes = await fetch(`${baseUrl}/api/attendance/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sessionCode }),
      });
      expect(expiredRes.status).toBe(410);
      expect((await expiredRes.json()).code).toBe('SESSION_EXPIRED');

      // Instructor closes session -> 404 SESSION_NOT_FOUND
      actor = { uid: 'inst-qr-1', role: 'instructor', email: 'inst@netmentor.io' };
      const closeRes = await fetch(`${baseUrl}/api/attendance/sessions/${sessionId}/close`, {
        method: 'POST',
      });
      expect(closeRes.status).toBe(200);

      actor = { uid: 'stu-qr-1', role: 'student', email: 'qr@netmentor.io' };
      const closedCheckIn = await fetch(`${baseUrl}/api/attendance/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sessionCode }),
      });
      expect(closedCheckIn.status).toBe(404);
      expect((await closedCheckIn.json()).code).toBe('SESSION_NOT_FOUND');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('dispatches ATT-01 & ASSESS-02 alerts via /api/guardian/evaluate-alerts only for consented learners', async () => {
    const stub = createPhase5FirestoreStub();
    await stub.db.collection('system_settings').doc('platform').set({
      enforceAdultStudentConsent: true,
      guardianAllowedSections: ['attendance', 'grades', 'certificates'],
    });
    await stub.db.collection('guardian_links').doc('lnk-ok').set({
      id: 'lnk-ok',
      guardianId: 'guard-eval-1',
      studentId: 'stu-at-risk',
      consentStatus: 'granted',
    });
    await stub.db.collection('guardian_links').doc('lnk-revoked').set({
      id: 'lnk-revoked',
      guardianId: 'guard-eval-1',
      studentId: 'stu-private',
      consentStatus: 'revoked',
    });
    await stub.db.collection('users').doc('stu-at-risk').set({
      uid: 'stu-at-risk',
      displayName: 'Youssef Malik',
    });
    await stub.db.collection('cohort_attendance').doc('att-1').set({
      studentId: 'stu-at-risk',
      status: 'absent',
    });
    await stub.db.collection('cohort_attendance').doc('att-2').set({
      studentId: 'stu-at-risk',
      status: 'absent',
    });
    await stub.db.collection('grades').doc('grd-1').set({
      studentId: 'stu-at-risk',
      score: 54,
      publishedAt: '2026-06-02T10:00:00.000Z',
    });
    await stub.db.collection('grades').doc('grd-2').set({
      studentId: 'stu-at-risk',
      score: 61,
      publishedAt: '2026-06-01T10:00:00.000Z',
    });
    await stub.db.collection('grades').doc('grd-priv').set({
      studentId: 'stu-private',
      score: 20,
      publishedAt: '2026-06-02T10:00:00.000Z',
    });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/guardian',
      createGuardianRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'guard-eval-1',
            email: 'guardian@netmentor.io',
            emailVerified: true,
            role: 'guardian',
            status: 'active',
            linkedStudentIds: ['stu-at-risk'],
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
      const evalRes = await fetch(`${baseUrl}/api/guardian/evaluate-alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(evalRes.status).toBe(200);
      const evalJson = await evalRes.json();
      expect(evalJson.dispatchedCount).toBe(2);
      expect(evalJson.alerts.every((a: { studentId: string }) => a.studentId === 'stu-at-risk')).toBe(
        true
      );
      expect(stub.collections.get('alert_dispatches')?.size).toBe(2);
      expect(stub.collections.get('notifications')?.size).toBe(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('serves zero-PII public portfolio with verified certificates and hides private portfolios', async () => {
    const stub = createPhase5FirestoreStub();
    await stub.db.collection('public_portfolios').doc('stu-pub-1').set({
      uid: 'stu-pub-1',
      enabled: true,
      displayName: 'Tariq Mansour',
      email: 'secret-pii@example.com',
      phoneNumber: '+1-555-0199',
      headlineEn: 'CCNA Candidate · 802.1Q & OSPF Verified',
      headlineFr: 'Candidat CCNA · 802.1Q & OSPF Vérifié',
      track: 'networking',
      certReadiness: 92,
      completedLabs: 7,
      domainScores: [{ domain: 'OSPF Routing', masteryPercent: 94, evidenceCount: 3 }],
      verifiedCertIds: ['cert-net-101'],
      clearedLabTitles: ['OSPF Multi-Area Lab'],
      updatedAt: '2026-06-05T00:00:00.000Z',
    });
    await stub.db.collection('certificates').doc('cert-net-101').set({
      id: 'cert-net-101',
      hash: 'NM-2026-CCNA-991A',
      studentId: 'stu-pub-1',
      trackTitle: 'Cisco CCNA Infrastructure Readiness',
      passScore: '92%',
      issuedDate: '2026-06-04',
      status: 'AUTHENTIC',
    });
    await stub.db.collection('public_portfolios').doc('stu-hidden').set({
      uid: 'stu-hidden',
      enabled: false,
      displayName: 'Hidden User',
    });

    const app = express();
    app.use('/api/public', createPublicRouter({ db: stub.db as never }));

    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const okRes = await fetch(`${baseUrl}/api/public/portfolio/stu-pub-1`);
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.portfolio.displayName).toBe('Tariq Mansour');
      expect(okJson.portfolio.email).toBeUndefined();
      expect(okJson.portfolio.phoneNumber).toBeUndefined();
      expect(okJson.certificates).toHaveLength(1);
      expect(okJson.certificates[0].hash).toBe('NM-2026-CCNA-991A');

      const privRes = await fetch(`${baseUrl}/api/public/portfolio/stu-hidden`);
      expect(privRes.status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('syncs offline flashcard_review and study_plan_step updates via /api/sync/attempts', async () => {
    const stub = createPhase5FirestoreStub();
    await stub.db.collection('flashcards').doc('fc-sync-1').set({
      id: 'fc-sync-1',
      userId: 'stu-sync-5',
      intervalDays: 0,
      easeFactor: 2.5,
      repetitions: 0,
      reviewCount: 0,
    });
    await stub.db.collection('study_plans').doc('plan-sync-1').set({
      id: 'plan-sync-1',
      userId: 'stu-sync-5',
      steps: [
        { id: 'step-a', completed: false },
        { id: 'step-b', completed: false },
      ],
    });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/sync',
      createSyncRouter({
        db: stub.db as never,
        authMiddleware: (req, _res, next) => {
          req.authContext = {
            uid: 'stu-sync-5',
            email: 'sync5@netmentor.io',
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
      const syncRes = await fetch(`${baseUrl}/api/sync/attempts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attempts: [
            {
              attemptId: 'att-fc-1',
              type: 'flashcard_review',
              payload: {
                cardId: 'fc-sync-1',
                intervalDays: 6,
                easeFactor: 2.65,
                repetitions: 2,
                reviewCount: 2,
                nextReviewAt: '2026-06-12T12:00:00.000Z',
              },
            },
            {
              attemptId: 'att-step-1',
              type: 'study_plan_step',
              payload: {
                planId: 'plan-sync-1',
                stepId: 'step-a',
                completed: true,
              },
            },
          ],
        }),
      });
      expect(syncRes.status).toBe(200);
      const syncJson = await syncRes.json();
      expect(syncJson.results).toHaveLength(2);
      expect(syncJson.results.every((r: { status: string }) => r.status === 'synced')).toBe(true);

      const updatedCard = stub.collections.get('flashcards')?.get('fc-sync-1');
      expect(updatedCard?.intervalDays).toBe(6);
      expect(updatedCard?.repetitions).toBe(2);

      const updatedPlan = stub.collections.get('study_plans')?.get('plan-sync-1');
      const steps = updatedPlan?.steps as Array<{ id: string; completed: boolean }>;
      expect(steps.find((s) => s.id === 'step-a')?.completed).toBe(true);
      expect(steps.find((s) => s.id === 'step-b')?.completed).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('includes all Phase 5 EN and FR translation keys with non-empty strings', () => {
    const requiredKeys = [
      'portal.studyPlanner',
      'portal.checkIn',
      'study.title',
      'study.generatePlan',
      'study.generateDeck',
      'study.dueQueue',
      'study.again',
      'study.hard',
      'study.good',
      'study.easy',
      'qr.hostTitle',
      'qr.startSession',
      'qr.closeSession',
      'qr.checkInTitle',
      'qr.submitBtn',
      'alerts.evaluateBtn',
      'alerts.historyTitle',
      'portfolio.settingsTitle',
      'portfolio.toggleLabel',
      'portfolio.verifiedHeading',
      'aiAuthor.title',
      'aiAuthor.modeYaml',
      'aiAuthor.modeQuiz',
      'aiAuthor.generateBtn',
      'aiAuthor.insertYaml',
      'study.dailyGoal',
      'study.milestones',
      'study.addMilestone',
      'study.saveMilestone',
      'study.ahead',
      'study.onTrack',
      'study.catchUp',
      'study.cohortDeadline',
      'study.rolloverDue',
      'study.milestoneTitle',
      'study.targetDate',
      'study.targetCert',
      'study.targetReadiness',
      'study.openPlanner',
    ];
    for (const key of requiredKeys) {
      expect(translations[key]?.en?.trim().length).toBeGreaterThan(0);
      expect(translations[key]?.fr?.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('Phase 5 Fine-Tuning: Milestone Merging & Dynamic Daily Study Goal Service', () => {
  const samplePlan = (overrides?: Partial<StudyPlanRecord>): StudyPlanRecord => ({
    id: 'plan-dyn-1',
    userId: 'stu-dyn-1',
    targetCert: 'Cisco CCNA 200-301',
    track: 'networking',
    weakestDomains: ['OSPF Routing', 'VLAN & Trunking'],
    summaryEn: 'Targeted CCNA sprint.',
    summaryFr: 'Sprint CCNA ciblé.',
    steps: [
      {
        id: 's-1',
        dayNumber: 1,
        domain: 'VLAN & Trunking',
        titleEn: 'Fix 802.1Q Trunk',
        titleFr: 'Corriger Trunk 802.1Q',
        actionType: 'cli_lab',
        targetId: 'lab-vlan-1',
        estimatedMinutes: 30,
        completed: false,
        rationaleEn: 'Priority gap.',
        rationaleFr: 'Lacune prioritaire.',
      },
      {
        id: 's-2',
        dayNumber: 2,
        domain: 'OSPF Routing',
        titleEn: 'Verify OSPF Area 0',
        titleFr: 'Vérifier OSPF Aire 0',
        actionType: 'cli_lab',
        targetId: 'lab-ospf-1',
        estimatedMinutes: 30,
        completed: false,
        rationaleEn: 'Exam domain 2.',
        rationaleFr: 'Domaine examen 2.',
      },
      {
        id: 's-3',
        dayNumber: 3,
        domain: 'Subnetting',
        titleEn: 'VLSM Timed Drill',
        titleFr: 'Exercice VLSM chronométré',
        actionType: 'quiz',
        targetId: 'quiz-vlsm-1',
        estimatedMinutes: 30,
        completed: false,
        rationaleEn: 'Speed drill.',
        rationaleFr: 'Vitesse VLSM.',
      },
    ],
    createdAt: '2026-06-01T08:00:00.000Z',
    updatedAt: '2026-06-01T08:00:00.000Z',
    ...overrides,
  });

  it('merges learner target dates and active/planned cohort deadlines chronologically', () => {
    const personal: StudyMilestoneRecord[] = [
      {
        id: 'ms-personal-soon',
        userId: 'stu-dyn-1',
        titleEn: 'CCNA Practice Cutoff',
        titleFr: 'Jalon CCNA',
        targetCert: 'Cisco CCNA 200-301',
        track: 'networking',
        targetDate: '2026-06-08',
        targetReadiness: 85,
        status: 'active',
        source: 'learner',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
      {
        id: 'ms-achieved',
        userId: 'stu-dyn-1',
        titleEn: 'Already Achieved',
        titleFr: 'Déjà atteint',
        targetCert: 'CompTIA A+',
        track: 'maintenance',
        targetDate: '2026-06-03',
        targetReadiness: 80,
        status: 'achieved',
        source: 'learner',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
    ];

    const cohorts = [
      {
        id: 'coh-active',
        code: 'CCNA-26',
        name: 'CCNA Alpha',
        track: 'networking' as const,
        targetCert: 'Cisco CCNA 200-301',
        instructorId: 'inst-1',
        instructorName: 'Coach',
        studentIds: ['stu-dyn-1'],
        status: 'active' as const,
        startDate: '2026-05-01',
        endDate: '2026-06-05',
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-01T00:00:00.000Z',
      },
      {
        id: 'coh-done',
        code: 'APLUS-25',
        name: 'A+ Finished',
        track: 'maintenance' as const,
        instructorId: 'inst-1',
        instructorName: 'Coach',
        studentIds: ['stu-dyn-1'],
        status: 'completed' as const,
        startDate: '2026-01-01',
        endDate: '2026-06-02',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const projected = projectCohortMilestones(cohorts, 'stu-dyn-1');
    expect(projected).toHaveLength(1);
    expect(projected[0].cohortId).toBe('coh-active');

    const merged = mergeUpcomingMilestones(personal, cohorts, 'stu-dyn-1', '2026-06-01');
    expect(merged.map((m) => m.id)).toEqual(['cohort_coh-active', 'ms-personal-soon']);
    expect(merged[0].daysRemaining).toBe(4);
    expect(merged[1].daysRemaining).toBe(7);
  });

  it('bounds assigned step calendar dates to the upcoming milestone horizon', () => {
    const plan = samplePlan();
    const assigned = assignStepScheduleDates(plan.steps, '2026-06-02', '2026-06-01');
    expect(assigned.every((s) => s.scheduledDate === '2026-06-01')).toBe(true);

    const wider = assignStepScheduleDates(plan.steps, '2026-06-08', '2026-06-01');
    expect(wider.map((s) => s.scheduledDate)).toEqual([
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
    ]);
  });

  it('raises daily minutes dynamically as milestone dates approach and preserves today completion progress', () => {
    const milestoneFar: StudyMilestoneRecord = {
      id: 'ms-far',
      userId: 'stu-dyn-1',
      titleEn: 'CCNA Exam',
      titleFr: 'Examen CCNA',
      targetCert: 'Cisco CCNA 200-301',
      track: 'networking',
      targetDate: '2026-06-07', // 6 days from June 1
      targetReadiness: 85,
      status: 'active',
      source: 'learner',
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };

    const plan = samplePlan();
    const farGoal = recalculateDailyStudyGoal({
      plan,
      milestones: [milestoneFar],
      userId: 'stu-dyn-1',
      nowMs: Date.parse('2026-06-01T10:00:00.000Z'),
    });
    expect(farGoal.dailyMinutesTarget).toBe(15); // 90 / 6 = 15
    expect(farGoal.pacingStatus).toBe('on_track');

    // Same plan evaluated 4 days later (June 5 -> 2 days left, prior steps rolled over)
    const urgentPlan: StudyPlanRecord = {
      ...plan,
      steps: assignStepScheduleDates(plan.steps, '2026-06-07', '2026-06-01'),
    };
    const closeGoal = recalculateDailyStudyGoal({
      plan: urgentPlan,
      milestones: [milestoneFar],
      userId: 'stu-dyn-1',
      nowMs: Date.parse('2026-06-05T10:00:00.000Z'),
    });
    expect(closeGoal.dailyMinutesTarget).toBe(45); // 90 / 2 = 45
    expect(closeGoal.overdueTasksCount).toBe(3); // June 1, 2, 3 rolled over
    expect(closeGoal.tasksDueToday).toHaveLength(3);
    expect(closeGoal.pacingStatus).toBe('catch_up');

    // Completing step 1 today keeps target stable and marks progress toward daily goal
    const completedStepPlan: StudyPlanRecord = {
      ...urgentPlan,
      steps: urgentPlan.steps.map((s) =>
        s.id === 's-1' ? { ...s, completed: true, completedAt: '2026-06-05T11:00:00.000Z' } : s
      ),
    };
    const afterStepGoal = recalculateDailyStudyGoal({
      plan: completedStepPlan,
      milestones: [milestoneFar],
      userId: 'stu-dyn-1',
      nowMs: Date.parse('2026-06-05T12:00:00.000Z'),
    });
    expect(afterStepGoal.dailyMinutesTarget).toBe(45);
    expect(afterStepGoal.completedMinutesToday).toBe(30);
    expect(afterStepGoal.remainingMinutesToday).toBe(15);
    expect(afterStepGoal.progressPercent).toBe(67);
  });

  it('incorporates SM-2 flashcards, marks ahead pacing on quota completion, and scales zero-state load by progress', () => {
    const dueCards: FlashcardRecord[] = [
      {
        id: 'fc-1',
        userId: 'stu-dyn-1',
        domain: 'OSPF',
        track: 'networking',
        frontEn: 'Q1',
        frontFr: 'Q1',
        backEn: 'A1',
        backFr: 'A1',
        intervalDays: 0,
        easeFactor: 2.5,
        repetitions: 0,
        nextReviewAt: '2026-06-01T08:00:00.000Z',
        reviewCount: 0,
        createdAt: '2026-05-30T00:00:00.000Z',
        updatedAt: '2026-05-30T00:00:00.000Z',
      },
      {
        id: 'fc-2',
        userId: 'stu-dyn-1',
        domain: 'OSPF',
        track: 'networking',
        frontEn: 'Q2',
        frontFr: 'Q2',
        backEn: 'A2',
        backFr: 'A2',
        intervalDays: 1,
        easeFactor: 2.5,
        repetitions: 1,
        nextReviewAt: '2026-06-05T08:00:00.000Z',
        lastReviewedAt: '2026-06-01T09:00:00.000Z',
        reviewCount: 1,
        createdAt: '2026-05-30T00:00:00.000Z',
        updatedAt: '2026-06-01T09:00:00.000Z',
      },
    ];

    const completedAllToday: StudyPlanRecord = {
      ...samplePlan(),
      steps: [
        {
          ...samplePlan().steps[0],
          scheduledDate: '2026-06-01',
          completed: true,
          completedAt: '2026-06-01T09:30:00.000Z',
        },
      ],
    };

    const aheadGoal = recalculateDailyStudyGoal({
      plan: completedAllToday,
      cards: dueCards,
      userId: 'stu-dyn-1',
      nowMs: Date.parse('2026-06-01T12:00:00.000Z'),
    });
    expect(aheadGoal.dueFlashcardsCount).toBe(1);
    expect(aheadGoal.flashcardMinutesEstimate).toBe(2);
    expect(aheadGoal.flashcardsReviewedToday).toBe(1);
    expect(aheadGoal.completedMinutesToday).toBe(32); // 30 + round(1.5)
    expect(aheadGoal.pacingStatus).toBe('ahead');

    // Zero-state baseline scales down as labs are completed and scores improve
    const noviceGoal = recalculateDailyStudyGoal({
      plan: null,
      userId: 'stu-dyn-1',
      completedLabsCount: 0,
      recentScores: [55],
      nowMs: Date.parse('2026-06-01T12:00:00.000Z'),
    });
    const advancedGoal = recalculateDailyStudyGoal({
      plan: null,
      userId: 'stu-dyn-1',
      completedLabsCount: 6,
      recentScores: [92],
      nowMs: Date.parse('2026-06-01T12:00:00.000Z'),
    });
    expect(noviceGoal.dailyMinutesTarget).toBeGreaterThan(advancedGoal.dailyMinutesTarget);
  });
});

