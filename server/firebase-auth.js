import { createVerify } from 'node:crypto';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(serverDirectory, '..');
dotenv.config({ path: resolve(projectRoot, '.env') });
dotenv.config({ path: resolve(serverDirectory, '.env'), override: true });

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const CLOCK_SKEW_SECONDS = 300;
const placeholder = /^(?:change[-_ ]?me|your(?:[-_ ].*)?|placeholder|replace(?:[-_ ].*)?|<.*>|\$\{.*\})$/i;
const useEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim())
  || process.env.VITE_USE_AUTH_EMULATOR === 'true';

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

let certCache = { certs: null, expiresAt: 0, fetchedAt: 0 };

function decodeBase64UrlJson(segment) {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

function parseMaxAgeSeconds(cacheControl) {
  const match = String(cacheControl || '').match(/max-age=(\d+)/i);
  return match ? Number(match[1]) : 3600;
}

async function getGooglePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && certCache.certs && now < certCache.expiresAt) {
    return certCache.certs;
  }
  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${response.status}).`);
  }
  const certs = await response.json();
  const maxAgeMs = Math.max(60, parseMaxAgeSeconds(response.headers.get('cache-control'))) * 1000;
  certCache = { certs, expiresAt: now + maxAgeMs, fetchedAt: now };
  return certs;
}

export async function verifyFirebaseIdToken(token, options = {}) {
  const projectId = 'projectId' in options ? options.projectId : firebaseProjectId;
  if (!projectId) {
    const error = new Error('Firebase authentication is not configured on the server. Set FIREBASE_PROJECT_ID in server/.env.');
    error.status = 503;
    error.code = 'FIREBASE_AUTH_NOT_CONFIGURED';
    throw error;
  }
  if (typeof token !== 'string') {
    throw new Error('Firebase ID token must be a string.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Firebase ID token format.');
  }
  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const header = decodeBase64UrlJson(headerSegment);
  const payload = decodeBase64UrlJson(payloadSegment);

  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
    throw new Error('Firebase ID token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new Error('Firebase ID token issued-at time is invalid.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new Error('Firebase ID token auth_time is invalid.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Firebase ID token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase ID token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
    throw new Error('Firebase ID token subject is missing.');
  }

  if (useEmulator && header.alg === 'none') {
    return toAuthenticatedUser(payload);
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported Firebase ID token algorithm or key ID.');
  }

  let certs = options.certs;
  if (!certs) {
    certs = await getGooglePublicCerts(false);
    if (!certs[header.kid] && Date.now() - certCache.fetchedAt > 60_000) {
      certs = await getGooglePublicCerts(true);
    }
  }
  const certificate = certs?.[header.kid];
  if (!certificate) {
    throw new Error('No matching Firebase public key found.');
  }

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${headerSegment}.${payloadSegment}`);
  verifier.end();
  const signatureBuffer = Buffer.from(
    signatureSegment.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  );
  if (!verifier.verify(certificate, signatureBuffer)) {
    throw new Error('Firebase ID token signature verification failed.');
  }

  return toAuthenticatedUser(payload);
}

function toAuthenticatedUser(payload) {
  return {
    uid: payload.sub,
    id: payload.sub,
    email: payload.email || null,
    displayName: payload.name || '',
    photoURL: payload.picture || null,
    claims: payload
  };
}
