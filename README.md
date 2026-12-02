# SkillBridge

SkillBridge is a youth skill-development and internship-finder application. The
frontend is a Vite-served HTML/CSS/JavaScript app with an Express API, Firebase
Authentication for user sign-in, and Supabase Postgres (via Supabase Third-Party
Auth) for catalog and user persistence. Bundled JSON under `data/seed/` remains
the canonical catalog and local fallback.

## Run on Windows

Run commands from the repository root (the folder containing `package.json`):

```powershell
npm install
npm run dev
```

The web app defaults to `http://localhost:3000`; the API defaults to
`http://localhost:3001`. Development ports can be changed with
`SKILLBRIDGE_WEB_PORT`, `SKILLBRIDGE_API_PORT`, and
`SKILLBRIDGE_TEST_WEB_PORT` in the root `.env`.

Create local environment files from the examples (do not overwrite an existing
`.env` that already contains your values):

```powershell
Copy-Item .env.example .env
Copy-Item server\.env.example server\.env
```

The client reads its `VITE_*` values from the root `.env` (`vite.config.js`
uses `envDir: '.'`). `client/.env.example` is a reference copy only. `VITE_*`
values are public browser configuration and are embedded in the client bundle at
build time. Never put the Supabase service-role key, database passwords, or API
secrets in a `VITE_*` variable or browser code.

### Environment variables

| Variable | Location | Public/secret | Purpose |
| --- | --- | --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | root `.env` / Vercel | Public | Firebase web app configuration. Firebase Console -> Project settings -> Your apps. Required for Email/Password and Google sign-in. |
| `VITE_USE_AUTH_EMULATOR` | root `.env` | Public | Set to `true` only when using the local Firebase Auth emulator. |
| `FIREBASE_PROJECT_ID` | `server/.env` | Server config | Firebase project ID used by the Express API (`firebase-admin`) to verify Firebase ID tokens. |
| `VITE_SUPABASE_URL` | root `.env` / Vercel | Public | Supabase project URL. Supabase Dashboard -> Project Settings -> API. Required for catalog/user sync. |
| `VITE_SUPABASE_ANON_KEY` | root `.env` / Vercel | Public (browser-safe) | Supabase publishable/anon key. Supabase Dashboard -> Project Settings -> API. Required for account sync/sign-in. |
| `VITE_API_BASE_URL` | root `.env` / Vercel | Public | Optional API origin for the Express server. Leave empty for the Vite `/api` proxy locally. Do **not** set this to a database connection string. Set only if the Express API is deployed separately. |
| `VITE_USE_SUPABASE_LOCAL` | root `.env` | Public | Set to `true` only for the local Supabase stack over HTTP (`http://localhost`/`127.0.0.1`). |
| `SUPABASE_URL` | `server/.env` | Secret/server config | Supabase project URL used by the API and seeder. |
| `SUPABASE_SERVICE_ROLE_KEY` | `server/.env` | **Secret (server-only)** | Privileged Supabase key for API/seeder/database work. Never expose to the browser. |
| `SUPABASE_LOCAL` | `server/.env` | Server config | Set to `true` only for the local Supabase stack. |
| `PORT` | `server/.env` | Server config | API port; defaults to 3001. |
| `CLIENT_ORIGIN` | `server/.env` | Server config | Comma-separated allowed browser origins for the API. Include production/preview origins when the API is deployed. |
| `DATABASE_URL` | `server/.env` | **Secret (server-only, optional)** | Direct PostgreSQL URL if needed; the current server uses the Supabase API by default. |
| `AI_ENABLED`, `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS` | `server/.env` | **Secret/config (server-only, optional)** | Server-side AI provider settings. Keep keys server-only. |
| `CERT_SIGNING_SECRET` | `server/.env` | **Secret (server-only, optional)** | Random secret (32+ characters) for signing certificates. |

When the public Supabase configuration is absent or invalid, account actions are
disabled with a friendly message and guest browsing remains available. The
client logs missing environment variable names once in the browser console
(names only, never values).

## Vercel deployment

This repository is configured for a static Vite deployment via `vercel.json`
(`npm run build`, output `dist`, SPA rewrite to `/index.html`). The Express
server in `server/` is not deployed as Vercel serverless functions by this
configuration, so API-dependent server features require a separately deployed API
and `VITE_API_BASE_URL` set to that API origin.

### Vercel project settings (recommended)

- **Framework Preset:** Vite (or Other; `vercel.json` defines build/output)
- **Root Directory:** repository root
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** `npm install` (default)
- **Node.js version:** use the project-supported Node LTS version
- **Environment variables (Production and Preview as needed):**
  - `VITE_FIREBASE_API_KEY` (public)
  - `VITE_FIREBASE_AUTH_DOMAIN` (public)
  - `VITE_FIREBASE_PROJECT_ID` (public)
  - `VITE_FIREBASE_STORAGE_BUCKET` (public)
  - `VITE_FIREBASE_MESSAGING_SENDER_ID` (public)
  - `VITE_FIREBASE_APP_ID` (public)
  - `VITE_SUPABASE_URL` (public)
  - `VITE_SUPABASE_ANON_KEY` (public)
  - `VITE_API_BASE_URL` (public, optional; only for a separately deployed API)
  - `VITE_USE_SUPABASE_LOCAL` should be unset or `false` in hosted environments

`VITE_*` values are read at **build time**. After adding or changing Vercel
environment variables, trigger a **Redeploy** so the client bundle is rebuilt
with the new values.

## Firebase auth and Supabase Third-Party Auth setup

