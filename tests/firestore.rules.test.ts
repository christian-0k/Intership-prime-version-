import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'netmentor-rules-test',
    firestore: {
      rules: fs.readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Firestore Zero-Trust Security Rules (Phase 0)', () => {
  it('blocks unauthenticated reads and writes on protected collections', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'users', 'student-1')));
    await assertFails(getDocs(collection(anonDb, 'lab_submissions')));
    await assertFails(getDocs(collection(anonDb, 'grades')));
    await assertFails(getDocs(collection(anonDb, 'cohort_attendance')));
    await assertFails(getDocs(collection(anonDb, 'system_audit_logs')));
  });

  it('allows pending user creation with role: null and status: pending, and denies self-promotion', async () => {
    const uid = 'new-user-1';
    const db = testEnv.authenticatedContext(uid, { email: 'new@netmentor.io' }).firestore();

    await assertSucceeds(
      setDoc(doc(db, 'users', uid), {
        id: uid,
        email: 'new@netmentor.io',
        displayName: 'New User',
        role: null,
        status: 'pending',
        enrolledTrack: 'dual',
        preferredLanguage: 'en',
        linkedStudentIds: [],
        completedLabs: 0,
        totalLabs: 28,
        certReadiness: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: '2026-01-01T00:00:00.000Z',
      })
    );

    const badUid = 'attacker-1';
    const attackerDb = testEnv.authenticatedContext(badUid, { email: 'bad@netmentor.io' }).firestore();
    await assertFails(
      setDoc(doc(attackerDb, 'users', badUid), {
        id: badUid,
        email: 'bad@netmentor.io',
        displayName: 'Attacker',
        role: 'admin',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
      })
    );
  });

  it('prevents users from modifying their own role, status, or certReadiness', async () => {
    const uid = 'student-1';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', uid), {
        id: uid,
        email: 's1@netmentor.io',
        displayName: 'Student One',
        role: 'student',
        status: 'active',
        enrolledTrack: 'networking',
        preferredLanguage: 'en',
        linkedStudentIds: [],
        completedLabs: 2,
        totalLabs: 28,
        certReadiness: 15,
        createdAt: '2026-01-01T00:00:00.000Z',
      });
    });

    const studentDb = testEnv
      .authenticatedContext(uid, { role: 'student', status: 'active' })
      .firestore();

    await assertSucceeds(updateDoc(doc(studentDb, 'users', uid), { displayName: 'Student Renamed' }));
    await assertFails(updateDoc(doc(studentDb, 'users', uid), { role: 'system_admin' }));
    await assertFails(updateDoc(doc(studentDb, 'users', uid), { status: 'suspended' }));
    await assertFails(updateDoc(doc(studentDb, 'users', uid), { certReadiness: 100 }));
  });

  it('denies non-system-admin writes to system_audit_logs, grades, certificates, and guardian_links while keeping system_audit_logs append-only even for system_admin', async () => {
    const adminDb = testEnv
      .authenticatedContext('adm-1', { role: 'admin', status: 'active' })
      .firestore();

    await assertFails(
      setDoc(doc(adminDb, 'system_audit_logs', 'log-1'), {
        id: 'log-1',
        timestamp: '2026-01-01T00:00:00.000Z',
        actorUid: 'adm-1',
        actor: 'adm@netmentor.io',
        actorRole: 'admin',
        action: 'FAKE',
        target: 'x',
        status: 'SUCCESS',
        merkleHash: '0x12345678',
      })
    );
    await assertFails(setDoc(doc(adminDb, 'grades', 'g-1'), { id: 'g-1', studentId: 's-1' }));
    await assertFails(setDoc(doc(adminDb, 'certificates', 'c-1'), { id: 'c-1', studentId: 's-1' }));
    await assertFails(
      setDoc(doc(adminDb, 'guardian_links', 'gl-1'), {
        id: 'gl-1',
        guardianId: 'g-1',
        studentId: 's-1',
        consentStatus: 'granted',
        createdBy: 'adm-1',
        createdAt: '2026-01-01T00:00:00.000Z',
      })
    );

    const rootAdminDb = testEnv
      .authenticatedContext('root-1', {
        email: 'christiansiabenankam@gmail.com',
        email_verified: true,
        role: 'system_admin',
        status: 'active',
      })
      .firestore();

    // Root system_admin can append-only create system_audit_logs, never update or delete
    await assertSucceeds(
      setDoc(doc(rootAdminDb, 'system_audit_logs', 'log-root-1'), {
        id: 'log-root-1',
        timestamp: '2026-01-01T00:00:00.000Z',
        actorUid: 'root-1',
        actor: 'christiansiabenankam@gmail.com',
        actorRole: 'system_admin',
        action: 'POLICY_UPDATED',
        target: 'system_settings/platform',
        status: 'SUCCESS',
        merkleHash: '0xabcdef123456',
      })
    );
    await assertFails(
      updateDoc(doc(rootAdminDb, 'system_audit_logs', 'log-root-1'), { action: 'TAMPERED' })
    );
    await assertFails(deleteDoc(doc(rootAdminDb, 'system_audit_logs', 'log-root-1')));
  });

  it('scopes lab_submissions reads to owner/staff and forbids client grading writes', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'lab_submissions', 'sub-1'), {
        id: 'sub-1',
        studentId: 'student-1',
        labId: 'lab-1',
        status: 'in_progress',
      });
      await setDoc(doc(ctx.firestore(), 'lab_submissions', 'sub-2'), {
        id: 'sub-2',
        studentId: 'student-2',
        labId: 'lab-1',
        status: 'submitted',
      });
    });

    const student1Db = testEnv
      .authenticatedContext('student-1', { role: 'student', status: 'active' })
      .firestore();

    await assertSucceeds(getDoc(doc(student1Db, 'lab_submissions', 'sub-1')));
    await assertFails(getDoc(doc(student1Db, 'lab_submissions', 'sub-2')));
    await assertFails(getDocs(collection(student1Db, 'lab_submissions')));
    await assertFails(updateDoc(doc(student1Db, 'lab_submissions', 'sub-1'), { status: 'graded' }));

    const instructorDb = testEnv
      .authenticatedContext('inst-1', { role: 'instructor', status: 'active' })
      .firestore();
    await assertFails(updateDoc(doc(instructorDb, 'lab_submissions', 'sub-2'), { status: 'graded' }));
  });

  it('limits guardian reads of cohort_attendance and grades strictly to linkedStudentIds', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'cohort_attendance', 'att-1'), {
        id: 'att-1',
        studentId: 'student-1',
        date: '2026-01-10',
        status: 'present',
      });
      await setDoc(doc(ctx.firestore(), 'cohort_attendance', 'att-2'), {
        id: 'att-2',
        studentId: 'student-99',
        date: '2026-01-10',
        status: 'present',
      });
      await setDoc(doc(ctx.firestore(), 'grades', 'grade-1'), {
        id: 'grade-1',
        studentId: 'student-1',
        score: 92,
      });
      await setDoc(doc(ctx.firestore(), 'grades', 'grade-2'), {
        id: 'grade-2',
        studentId: 'student-99',
        score: 88,
      });
    });

    const guardianDb = testEnv
      .authenticatedContext('guard-1', {
        role: 'guardian',
        status: 'active',
        linkedStudentIds: ['student-1'],
      })
      .firestore();

    await assertSucceeds(getDoc(doc(guardianDb, 'cohort_attendance', 'att-1')));
    await assertFails(getDoc(doc(guardianDb, 'cohort_attendance', 'att-2')));
    await assertSucceeds(getDoc(doc(guardianDb, 'grades', 'grade-1')));
    await assertFails(getDoc(doc(guardianDb, 'grades', 'grade-2')));
  });

  it('allows verified christiansiabenankam@gmail.com to self-bootstrap system_admin while blocking unverified spoofing', async () => {
    const rootUid = 'root-christian-uid';
    const verifiedRootDb = testEnv
      .authenticatedContext(rootUid, {
        email: 'christiansiabenankam@gmail.com',
        email_verified: true,
      })
      .firestore();

    await assertSucceeds(
      setDoc(doc(verifiedRootDb, 'users', rootUid), {
        id: rootUid,
        email: 'christiansiabenankam@gmail.com',
        displayName: 'Christian Siaben (System Admin)',
        role: 'system_admin',
        status: 'active',
        enrolledTrack: 'dual',
        preferredLanguage: 'en',
        linkedStudentIds: [],
        completedLabs: 0,
        totalLabs: 28,
        certReadiness: 0,
        approvedBy: 'system:root-bootstrap',
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: '2026-01-01T00:00:00.000Z',
      })
    );

    const spoofUid = 'spoof-root-uid';
    const unverifiedRootDb = testEnv
      .authenticatedContext(spoofUid, {
        email: 'christiansiabenankam@gmail.com',
        email_verified: false,
      })
      .firestore();

    await assertFails(
      setDoc(doc(unverifiedRootDb, 'users', spoofUid), {
        id: spoofUid,
        email: 'christiansiabenankam@gmail.com',
        displayName: 'Spoofer',
        role: 'system_admin',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
      })
    );
  });

  it('enforces strict user ownership and immutability on ai_chat_threads, hardware_sim_runs, and studio_clips', async () => {
    const s1Db = testEnv
      .authenticatedContext('student-1', { role: 'student', status: 'active' })
      .firestore();
    const s2Db = testEnv
      .authenticatedContext('student-2', { role: 'student', status: 'active' })
      .firestore();

    // ai_chat_threads: create/update own thread, deny cross-user read or userId spoofing
    await assertSucceeds(
      setDoc(doc(s1Db, 'ai_chat_threads', 'thread-1'), {
        id: 'thread-1',
        userId: 'student-1',
        surface: 'tutor',
        title: 'OSPF EXSTART Investigation',
        modelPreference: 'auto',
        lastModelUsed: 'gemini-4-hydrogen',
        messages: [{ role: 'user', text: 'Why is OSPF stuck in EXSTART?' }],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(s2Db, 'ai_chat_threads', 'thread-1')));
    await assertFails(
      setDoc(doc(s2Db, 'ai_chat_threads', 'thread-spoof'), {
        id: 'thread-spoof',
        userId: 'student-1',
        surface: 'copilot',
        title: 'Spoofed',
        modelPreference: 'auto',
        messages: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );

    // hardware_sim_runs: create own run, deny updates/deletes
    await assertSucceeds(
      setDoc(doc(s1Db, 'hardware_sim_runs', 'run-1'), {
        id: 'run-1',
        userId: 'student-1',
        assembly: 'atx_bench',
        scenarioId: 'psu_12v_sag',
        mode: 'guided_challenge',
        score: 95,
        maxScore: 100,
        passed: true,
        stepsCompleted: ['esd_strap', 'probe_12v', 'swap_psu'],
        completedAt: '2026-01-01T00:05:00.000Z',
      })
    );
    await assertFails(updateDoc(doc(s1Db, 'hardware_sim_runs', 'run-1'), { score: 100 }));
    await assertFails(getDoc(doc(s2Db, 'hardware_sim_runs', 'run-1')));

    // studio_clips: create/delete own clip metadata, deny updates
    await assertSucceeds(
      setDoc(doc(s1Db, 'studio_clips', 'clip-1'), {
        id: 'clip-1',
        userId: 'student-1',
        userRole: 'student',
        title: 'VLAN Trunking Flow',
        preset: 'packet_flow',
        aspectRatio: '16:9',
        durationSeconds: 6,
        mimeType: 'video/webm',
        createdAt: '2026-01-01T00:10:00.000Z',
      })
    );
    await assertFails(updateDoc(doc(s1Db, 'studio_clips', 'clip-1'), { title: 'Tampered' }));
    await assertFails(deleteDoc(doc(s2Db, 'studio_clips', 'clip-1')));
    await assertSucceeds(deleteDoc(doc(s1Db, 'studio_clips', 'clip-1')));

    // quiz_attempts: owner creates own attempt, staff/linked guardian can read, updates denied
    await assertSucceeds(
      setDoc(doc(s1Db, 'quiz_attempts', 'quiz-att-1'), {
        id: 'quiz-att-1',
        userId: 'student-1',
        userRole: 'student',
        track: 'dual',
        mode: 'timed',
        quizTitle: 'Dual CCNA & A+ Readiness Exam',
        score: 8,
        maxScore: 10,
        percentage: 80,
        passed: true,
        domainBreakdown: [{ domain: 'Hardware Maintenance', correct: 4, total: 5 }],
        durationSeconds: 185,
        completedAt: '2026-01-01T00:15:00.000Z',
      })
    );
    await assertFails(updateDoc(doc(s1Db, 'quiz_attempts', 'quiz-att-1'), { score: 10 }));
    await assertFails(getDoc(doc(s2Db, 'quiz_attempts', 'quiz-att-1')));
    await assertFails(
      setDoc(doc(s2Db, 'quiz_attempts', 'quiz-att-spoof'), {
        id: 'quiz-att-spoof',
        userId: 'student-1',
        track: 'networking',
        mode: 'practice',
        quizTitle: 'Spoofed',
        score: 4,
        maxScore: 4,
        percentage: 100,
        passed: true,
        domainBreakdown: [],
        durationSeconds: 20,
        completedAt: '2026-01-01T00:16:00.000Z',
      })
    );
  });

  it('enforces role-scoped access for Phase 1 operational collections and org_manager parity', async () => {
    const instructorDb = testEnv
      .authenticatedContext('inst-1', { role: 'instructor', status: 'active' })
      .firestore();
    const labTechDb = testEnv
      .authenticatedContext('tech-1', { role: 'lab_tech', status: 'active' })
      .firestore();
    const orgMgrDb = testEnv
      .authenticatedContext('org-1', { role: 'org_manager', status: 'active' })
      .firestore();
    const guardianDb = testEnv
      .authenticatedContext('guard-1', {
        role: 'guardian',
        status: 'active',
        linkedStudentIds: ['student-1'],
      })
      .firestore();
    const studentDb = testEnv
      .authenticatedContext('student-1', { role: 'student', status: 'active' })
      .firestore();
    const otherStudentDb = testEnv
      .authenticatedContext('student-2', { role: 'student', status: 'active' })
      .firestore();

    // authored_labs: instructor create/update own, student denied
    await assertSucceeds(
      setDoc(doc(instructorDb, 'authored_labs', 'lab-draft-1'), {
        id: 'lab-draft-1',
        title: 'OSPF MTU Drill',
        track: 'networking',
        yamlContent: 'lab_id: "lab-draft-1"',
        status: 'draft',
        authorUid: 'inst-1',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(studentDb, 'authored_labs', 'lab-draft-1')));

    // spares_inventory & purchase_orders: lab_tech CRUD, student denied
    await assertSucceeds(
      setDoc(doc(labTechDb, 'spares_inventory', 'spare-1'), {
        id: 'spare-1',
        sku: 'AMP-C6-01',
        name: 'Cat6 Patch Cable',
        category: 'Patch',
        quantity: 20,
        status: 'LOW STOCK',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertSucceeds(
      setDoc(doc(labTechDb, 'purchase_orders', 'po-1'), {
        id: 'po-1',
        poNumber: 'PO-2026-001',
        supplier: 'CDW Logistics',
        totalUsd: 198.5,
        status: 'ordered',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(studentDb, 'spares_inventory', 'spare-1')));
    await assertFails(getDoc(doc(studentDb, 'purchase_orders', 'po-1')));

    // org_seat_actions & org_manager read parity
    await assertSucceeds(
      setDoc(doc(orgMgrDb, 'org_seat_actions', 'seat-act-1'), {
        id: 'seat-act-1',
        memberId: 'student-1',
        email: 's1@org.com',
        action: 'invite',
        actorUid: 'org-1',
        syncedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(studentDb, 'org_seat_actions', 'seat-act-1')));

    // guardian_preferences: owner only
    await assertSucceeds(
      setDoc(doc(guardianDb, 'guardian_preferences', 'guard-1'), {
        uid: 'guard-1',
        emailAlerts: true,
        smsAlerts: false,
        webhookAlerts: true,
        attFloor: 80,
        failThreshold: 2,
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(studentDb, 'guardian_preferences', 'guard-1')));

    // lesson_notes: strictly owner
    await assertSucceeds(
      setDoc(doc(studentDb, 'lesson_notes', 'student-1_lesson-04'), {
        id: 'student-1_lesson-04',
        uid: 'student-1',
        courseId: 'course-ccna',
        lessonId: 'lesson-04',
        text: 'Native VLAN mismatch throws CDP warning.',
        completed: true,
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(otherStudentDb, 'lesson_notes', 'student-1_lesson-04')));

    // ai_escalations: student creates, instructor reads/responds, other student denied
    await assertSucceeds(
      setDoc(doc(studentDb, 'ai_escalations', 'esc-1'), {
        id: 'esc-1',
        studentId: 'student-1',
        studentName: 'Student One',
        topic: 'OSPF EXSTART',
        question: 'Why does MTU 1400 stall DBD exchange?',
        status: 'open',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(otherStudentDb, 'ai_escalations', 'esc-1')));
    await assertSucceeds(
      updateDoc(doc(instructorDb, 'ai_escalations', 'esc-1'), {
        status: 'resolved',
        instructorResponse: 'DBD packets carry MTU field and must match across peers.',
        respondedBy: 'inst-1',
        updatedAt: '2026-01-01T01:00:00.000Z',
      })
    );
  });

  it('enforces Phase 2 published authored_labs, catalog_courses, and recipient-scoped notifications', async () => {
    const instructorDb = testEnv
      .authenticatedContext('inst-1', { role: 'instructor', status: 'active' })
      .firestore();
    const studentDb = testEnv
      .authenticatedContext('student-1', { role: 'student', status: 'active' })
      .firestore();
    const otherStudentDb = testEnv
      .authenticatedContext('student-2', { role: 'student', status: 'active' })
      .firestore();
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // authored_labs: draft hidden from student, published readable by active student
    await assertSucceeds(
      setDoc(doc(instructorDb, 'authored_labs', 'lab-pub-1'), {
        id: 'lab-pub-1',
        title: 'OSPF MTU Fix',
        track: 'networking',
        yamlContent: 'lab_id: "lab-pub-1"',
        status: 'published',
        authorUid: 'inst-1',
        updatedAt: '2026-11-01T00:00:00.000Z',
      })
    );
    await assertSucceeds(getDoc(doc(studentDb, 'authored_labs', 'lab-pub-1')));

    // catalog_courses: instructor writes, public reads published only
    await assertSucceeds(
      setDoc(doc(instructorDb, 'catalog_courses', 'course-ccna'), {
        id: 'course-ccna',
        slug: 'cisco-ccna-200-301',
        domain: 'Networking',
        cert: 'Cisco CCNA',
        level: 'Intermediate',
        titleEn: 'Cisco CCNA 200-301',
        descriptionEn: 'Enterprise routing & switching.',
        published: true,
        updatedAt: '2026-11-01T00:00:00.000Z',
      })
    );
    await assertSucceeds(getDoc(doc(anonDb, 'catalog_courses', 'course-ccna')));
    await assertFails(
      setDoc(doc(studentDb, 'catalog_courses', 'course-spoof'), {
        id: 'course-spoof',
        slug: 'spoof',
        domain: 'Networking',
        cert: 'CCNA',
        level: 'Beginner',
        titleEn: 'Spoof',
        descriptionEn: 'Invalid',
        published: true,
        updatedAt: '2026-11-01T00:00:00.000Z',
      })
    );

    // notifications: instructor creates for student-1, student-1 marks read, student-2 denied
    await assertSucceeds(
      setDoc(doc(instructorDb, 'notifications', 'notif-1'), {
        id: 'notif-1',
        recipientUid: 'student-1',
        recipientRole: 'student',
        category: 'grade',
        titleEn: 'Lab Graded',
        bodyEn: 'Your lab submission received 95%.',
        targetPath: '/dashboard',
        read: false,
        createdBy: 'inst-1',
        createdAt: '2026-11-01T00:00:00.000Z',
      })
    );
    await assertFails(getDoc(doc(otherStudentDb, 'notifications', 'notif-1')));
    await assertSucceeds(updateDoc(doc(studentDb, 'notifications', 'notif-1'), { read: true }));
    await assertFails(
      updateDoc(doc(studentDb, 'notifications', 'notif-1'), { titleEn: 'Tampered' })
    );
  });

  it('enforces Phase 3 cohorts CRUD, verifiedByServer guard on hardware_sim_runs, and published studio_clips reads', async () => {
    const instructorDb = testEnv
      .authenticatedContext('inst-1', { role: 'instructor', status: 'active' })
      .firestore();
    const orgMgrDb = testEnv
      .authenticatedContext('org-1', { role: 'org_manager', status: 'active' })
      .firestore();
    const studentDb = testEnv
      .authenticatedContext('student-1', { role: 'student', status: 'active' })
      .firestore();
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // cohorts: instructor & org_manager CRUD, student denied create, student can read active cohort
    await assertSucceeds(
      setDoc(doc(instructorDb, 'cohorts', 'coh-2026-a'), {
        id: 'coh-2026-a',
        name: 'Douala Fall Dual-Track',
        code: 'DLA-26A',
        track: 'dual',
        instructorId: 'inst-1',
        studentIds: ['student-1'],
        targetCert: 'Cisco CCNA + CompTIA A+',
        status: 'active',
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      })
    );
    await assertSucceeds(getDoc(doc(orgMgrDb, 'cohorts', 'coh-2026-a')));
    await assertSucceeds(getDoc(doc(studentDb, 'cohorts', 'coh-2026-a')));
    await assertFails(
      setDoc(doc(studentDb, 'cohorts', 'coh-spoof'), {
        id: 'coh-spoof',
        name: 'Spoofed Cohort',
        code: 'SPF-1',
        track: 'networking',
        instructorId: 'student-1',
        studentIds: ['student-1'],
        status: 'active',
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      })
    );

    // hardware_sim_runs: client cannot spoof verifiedByServer: true
    await assertFails(
      setDoc(doc(studentDb, 'hardware_sim_runs', 'run-spoof-verified'), {
        id: 'run-spoof-verified',
        userId: 'student-1',
        assembly: 'atx_bench',
        scenarioId: 'psu_12v_sag',
        mode: 'guided_challenge',
        score: 100,
        maxScore: 100,
        passed: true,
        stepsCompleted: ['esd'],
        verifiedByServer: true,
        completedAt: '2026-11-01T00:00:00.000Z',
      })
    );

    // studio_clips: instructor can publish clip for public course read; student cannot publish directly
    await assertSucceeds(
      setDoc(doc(instructorDb, 'studio_clips', 'clip-pub-1'), {
        id: 'clip-pub-1',
        userId: 'inst-1',
        userRole: 'instructor',
        title: 'ATX 12V Rail Diagnostics',
        preset: 'power_rail',
        aspectRatio: '16:9',
        durationSeconds: 8,
        mimeType: 'video/webm',
        linkedTrack: 'maintenance',
        linkedCourseSlug: 'comptia-a-plus-core-1-2',
        published: true,
        createdAt: '2026-11-01T00:00:00.000Z',
      })
    );
    await assertSucceeds(getDoc(doc(anonDb, 'studio_clips', 'clip-pub-1')));
    await assertFails(
      setDoc(doc(studentDb, 'studio_clips', 'clip-student-pub'), {
        id: 'clip-student-pub',
        userId: 'student-1',
        userRole: 'student',
        title: 'Unauthorized Public Clip',
        preset: 'packet_flow',
        aspectRatio: '16:9',
        durationSeconds: 6,
        mimeType: 'video/webm',
        published: true,
        createdAt: '2026-11-01T00:00:00.000Z',
      })
    );
  });
});


