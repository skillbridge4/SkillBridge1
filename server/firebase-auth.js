import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(serverDirectory, '..');
dotenv.config({ path: resolve(projectRoot, '.env') });
dotenv.config({ path: resolve(serverDirectory, '.env'), override: true });

const placeholder = /^(?:change[-_ ]?me|your(?:[-_ ].*)?|placeholder|replace(?:[-_ ].*)?|<.*>|\$\{.*\})$/i;
const useEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim())
  || process.env.VITE_USE_AUTH_EMULATOR === 'true';

if (useEmulator && !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  const emulatorHost = (process.env.VITE_FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099')
    .replace(/^https?:\/\//, '');
  process.env.FIREBASE_AUTH_EMULATOR_HOST = emulatorHost;
}

function readProjectId() {
  const candidate = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (candidate && !placeholder.test(candidate)) return candidate;
  return useEmulator ? 'demo-skillbridge' : '';
}

export const firebaseProjectId = readProjectId();
export const firebaseAuthConfigured = Boolean(firebaseProjectId);

let missingLogged = false;
if (!firebaseAuthConfigured && !missingLogged) {
  console.warn('[server] Firebase ID token verification is disabled until FIREBASE_PROJECT_ID is configured in server/.env.');
  missingLogged = true;
}

const firebaseAdminApp = firebaseAuthConfigured
  ? (getApps().find(item => item.name === '[DEFAULT]') || initializeApp({ projectId: firebaseProjectId }))
  : null;
const firebaseAdminAuth = firebaseAdminApp ? getAuth(firebaseAdminApp) : null;

export async function verifyFirebaseIdToken(token) {
  if (!firebaseAdminAuth) {
    const error = new Error('Firebase authentication is not configured on the server. Set FIREBASE_PROJECT_ID in server/.env.');
    error.status = 503;
    error.code = 'FIREBASE_AUTH_NOT_CONFIGURED';
    throw error;
  }
  const decoded = await firebaseAdminAuth.verifyIdToken(token);
  return {
    uid: decoded.uid,
    id: decoded.uid,
    email: decoded.email || null,
    displayName: decoded.name || '',
    photoURL: decoded.picture || null,
    claims: decoded
  };
}
