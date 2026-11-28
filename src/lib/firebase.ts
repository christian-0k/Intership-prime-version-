import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  GithubAuthProvider,
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  getDocFromServer,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { AccountStatus, UserRole } from '../types/auth';

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

const OFFLINE_FIRESTORE_CACHE_BYTES = 150 * 1024 * 1024; // 150 MB raised threshold per PRD 7.2

function initPersistentFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
          cacheSizeBytes: OFFLINE_FIRESTORE_CACHE_BYTES,
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const firestore: Firestore = initPersistentFirestore();
export const db = firestore;

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const githubProvider = new GithubAuthProvider();

googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(firestore, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline fallback engaged.');
      return false;
    }
    return true;
  }
}

export async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return { 'Content-Type': 'application/json' };
  }
  const token = await currentUser.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export interface UserProfileData {
  id: string;
  email: string;
  phoneNumber?: string | null;
  displayName?: string;
  photoURL?: string | null;
  role: UserRole | null;
  status: AccountStatus;
  enrolledTrack?: 'maintenance' | 'networking' | 'dual' | 'none';
  preferredLanguage?: 'en' | 'fr';
  linkedStudentIds?: string[];
  completedLabs?: number;
  totalLabs?: number;
  certReadiness?: number;
  orgName?: string | null;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface UserProgressData {
  userId: string;
  role: UserRole | null;
  status: AccountStatus;
  displayName: string;
  email: string;
  enrolledTrack: 'maintenance' | 'networking' | 'dual' | 'none';
  completedLabs: number;
  totalLabs: number;
  certReadiness: number;
  lastActiveLabId?: string;
  lastLoginAt: string;
}

export const ROOT_SYSTEM_ADMIN_EMAIL = 'christiansiabenankam@gmail.com';

export function isVerifiedRootAdminUser(
  fbUser: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  return Boolean(
    fbUser?.emailVerified &&
      fbUser.email?.trim().toLowerCase() === ROOT_SYSTEM_ADMIN_EMAIL
  );
}

/**
 * Registers an initial pending profile document for newly signed-in users.
 * Clients cannot assign privileged roles; role is strictly null and status is 'pending'.
 */
export async function createPendingUserDoc(
  userId: string,
  data: { email?: string; phoneNumber?: string | null; displayName?: string; photoURL?: string | null; preferredLanguage?: 'en' | 'fr' }
): Promise<void> {
  const path = `users/${userId}`;
  const nowIso = new Date().toISOString();
  const payload = {
    id: userId,
    email: data.email || '',
    phoneNumber: data.phoneNumber || null,
    displayName: data.displayName || 'Pending Applicant',
    photoURL: data.photoURL || null,
    role: null,
    status: 'pending' as const,
    enrolledTrack: 'dual' as const,
    preferredLanguage: data.preferredLanguage || 'en',
    linkedStudentIds: [] as string[],
    completedLabs: 0,
    totalLabs: 28,
    certReadiness: 0,
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };

  try {
    const userDocRef = doc(firestore, 'users', userId);
    const existing = await getDoc(userDocRef);
    if (!existing.exists()) {
      await setDoc(userDocRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Creates or promotes the verified Root System Admin user document directly in Firestore.
 * Enforced server-side & in firestore.rules via verified email claim matching christiansiabenankam@gmail.com.
 */
export async function ensureRootAdminDoc(
  userId: string,
  data: { email?: string | null; phoneNumber?: string | null; displayName?: string | null; photoURL?: string | null; preferredLanguage?: 'en' | 'fr' }
): Promise<void> {
  const path = `users/${userId}`;
  const nowIso = new Date().toISOString();
  const normalizedEmail = (data.email || ROOT_SYSTEM_ADMIN_EMAIL).trim().toLowerCase();

  try {
    const userDocRef = doc(firestore, 'users', userId);
    const existing = await getDoc(userDocRef);
    if (!existing.exists()) {
      await setDoc(userDocRef, {
        id: userId,
        email: normalizedEmail,
        phoneNumber: data.phoneNumber || null,
        displayName: data.displayName || 'Christian Siaben (System Admin)',
        photoURL: data.photoURL || null,
        role: 'system_admin',
        status: 'active',
        enrolledTrack: 'dual',
        preferredLanguage: data.preferredLanguage || 'en',
        linkedStudentIds: [] as string[],
        completedLabs: 0,
        totalLabs: 28,
        certReadiness: 0,
        approvedBy: 'system:root-bootstrap',
        createdAt: nowIso,
        lastLoginAt: nowIso,
      });
    } else {
      const prev = existing.data() as UserProfileData & { approvedBy?: string };
      await setDoc(
        userDocRef,
        {
          id: userId,
          email: normalizedEmail,
          phoneNumber: prev.phoneNumber ?? data.phoneNumber ?? null,
          displayName: data.displayName || prev.displayName || 'Christian Siaben (System Admin)',
          photoURL: data.photoURL || prev.photoURL || null,
          role: 'system_admin',
          status: 'active',
          enrolledTrack: prev.enrolledTrack || 'dual',
          preferredLanguage: prev.preferredLanguage || data.preferredLanguage || 'en',
          linkedStudentIds: Array.isArray(prev.linkedStudentIds) ? prev.linkedStudentIds : [],
          completedLabs: prev.completedLabs ?? 0,
          totalLabs: prev.totalLabs ?? 28,
          certReadiness: prev.certReadiness ?? 0,
          approvedBy: prev.approvedBy || 'system:root-bootstrap',
          createdAt: prev.createdAt || nowIso,
          lastLoginAt: nowIso,
        },
        { merge: true }
      );
    }
  } catch (error) {
    console.warn(`ensureRootAdminDoc warning at ${path}:`, error);
  }
}

export async function getUserProgress(userId: string): Promise<UserProgressData | null> {
  const path = `users/${userId}`;
  try {
    const userDocRef = doc(firestore, 'users', userId);
    const snap = await getDoc(userDocRef);
    if (snap.exists()) {
      const data = snap.data() as UserProfileData;
      return {
        userId: data.id || userId,
        role: data.role ?? null,
        status: data.status || 'pending',
        displayName: data.displayName || 'User',
        email: data.email || '',
        enrolledTrack: data.enrolledTrack || 'dual',
        completedLabs: data.completedLabs ?? 0,
        totalLabs: data.totalLabs ?? 28,
        certReadiness: data.certReadiness ?? 0,
        lastLoginAt: data.lastLoginAt || new Date().toISOString(),
      };
    }
  } catch (error) {
    console.warn(`Firestore getUserProgress warning at ${path}:`, error);
  }
  return null;
}
