import assert from 'node:assert/strict';
import test from 'node:test';
import { getFirebaseAvailability, getMissingFirebaseConfig } from '../client/src/lib/firebase.js';
import { verifyFirebaseIdToken } from '../server/firebase-auth.js';

test('Firebase client reports missing configuration cleanly when env vars are absent', () => {
  const missing = getMissingFirebaseConfig();
  const availability = getFirebaseAvailability();
  assert.equal(Array.isArray(missing), true);
  assert.equal(availability.configured, missing.length === 0);
});

test('Server token verification fails with structured 503 when FIREBASE_PROJECT_ID is unset', async () => {
  if (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID) {
    return;
  }
  await assert.rejects(
    () => verifyFirebaseIdToken('invalid.jwt.token'),
    error => error.status === 503 && error.code === 'FIREBASE_AUTH_NOT_CONFIGURED'
  );
});
