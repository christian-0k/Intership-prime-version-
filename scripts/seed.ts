import dotenv from 'dotenv';
import { getAdminAuth, getAdminDb } from '../server/services/firebaseAdmin';
import { writeAuditLog } from '../server/services/auditLogService';

dotenv.config();

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run dev seed script in NODE_ENV=production.');
  process.exit(1);
}

interface SeedUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'student' | 'instructor' | 'lab_tech' | 'org_manager' | 'manager' | 'guardian' | 'admin' | 'system_admin' | null;
  status: 'pending' | 'active' | 'suspended';
  track: 'maintenance' | 'networking' | 'dual';
  linkedStudentIds?: string[];
}

const SEED_USERS: SeedUser[] = [
  {
    uid: 'seed-sysadmin-01',
    email: process.env.ROOT_SYSTEM_ADMIN_EMAIL || 'christiansiabenankam@gmail.com',
    displayName: 'Christian Siaben (System Admin)',
    role: 'system_admin',
    status: 'active',
    track: 'dual',
  },
  {
    uid: 'seed-sysadmin-02',
    email: 'sysadmin2@netmentor.io',
    displayName: 'Dr. Helena Vance (Backup SysAdmin)',
    role: 'system_admin',
    status: 'active',
    track: 'dual',
  },
  {
    uid: 'seed-admin-01',
    email: 'registrar@netmentor.io',
    displayName: 'Claire Dubois (Registrar Admin)',
    role: 'admin',
    status: 'active',
    track: 'dual',
  },
  {
    uid: 'seed-manager-01',
    email: 'n.moreau@netmentor.io',
    displayName: 'Nadia Moreau (Academic Manager)',
    role: 'manager',
    status: 'active',
    track: 'dual',
  },
  {
    uid: 'seed-org-01',
    email: 's.chen@nexusglobal.com',
    displayName: 'Sarah Chen (Org Manager)',
    role: 'org_manager',
    status: 'active',
    track: 'dual',
  },
  {
    uid: 'seed-instructor-01',
    email: 'm.vance@netmentor.io',
    displayName: 'Dr. Marcus Vance (Instructor)',
    role: 'instructor',
    status: 'active',
    track: 'networking',
  },
  {
    uid: 'seed-labtech-01',
    email: 'e.rostova@netmentor.io',
    displayName: 'Elena Rostova (Lab Tech)',
    role: 'lab_tech',
    status: 'active',
    track: 'maintenance',
  },
  {
    uid: 'seed-student-01',
    email: 'alexandre.m@netmentor.io',
    displayName: 'Alexandre Mercer (Learner)',
    role: 'student',
    status: 'active',
    track: 'dual',
  },
  {
    uid: 'seed-guardian-01',
    email: 'a.vance@workforce-initiative.org',
    displayName: 'Arthur Vance (Sponsor)',
    role: 'guardian',
    status: 'active',
    track: 'networking',
    linkedStudentIds: ['seed-student-01'],
  },
  {
    uid: 'seed-pending-01',
    email: 'applicant@netmentor.io',
    displayName: 'New Applicant (Pending)',
    role: null,
    status: 'pending',
    track: 'dual',
  },
];

async function runSeed() {
  const db = getAdminDb();
  const adminAuth = getAdminAuth();
  const nowIso = new Date().toISOString();

  console.log('Seeding NetMentor.AI development database...');

  for (const u of SEED_USERS) {
    await db.collection('users').doc(u.uid).set(
      {
        id: u.uid,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        status: u.status,
        enrolledTrack: u.track,
        preferredLanguage: 'en',
        linkedStudentIds: u.linkedStudentIds || [],
        completedLabs: u.role === 'student' ? 14 : 0,
        totalLabs: 28,
        certReadiness: u.role === 'student' ? 78 : 0,
        createdAt: nowIso,
        lastLoginAt: nowIso,
      },
      { merge: true }
    );

    try {
      await adminAuth.setCustomUserClaims(u.uid, {
        role: u.role,
        status: u.status,
        linkedStudentIds: u.linkedStudentIds || [],
      });
    } catch {
      // Auth user may not exist in Firebase Auth unless emulator/real user exists; safe to ignore in Firestore-only seed
    }
  }

  await db.collection('guardian_links').doc('seed-guardian-01__seed-student-01').set({
    id: 'seed-guardian-01__seed-student-01',
    guardianId: 'seed-guardian-01',
    studentId: 'seed-student-01',
    relationship: 'Workforce Sponsor',
    createdBy: 'seed-sysadmin-01',
    createdAt: nowIso,
  });

  await db.collection('cohort_attendance').doc('att-seed-01').set({
    id: 'att-seed-01',
    studentId: 'seed-student-01',
    studentName: 'Alexandre Mercer',
    cohortId: 'COHORT-CCNA-2026-A',
    date: nowIso.split('T')[0],
    status: 'present',
    checkInMethod: 'QR_BADGE',
  });

  await db.collection('grades').doc('grade-seed-01').set({
    id: 'grade-seed-01',
    studentId: 'seed-student-01',
    labId: 'lab-vlan-trunking-01',
    labTitle: 'VLAN Trunking & 802.1Q Encapsulation',
    score: 94,
    maxScore: 100,
    gradedBy: 'seed-instructor-01',
    gradedAt: nowIso,
  });

  await db
    .collection('certificates')
    .doc('0x8f4d92a1c0e3b745fa9912cd34ef567890abcdef1234567890abcdef12345678')
    .set({
      id: '0x8f4d92a1c0e3b745fa9912cd34ef567890abcdef1234567890abcdef12345678',
      hash: '0x8f4d92a1c0e3b745fa9912cd34ef567890abcdef1234567890abcdef12345678',
      studentId: 'seed-student-01',
      studentName: 'Alexandre Mercer',
      trackTitle: 'Enterprise Network Engineering & Cisco IOS-XE Routing (CCNA 200-301 Track)',
      certAuthority: 'NetMentor.AI Academic & Industrial Credentials Board',
      issuedDate: nowIso.split('T')[0],
      merkleRoot: '0x99a4c8e711bf209a',
      passScore: '94.2% (Mastery)',
      skillsVerified: [
        'Multi-Area OSPFv2/v3 Configuration & Neighbor Adjacency',
        '802.1Q Trunking & Inter-VLAN Routing (SVI / ROAS)',
      ],
      revoked: false,
    });

  await db.collection('equipment_assets').doc('asset-r1-01').set({
    id: 'asset-r1-01',
    assetTag: 'NM-RTR-C2911-01',
    name: 'Cisco 2911 ISR Router — Pod 04',
    category: 'Router',
    status: 'online',
  });

  await db.collection('maintenance_logs').doc('maint-seed-01').set({
    id: 'maint-seed-01',
    assetId: 'asset-r1-01',
    title: 'Inspect SFP fiber transceiver optical power level',
    severity: 'low',
    status: 'resolved',
  });

  await db.collection('org_tenants').doc('ORG-8842').set({
    id: 'ORG-8842',
    name: 'Nexus Global IT',
    slug: 'nexus-global-it',
    tier: 'ENTERPRISE PRO',
    seatsAllocated: 160,
  });

  await writeAuditLog(db, {
    actorUid: 'seed-sysadmin-01',
    actor: 'christiansiabenankam@gmail.com',
    actorRole: 'system_admin',
    action: 'DEV_SEED_EXECUTED',
    target: 'all_collections',
    reason: 'Local development seed script completed',
    status: 'SUCCESS',
  });

  console.log('Seed completed cleanly.');
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
