# SkillBridge

SkillBridge is a youth skill-development and internship-finder application. The
frontend is a Vite-served HTML/CSS/JavaScript app, with an Express API and
Supabase Auth/Postgres for accounts and persistence. Bundled JSON under
`data/seed/` remains the canonical catalog and local fallback.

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

Create local environment files from the examples:

```powershell
Copy-Item .env.example .env
Copy-Item server\.env.example server\.env
```

The client reads its `VITE_*` values from the root `.env` (not
`client\.env.example`). Find the project URL and publishable/anon key in
Supabase Dashboard → **Project Settings → API**. These values are public client
configuration; never put the service-role key in the root `.env`, a `VITE_*`
variable, or browser code.

| Variable | Location | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | root `.env` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | root `.env` | Public publishable/anon key |
| `VITE_API_BASE_URL` | root `.env` | Optional API origin; leave empty for the Vite `/api` proxy |
| `VITE_USE_SUPABASE_LOCAL` | root `.env` | Must be `true` to permit local HTTP Supabase URLs |
| `SUPABASE_URL` | `server/.env` | Supabase project URL used by the API and seeder |
| `SUPABASE_SERVICE_ROLE_KEY` | `server/.env` | Server-only key for privileged database work |
| `SUPABASE_LOCAL` | `server/.env` | Must be `true` for the local stack |
| `PORT` | `server/.env` | API port; defaults to 3001 |
| `CLIENT_ORIGIN` | `server/.env` | Comma-separated allowed browser origins |
| `CERT_SIGNING_SECRET` | `server/.env` | Optional certificate signing secret (32+ characters) |
| `AI_ENABLED`, `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS` | `server/.env` | Optional server-side AI provider settings |
| `DATABASE_URL` | `server/.env` | Optional direct database URL; current server uses the Supabase API |

When the public Supabase configuration is absent, account actions are disabled
with a user-friendly message; catalog browsing and guest activity remain
available. The client logs the missing variable names once. Keep secrets out of
logs and source control.

## Database setup

The schema and Row Level Security policies are in
`supabase/migrations/20260702000100_initial_schema.sql`. Apply this migration
to the intended Supabase project before using account persistence:

- With the Supabase CLI, run `npx supabase link --project-ref <project-ref>`
  and then `npx supabase db push`.
- Or paste the migration SQL into the Supabase Dashboard **SQL Editor** and
  run it once.

For a local Supabase stack, install the Supabase CLI and Docker, then run:

```powershell
npm run supabase:start
```

The local API URL and keys are printed by the CLI. Configure the root `.env`
and `server/.env` with those local values, set
`VITE_USE_SUPABASE_LOCAL=true` and `SUPABASE_LOCAL=true`, then start SkillBridge
in another terminal. The test suites only run authenticated integration/RLS
checks when both local flags, a loopback URL, and the required keys are present.
Use local credentials for those checks; do not point destructive test cases at
a hosted project.

Seed from the checked-in JSON source:

```powershell
npm run seed:supabase -- --dry-run
npm run seed:supabase
```

The seeder requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in
`server/.env`, upserts stable IDs in batches, and reports database counts after
a real seed. `--collection=internships` also seeds companies to satisfy the
foreign key. Never run the non-dry-run command against a project before
reviewing the target and data.

## Google sign-in setup

In Supabase Dashboard:

1. Open **Authentication → Providers → Google** and enable Google.
2. Add the Google OAuth Client ID and Client Secret from Google Cloud Console.
3. In Google Cloud Console, add the Supabase callback URL shown on the Google
   provider settings page (typically
   `https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized
   redirect URI.
4. In **Authentication → URL Configuration**, set the Site URL to the deployed
   app origin. Add every development/preview/deployed app origin used for
   sign-in to Redirect URLs, including `http://localhost:3000/` and
   `http://127.0.0.1:3000/` when needed.

The client uses a PKCE redirect flow and returns to `/`. Hosted Google login
cannot be confirmed until provider credentials and allowed redirect URLs are
configured in the dashboard.

## Features and data

- Internship and company directories, search, filters, saved items, and
  applications.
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
Demo records must remain labeled as demo and must not be presented as verified.
When the Supabase catalog is empty or unavailable, the UI retains the bundled
catalog and exposes a retry state.

Guest bookmarks, applications, profile, skills, completed courses, and watched
videos are stored locally. On account sign-in, the client migrates guest data to
the account without duplicating existing entries. Guests are not authenticated
Supabase users.

## Validation

```powershell
npm run validate:data
npm run test:search
npm run test:videos
npm run test:ai
npm run test:certificates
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

## Legacy Firebase files

Some Firebase files and dependencies remain as migration-era artifacts. They
are not the active auth/database path; the active services use Supabase. They
are intentionally retained until the Supabase replacement is applied and
verified, rather than being moved or deleted prematurely. Do not use legacy
Firebase scripts to seed or configure the active application.
