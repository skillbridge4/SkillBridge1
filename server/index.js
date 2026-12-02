import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { getDevConfig, loadDevEnvironment, parsePort } from '../scripts/dev-config.mjs';
import { createSupabaseApiRouter } from './supabase-api.js';
import { createAiRouter } from './ai/routes.js';
import { firebaseAuthConfigured, verifyFirebaseIdToken } from './firebase-auth.js';
import { getSupabaseServerClient, supabaseServerConfigured } from './supabase.js';

const serverDirectory = dirname(fileURLToPath(import.meta.url));
loadDevEnvironment();
dotenv.config({ path: resolve(serverDirectory, '.env') });

const devConfig = getDevConfig();
const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
const port = parsePort(process.env.PORT, 'PORT', devConfig.apiPort);
const paths = JSON.parse(readFileSync(resolve(serverDirectory, '..', 'data', 'seed', 'paths.json'), 'utf8'));
const videos = JSON.parse(readFileSync(resolve(serverDirectory, '..', 'data', 'seed', 'videos.json'), 'utf8'));
const courses = JSON.parse(readFileSync(resolve(serverDirectory, '..', 'data', 'seed', 'courses.json'), 'utf8'));
const certificateSecret = process.env.CERT_SIGNING_SECRET || process.env.CERTIFICATE_HMAC_SECRET || '';
const rateLimitBuckets = new Map();
const app = express();

app.disable('x-powered-by');
if (process.env.K_SERVICE) app.set('trust proxy', 1);
app.use('/api/ai/resume', express.json({ limit: '100kb' }));
app.use(express.json({ limit: '24kb' }));
app.use((request, response, next) => {
  const defaultOrigins = isProduction ? [] : [
    ...devConfig.webOrigins,
    `http://localhost:${devConfig.testWebPort}`,
    `http://127.0.0.1:${devConfig.testWebPort}`
  ];
  const vercelOrigins = [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
  ].filter(Boolean).map(host => (host.startsWith('http') ? host : `https://${host}`));
  const configuredOrigins = [...new Set([
    ...defaultOrigins,
    ...(isProduction ? ['https://skill-bridge1-tau.vercel.app'] : []),
    ...vercelOrigins,
    ...(process.env.CLIENT_ORIGIN || '').split(',').map(value => value.trim()).filter(Boolean)
  ])];
  const origin = request.get('origin');
  if (origin && configuredOrigins.includes(origin)) {
    response.set('Access-Control-Allow-Origin', origin);
    response.set('Vary', 'Origin');
    response.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  } else if (origin && configuredOrigins.length) {
    response.status(403).json({ error: 'Origin is not allowed.' });
    return;
  }
  if (request.method === 'OPTIONS') {
    response.status(204).end();
    return;
  }
  next();
});

const apiDependencies = {
  authenticate,
  optionalAuthenticate,
  rateLimit,
  requireSupabase,
  supabaseConfigured: supabaseServerConfigured,
  firebaseAuthConfigured,
  paths,
  videos,
  courses,
  certificateSecret
};

app.use('/api/ai', createAiRouter(express, {
  optionalAuthenticate,
  rateLimit
}));
app.use('/api', createSupabaseApiRouter(express, apiDependencies));

app.use((error, _request, response, _next) => {
  if (response.headersSent) return;
  const status = Number.isInteger(error.status) ? error.status : 500;
  const code = typeof error.code === 'string'
    ? error.code
    : status === 503 ? 'SUPABASE_SERVER_NOT_CONFIGURED' : undefined;
  if (status >= 500) console.error('[API] Request failed.', error);
  response.status(status).json({
    ...(code ? { code } : {}),
    error: status >= 500 && status !== 503 ? 'The request could not be completed.' : error.message
  });
});

export { app };
export default app;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(port, () => {
    console.log(`[server] Listening on http://localhost:${port}`);
  });
}

function optionalAuthenticate(request, response, next) {
  if (!request.get('authorization')) {
    next();
    return;
  }
  authenticate(request, response, next);
}

function authenticate(request, _response, next) {
  const token = request.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    next(httpError(401, 'Sign in is required.'));
    return;
  }

  verifyFirebaseIdToken(token).then(user => {
    request.user = user;
    next();
  }).catch(error => {
    if (error?.status === 503) {
      next(error);
      return;
    }
    next(httpError(401, 'The sign-in token is invalid or expired.'));
  });
}

function requireSupabase() {
  try {
    return getSupabaseServerClient();
  } catch (error) {
    error.status = 503;
    error.code = 'SUPABASE_SERVER_NOT_CONFIGURED';
    throw error;
  }
}

function rateLimit(bucket, limit, windowMs) {
  return (request, _response, next) => {
    const key = `${bucket}:${request.ip || request.socket.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const timestamps = (rateLimitBuckets.get(key) || []).filter(timestamp => timestamp > now - windowMs);
    if (timestamps.length >= limit) {
      next(httpError(429, 'Too many requests. Please wait before trying again.'));
      return;
    }
    timestamps.push(now);
    rateLimitBuckets.set(key, timestamps);
    if (rateLimitBuckets.size > 5000) {
      for (const [bucketKey, entries] of rateLimitBuckets) {
        if (!entries.some(timestamp => timestamp > now - windowMs)) rateLimitBuckets.delete(bucketKey);
      }
    }
    next();
  };
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
