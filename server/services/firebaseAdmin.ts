import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, cert, applicationDefault, App } from 'firebase-admin/app';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getFirestore, Firestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AppletFirebaseConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadAppletConfig(): AppletFirebaseConfig {
  const configPath = path.resolve(__dirname, '../../firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  return JSON.parse(raw) as AppletFirebaseConfig;
}

let cachedApp: App | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseAdminApp(): App {
  if (cachedApp) return cachedApp;

  if (getApps().length > 0) {
    cachedApp = getApps()[0];
    return cachedApp;
  }

  const config = loadAppletConfig();
  const projectId = process.env.FIREBASE_PROJECT_ID || config.projectId;
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (serviceAccountJson) {
    const parsed = JSON.parse(serviceAccountJson);
    cachedApp = initializeApp({
      credential: cert(parsed),
      projectId,
    });
  } else if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    cachedApp = initializeApp({ projectId });
  } else {
    try {
      cachedApp = initializeApp({
        credential: applicationDefault(),
        projectId,
      });
    } catch {
      // Fallback initialization using projectId so token verification via Google public certs still works
      cachedApp = initializeApp({ projectId });
    }
  }

  return cachedApp;
}

export function getAdminAuth(): Auth {
  if (!cachedAuth) {
    cachedAuth = getAuth(getFirebaseAdminApp());
  }
  return cachedAuth;
}

export function getAdminDb(): Firestore {
  if (!cachedDb) {
    const config = loadAppletConfig();
    const databaseId = process.env.FIRESTORE_DATABASE_ID || config.firestoreDatabaseId;
    cachedDb = databaseId
      ? getFirestore(getFirebaseAdminApp(), databaseId)
      : getFirestore(getFirebaseAdminApp());
  }
  return cachedDb;
}
