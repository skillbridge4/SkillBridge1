import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: resolve(root, '.env') });
dotenv.config({ path: resolve(root, 'server/.env'), override: true });

const projectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
if (!projectId) {
  throw new Error('Set FIREBASE_PROJECT_ID (or VITE_FIREBASE_PROJECT_ID) before running this script.');
}

const app = getApps().find(item => item.name === '[DEFAULT]') || initializeApp({ projectId });
const auth = getAuth(app);

let nextPageToken;
let updated = 0;

do {
  const result = await auth.listUsers(1000, nextPageToken);
  nextPageToken = result.pageToken;
  await Promise.all(result.users.map(async userRecord => {
    const existingClaims = userRecord.customClaims || {};
    if (existingClaims.role === 'authenticated') return;
    await auth.setCustomUserClaims(userRecord.uid, {
      ...existingClaims,
      role: 'authenticated'
    });
    updated += 1;
  }));
} while (nextPageToken);

console.log(`Assigned role='authenticated' custom claim to ${updated} Firebase user(s) in project ${projectId}.`);
