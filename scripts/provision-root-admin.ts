import dotenv from 'dotenv';
import { getAdminAuth, getAdminDb } from '../server/services/firebaseAdmin';
import { writeAuditLog } from '../server/services/auditLogService';
import { getRootSystemAdminEmail } from '../server/routes/auth';

dotenv.config();

async function provisionRootAdmin() {
  const targetEmail = getRootSystemAdminEmail();
  const adminAuth = getAdminAuth();
  const db = getAdminDb();
  const nowIso = new Date().toISOString();

  console.log(`Checking Firebase Auth & Firestore provisioning for root system_admin: ${targetEmail}`);

  let authUid: string | null = null;
  let authDisplayName = 'Christian Siaben (System Admin)';
  let authPhotoUrl: string | null = null;

  try {
    const fbUser = await adminAuth.getUserByEmail(targetEmail);
    authUid = fbUser.uid;
    authDisplayName = fbUser.displayName || authDisplayName;
    authPhotoUrl = fbUser.photoURL || null;

    if (!fbUser.emailVerified) {
      await adminAuth.updateUser(fbUser.uid, { emailVerified: true });
    }

    await adminAuth.setCustomUserClaims(fbUser.uid, {
      role: 'system_admin',
      status: 'active',
      linkedStudentIds: [],
    });
    console.log(`Updated Firebase Auth custom claims (role=system_admin, status=active) for UID: ${fbUser.uid}`);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'auth/user-not-found') {
      console.log(
        `No existing Firebase Auth user for ${targetEmail} yet (will auto-promote via /api/auth/bootstrap on first Google/GitHub sign-in).`
      );
    } else {
      console.warn(`Firebase Admin Auth API skipped (${msg.slice(0, 140)}). Proceeding to Firestore check...`);
    }
  }

  const targetDocId = authUid || 'seed-sysadmin-01';

  try {
    const existingUsersSnap = await db.collection('users').where('email', '==', targetEmail).get();

    for (const docSnap of existingUsersSnap.docs) {
      if (authUid && docSnap.id.startsWith('seed-') && docSnap.id !== authUid) {
        await db.collection('users').doc(docSnap.id).delete();
        console.log(`Removed synthetic seed record ${docSnap.id} in favor of real Firebase UID ${authUid}.`);
      }
    }

    await db
      .collection('users')
      .doc(targetDocId)
      .set(
        {
          id: targetDocId,
          email: targetEmail,
          displayName: authDisplayName,
          photoURL: authPhotoUrl,
          role: 'system_admin',
          status: 'active',
          enrolledTrack: 'dual',
          preferredLanguage: 'en',
          linkedStudentIds: [],
          completedLabs: 0,
          totalLabs: 28,
          certReadiness: 0,
          approvedBy: 'system:root-provision',
          createdAt: nowIso,
          lastLoginAt: nowIso,
        },
        { merge: true }
      );

    await writeAuditLog(db, {
      actorUid: targetDocId,
      actor: targetEmail,
      actorRole: 'system_admin',
      action: authUid ? 'ROOT_SYSADMIN_PROVISIONED' : 'ROOT_SYSADMIN_PREREGISTERED',
      target: targetDocId,
      oldRole: 'none',
      newRole: 'system_admin',
      reason: 'Direct Firebase root system administrator provisioning check',
      status: 'SUCCESS',
    });

    console.log(`Firestore users/${targetDocId} confirmed with role=system_admin, status=active.`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions')) {
      console.warn(
        `Firestore Admin SDK skipped (cross-project ADC lacks IAM on target project without FIREBASE_SERVICE_ACCOUNT_JSON): ${msg}`
      );
      console.log(
        `Root system_admin (${targetEmail}) remains enforced automatically on first Google/GitHub sign-in via /api/auth/bootstrap, client Firestore sync, and deployed firestore.rules.`
      );
      return;
    }
    throw err;
  }
}

provisionRootAdmin().catch((err) => {
  console.error('Root admin provisioning check failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
