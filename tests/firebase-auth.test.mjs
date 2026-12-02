import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { getFirebaseAvailability, getMissingFirebaseConfig } from '../client/src/lib/firebase.js';
import { verifyFirebaseIdToken } from '../server/firebase-auth.js';

function signRs256Jwt(payload, privateKey, kid = 'test-kid') {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signingInput = `${encode({ alg: 'RS256', typ: 'JWT', kid })}.${encode(payload)}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  return `${signingInput}.${signer.sign(privateKey).toString('base64url')}`;
}

test('Firebase client reports missing configuration cleanly when env vars are absent', () => {
  const missing = getMissingFirebaseConfig();
  const availability = getFirebaseAvailability();
  assert.equal(Array.isArray(missing), true);
  assert.equal(availability.configured, missing.length === 0);
});

test('Server token verification fails with structured 503 when projectId is unset', async () => {
  await assert.rejects(
    () => verifyFirebaseIdToken('invalid.jwt.token', { projectId: '' }),
    error => error.status === 503 && error.code === 'FIREBASE_AUTH_NOT_CONFIGURED'
  );
});

test('Server verifies valid RS256 Firebase ID tokens and rejects invalid ones', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const projectId = 'skillbridge-test';
  const certs = { 'test-kid': publicPem };

  const validToken = signRs256Jwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'firebase-user-123',
    email: 'student@example.test',
    name: 'Test Student',
    iat: nowSeconds - 10,
    auth_time: nowSeconds - 10,
    exp: nowSeconds + 3600
  }, privateKey);

  const user = await verifyFirebaseIdToken(validToken, { projectId, certs });
  assert.equal(user.uid, 'firebase-user-123');
  assert.equal(user.email, 'student@example.test');
  assert.equal(user.displayName, 'Test Student');

  const expiredToken = signRs256Jwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'firebase-user-123',
    iat: nowSeconds - 7200,
    exp: nowSeconds - 60
  }, privateKey);
  await assert.rejects(() => verifyFirebaseIdToken(expiredToken, { projectId, certs }), /expired/i);

  const wrongAudToken = signRs256Jwt({
    aud: 'other-project',
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'firebase-user-123',
    iat: nowSeconds - 10,
    exp: nowSeconds + 3600
  }, privateKey);
  await assert.rejects(() => verifyFirebaseIdToken(wrongAudToken, { projectId, certs }), /audience/i);
});