User sign-in uses **Firebase Authentication** (Email/Password and Google Sign-In)
paired with **Supabase Third-Party Auth** (passing the Firebase ID token via
Supabase's `accessToken` callback) and server-side ID token verification via
`firebase-admin`:

1. **Firebase Console -> Authentication -> Sign-in method:** enable **Email/Password**
   and **Google** providers.
2. **Firebase Console -> Authentication -> Settings -> Authorized domains:** add
   every origin used for sign-in (such as `localhost`, `127.0.0.1`, and
   `skill-bridge1-tau.vercel.app` — domain names only, without protocol or port).
3. **Supabase Dashboard -> Authentication -> Third-Party Auth:** add a
   **Firebase Auth** integration using your Firebase Project ID (for local CLI
   stacks, `supabase/config.toml` sets `[auth.third_party.firebase]` with
   `FIREBASE_PROJECT_ID`).
4. **Assign `role: 'authenticated'` claim to Firebase users:** Supabase RLS
   policies require the `role: 'authenticated'` claim on Firebase JWTs:
   - Deploy the blocking functions in `firebase/functions/index.js` (requires
     Firebase Auth with Identity Platform), **or**
   - Run `node scripts/set-firebase-supabase-role.mjs` with `FIREBASE_PROJECT_ID`
     and Google Application Default Credentials (`GOOGLE_APPLICATION_CREDENTIALS`)
     for existing users.
5. **Apply migration `20261202000100_firebase_third_party_auth.sql`:** converts
   user ID columns from `uuid references auth.users(id)` to `text` and updates
   RLS policies from `auth.uid()` to `(select auth.jwt()->>'sub')`.

## Database setup

The schema and Row Level Security policies are in
`supabase/migrations/`. Apply all pending migrations, including
`20261201000100_indian_catalog_filters.sql`, to the intended Supabase project
before using the expanded catalog:

- With the Supabase CLI, run `npx supabase link --project-ref <project-ref>`
  and then `npx supabase db push`.
- Or paste the migration SQL into the Supabase Dashboard **SQL Editor** and
  run it once.

For a local Supabase stack, install the Supabase CLI and Docker, then run:

```powershell
npm run supabase:start
```

The local API URL and keys are printed by the CLI. Configure the root `.env`
and `server/.env` with those local values, set `VITE_USE_SUPABASE_LOCAL=true`
and `SUPABASE_LOCAL=true`, then start SkillBridge in another terminal. The test
suites only run authenticated integration/RLS checks when both local flags, a
loopback URL, and the required keys are present. Use local credentials for those
checks; do not point destructive test cases at a hosted project.

Seed from the checked-in JSON source:

```powershell
npm run seed:supabase -- --dry-run
npm run seed:supabase -- --dry-run --prune-archived
npm run seed:supabase -- --prune-archived
```

The seeder requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in
`server/.env`, upserts stable IDs in batches, and reports database counts after
a real seed. `--prune-archived` removes only IDs preserved in
`data/archive/catalog-cleanup-2026-12-01.json` from the active internships and
companies tables; run its dry-run first. A delete blocked by existing
application references fails explicitly rather than cascading. `--collection=internships`
also seeds companies to satisfy the foreign key. Never run the non-dry-run
command against a project before reviewing the target and data.

Non-Indian and legacy fictional records removed from the active seed are
preserved with per-record reasons in `data/archive/`; the original source files
are also retained in `data/archive/snapshots/`.

## Features and data

- Internship and company directories, search, filters, saved items, and
  applications.
- Internship filters combine academic eligibility, multi-select engineering
  branches and aliases, year, program type, company sector/ownership, location,
  mode, stipend, duration, verification, and deadline; selections are reflected
  in the URL.
- Course and video catalogs, user-driven watch progress, learning paths, and
  quizzes.
- Account profile, email/password registration and sign-in, Google redirect,
  password recovery, logout, and guest mode.
- Server API for AI guidance and resume analysis, learning-path progress,
  quizzes, certificates, and administrator operations.
- Certificate records are server-issued and signed. They are SkillBridge
  completion records, not an accredited qualification.

`data/seed/` is the canonical source for catalog records. Unknown facts should
remain unknown; verify details at an official source before acting on them.
`npm run validate:data` reports verified program coverage by engineering branch
and MBA specialization; the reported counts are not padded with unverified rows.
Demo records must remain labeled as demo and must not be presented as verified.
When the Supabase catalog is empty or unavailable, the UI retains the bundled
catalog and exposes a retry state.

Guest bookmarks, applications, profile, skills, completed courses, and watched
videos are stored locally. On account sign-in, the client migrates guest data to
the account without duplicating existing entries. Guests are not authenticated
Supabase users.

## Validation

```powershell
npm install
npm run validate:data
npm run test:search
npm run test:videos
npm run test:ai
npm run test:certificates
node --test tests/video-utils.test.mjs
npm run test:e2e
npm run test:rls
npm run build
npm run preview
```

`npm run test:rls` is explicitly gated to a local Supabase stack. Without local
credentials it reports the integration case as skipped; that is not evidence
that hosted Row Level Security has been verified. Playwright's local Supabase
auth tests are gated the same way. The regular browser suite still checks
client-side auth validation and error messages.

## Legacy Firebase archive

Firebase-specific source, configuration, emulator, seed, and test artifacts
were moved to `_to_delete/firebase/`. They are not imported or used by the
active application. The active auth, database, storage, and server verification
paths use Supabase. Do not copy legacy Firebase scripts into active code.
