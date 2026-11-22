# SkillBridge project status

## Executive summary

SkillBridge is a Vite-served vanilla JavaScript frontend and an Express API.
The active client and API service code has been migrated to Supabase Auth and
Postgres APIs. A Supabase schema/RLS migration and source-data seeder have been
added, but neither has been applied to a database. The API health check reports
`supabaseConfigured: false`; Supabase Auth, Google OAuth, database counts,
seeding, and RLS therefore remain unverified. Firebase rules, service files,
seed scripts, and dependencies have been retained as migration-era artifacts
because the replacement has not yet been verified.

The application still displays bundled catalog data when Supabase is absent.
The observed UI showed 20 non-demo internship programs and 128 of 148
organizations. A fresh guest's 0 of 8 watched videos is expected. No current
browser console errors or failed network requests were observed in the manual
smoke check.

## 1. Stack, providers, and configuration

- **Frontend:** Vite 6, vanilla HTML/CSS/JavaScript. `index.html` is the entry
  document; `js/app.js` contains most application UI and state behavior.
- **API:** Node.js and Express 5 in `server/index.js`; default API port is
  **3001**.
- **Auth and database in active code:** Supabase Auth and Postgres. Shared
  browser configuration is in `client/src/lib/supabase.js`; the server-side
  service-role client is in `server/supabase.js`.
- **Supabase storage:** No Supabase Storage bucket or upload service is
  configured. The app persists local guest activity in browser storage and
  uses Postgres tables for signed-in data.
- **Catalog source/fallback:** `data/seed/*.json` remains the canonical bundled
  catalog. The UI attempts Supabase catalog reads when configured; it retains
  bundled records on empty/error results and exposes a retry state on read
  errors.
- **Manifests:** One root `package.json`; there are no separate client or server
  package manifests. `npm ls --depth=0` succeeded. There is no lint script.
- **Development ports:** Web app **3000**, API **3001**, Playwright web server
  **4173**. The optional local Supabase config defines API **54321**, database
  **54322**, and Studio **54323**.
- **Environment loading:** Vite reads public `VITE_*` settings from root
  `.env` (`vite.config.js` sets `envDir: '.'`). The API and seeder read
  `server/.env`. Examples use empty values for keys/secrets. Root and server
  environment files are ignored by Git and were not tracked. Values were not
  printed.

### Active Supabase files

- Client: `client/src/lib/supabase.js`, `client/src/services/auth.js`,
  `catalog.js`, `users.js`, `admin.js`, `ai.js`, and `certificates.js`.
- Server: `server/supabase.js`, `server/index.js`,
  `server/supabase-api.js`, and `server/ai/routes.js`.
- Schema/data: `supabase/migrations/20260702000100_initial_schema.sql`,
  `supabase/config.toml`, and `scripts/seed-supabase.mjs`.

### Firebase and duplicate-copy inventory

Firebase is **not the active auth/database path** in the rewritten client and
server. It remains in the repository in these legacy areas:

- `client/src/services/firebase.js` (the only Firebase service module still
  under the active client directory; current service modules no longer import
  it).
- `data/client/src/services/` (a duplicate older Firebase service tree).
- `scripts/seed.mjs`, `scripts/run-emulator-command.mjs`,
  `tests/firestore-rules.test.mjs`, and Firebase config/rules/index files:
  `firebase.json`, `.firebaserc`, `firestore.rules`, and
  `firestore.indexes.json`.
- Firebase dependencies remain in `package.json`/`package-lock.json` because
  those retained files still import them. Firebase-specific package scripts
  were removed from the active command list.

No Firebase files have been moved to `_to_delete/firebase`; moving them before
the replacement is database-tested would be premature. The old duplicate tree
is present but not imported by the active app.

## 2. Change history and current implementation

`git log` showed `a00592a` (`docs: record Supabase migration audit`) as the
Phase A audit commit, following `b1e188d` and `45b0446`. The current migration
phase changes are grouped as follows:

- **UI:** `index.html` replaces static initial progress values with loading
  placeholders. `js/app.js` initializes Supabase auth state, provides auth
  recovery UI, keeps local catalog fallback/retry behavior, and removes stale
  Firebase-facing profile error text and developer-facing video empty-state
  copy.
- **Auth and user data:** the client auth service implements Supabase
  email/password registration and sign-in, Google redirect, reset/update
  password, logout, auth-state subscription, friendly error mapping, and
  guest-to-account migration. User profiles, bookmarks, applications, and
  watched videos use Supabase tables.
- **Catalog/admin/AI/certificates:** existing service exports were adapted to
  Supabase so current UI call sites remain in place. Catalog reads are cached;
  app-level code keeps bundled data and shows a retry banner after read errors.
- **API:** the Express API verifies Bearer access tokens through Supabase Auth,
  exposes `/api/health`, applies configured CORS origins, and provides
  server-side path, quiz, certificate, and admin routes.
- **Schema/data:** the migration defines catalog, profile, bookmark,
  application, watch-progress, path/quiz, certificate, admin, rate-limit, and
  AI tables. It enables RLS, adds owner/admin policies, profile creation on
  sign-up, a safe certificate verification function, and server-only RPCs.
  The seeder upserts stable IDs in batches and verifies counts after a real
  seed.
- **Config/docs:** root/client/server env examples, Vite env directory,
  Supabase CLI config/scripts, and `README.md` were updated. The README's old
  merge-conflict markers and Firebase setup instructions were removed.
- **Tests:** `tests/e2e/auth.spec.js` now checks client validation/error mapping
  and contains local-Supabase-gated auth/OAuth tests;
  `tests/supabase-rls.test.mjs` contains local-only RLS checks.
  `tests/e2e/app.spec.js` was aligned with the updated friendly video empty
  state.

## 3. Root-cause report and observed behavior

| Report | Finding |
| --- | --- |
| Google login failing | Supabase OAuth code now calls the Google provider redirect endpoint, but no real provider credentials, dashboard callback setup, or session return was tested. The browser test is skipped unless the local Supabase setup is explicitly enabled. Hosted Google login is not claimed to work. |
| “0 of 0 internships/organizations” | Not reproduced. The browser displayed 20 internship programs; the catalog source contains 60 listings. Companies displayed from the bundled catalog (128 non-demo of 148 total). Those are local seed results, not live database counts. |
| “0 of 8 watched” | Expected for a new guest with no locally recorded progress. Existing Playwright coverage confirms guest watch state persists after reload; the displayed count is user-driven. |
| Filters/reset broken | Not reproduced for tested cases. Search/filter unit coverage passed 1,084/1,084, and browser tests cover company filters, video filters, and responsive directory rendering. This does not prove every filter against a live Supabase catalog. |
| API/CORS/ports | `GET http://localhost:3001/api/health` returned HTTP 200 with `{"status":"ok","supabaseConfigured":false}`. A request with origin `http://localhost:3000` received the matching `Access-Control-Allow-Origin` header. The app loaded from port 3000. Existing listeners were already present; they were not stopped or replaced. |
| Browser console/network | A reload of the open app produced 0 captured console errors, 0 uncaught page errors, and 0 failed requests. Playwright browser tests also completed with no final failures. |
| Empty/developer copy | The former video empty-state text referred to a static edition. It was replaced with a user-facing empty state, and the corresponding browser assertion was updated. |
| Duplicates/half-finished work | The older Firebase tree under `data/client/src/services/` remains alongside the active `client/src/services/` tree. It is not imported by the current app. Firebase seed/rules/emulator files are also retained pending migration verification. |

## 4. Features and verification status

| Feature | Evidence/status |
| --- | --- |
| Home, internship directory, company directory, bundled catalog | Run-verified through Playwright and the open browser. The browser showed 20 default internship programs. Company count 128/148 was verified from the earlier audit and current E2E catalog checks; current Supabase counts are not verified. |
| Search, internship/company filters, demo visibility, URL state | Search test passed 1,084/1,084; browser scenarios passed. Live Supabase filtering is not verified. |
| Course catalog, skills matcher, video catalog and guest watch tracking | Browser/unit tests passed, including video filters and watched-state reload persistence. |
| Learning paths and guest quiz UI | Browser tests passed using the existing app test flows. The Supabase-backed path API and persisted quiz ledger have not been tested against a database. |
| Certificate UI/download/public verification states | Existing browser and certificate unit tests passed. Supabase issuance, signing-secret configuration, and live RLS are not verified. |
| Guest profile/tracker/bookmarks | Local guest flows are exercised by browser tests. Guest-to-Supabase migration has not been exercised against a real/local database. |
| Supabase email registration/login/reset/logout | Validation and friendly error mapping are browser-tested. Actual account operations are skipped because local Supabase test prerequisites were not available. |
| Google OAuth | Redirect initiation test exists but is skipped without explicitly enabled local Supabase credentials. Hosted Google provider setup and returned session are not verified. |
| Admin/catalog writes | Service code and API routes exist; no authenticated admin operation was run against Supabase. |
| AI guidance/resume analysis | Unit and mocked-browser tests passed. Live AI provider calls are not verified. |
| PWA/theme/responsive layout | Existing browser tests passed at 360, 768, and 1280 px for covered pages; the app's theme controls remain. Full install/offline behavior was not retested here. |

## 5. Data inventory

The following are source-file counts, not database row counts. The Supabase
seeder's dry run reported the same counts, including path child records.

| Source | Count | Notes |
| --- | ---: | --- |
| `data/seed/companies.json` | 148 | 20 marked demo; 14 retain an existing `verified: true` flag. Those flags were not independently rechecked against official sites in this migration phase. |
| `data/seed/internships.json` | 60 | 40 marked demo; 17 retain an existing `verified: true` flag. Those flags were not independently rechecked against official sites in this migration phase. |
| `data/seed/courses.json` | 26 | Source count validated; external availability not rechecked. |
| `data/seed/videos.json` | 128 | Source count validated; external availability not rechecked in this phase. |
| `data/seed/paths.json` | 7 paths | 22 path items and 7 quizzes, confirmed by the seeder dry run. |

These are source records, not independently verified facts. No live Supabase
table counts are available. The catalog retains known gaps/unknown fields; the
UI's “Check official site” copy and demo labeling remain relevant. Existing
`verified: true` metadata should be rechecked at official sources before being
treated as current.

## 6. Database and RLS state

The SQL file defines:

- Public-readable catalog tables (`companies`, `internships`, `courses`,
  `videos`, `learning_paths`, and `path_items`), with writes restricted by an
  admin check.
- Owner-scoped profiles, bookmarks, applications, watched videos, course
  declarations, quiz-result reads, certificate settings, and AI guidance.
- Server-managed quiz attempts/ledgers/results, guest progress, certificates,
  rate-limit/AI usage tables, and admin records.
- RLS enabled on every table defined by the migration; catalog/admin and
  owner-specific policies; no client policy that allows self-promotion to
  admin; and a trigger that creates a profile after Supabase Auth sign-up.
- Service-role-only RPCs for quiz attempt recording/completion, guest quiz
  result claiming, and certificate-name settings. Certificate records are
  server-written; owners can read their own rows. A restricted public
  verification function returns only consented public fields.

**Not verified:** the migration has not been applied or parsed by a PostgreSQL
server; no RLS query has run against local or hosted Supabase; no seed has been
written; and no table counts have been queried. The RLS test reported skipped,
not passed. Docker and the Supabase CLI were not found on PATH during this
check.

## 7. Validation results

- `npm run build`: **passed**; Vite transformed 300 modules.
- `npm run validate:data`: **passed**; 148 companies, 60 internships, 26
  courses, 128 videos.
- `npm run test:search`: **1,084 passed, 0 failed**.
- `npm run test:videos`: **5 passed, 0 failed**.
- `npm run test:ai`: **10 passed, 0 failed**.
- `npm run test:certificates`: **6 passed, 0 failed**.
- `npm run test:e2e`: **37 passed, 2 skipped, 0 failed**. The skipped tests
  are local-Supabase authentication and Google redirect cases.
- `npm run test:rls`: **0 passed, 1 skipped, 0 failed**; local Supabase
  prerequisites were not satisfied.
- `npm run seed:supabase -- --dry-run`: **passed**, reporting 148 companies,
  60 internships, 26 courses, 128 videos, 7 paths, 22 path items, and 7
  quizzes.
- `node --check` passed for the new auth/RLS test and Supabase server/seeder
  files; `npm ls --depth=0` completed successfully.
- Manual browser reload: **0 console errors, 0 uncaught page errors, 0 failed
  requests**. API health/CORS smoke check: **HTTP 200**, expected origin
  allowed, Supabase not configured.
- The production preview started on an unused verification port and returned
  HTTP 200. Ports 3000/3001 were already occupied by the running app/API, so
  those processes were verified rather than restarted or stopped.
- `npm run check`: **passed**. Its final RLS step skipped because no explicit
  local Supabase test configuration was available. The project has no lint
  script.

## 8. Open problems and prioritized next steps

1. **Apply and validate the migration:** install/use Supabase CLI with Docker
   for a local stack, or apply the SQL in the intended Supabase SQL Editor.
   Then inspect policy/function creation and run the gated RLS tests.
2. **Configure safe local credentials:** set public URL/anon key in root
   `.env`; keep the service-role key only in `server/.env`. Use the explicit
   local flags before running destructive auth/seed tests.
3. **Run auth integration tests:** verify sign-up/profile trigger, wrong
   password, duplicate email, reset/update, login, logout, guest migration,
   and user isolation against local Supabase. The Google test only reaches the
   local authorize endpoint; a real provider round trip needs dashboard
   credentials and redirect settings.
4. **Seed and compare live counts:** run the non-dry-run seeder only against a
   confirmed target; query table counts and compare with source counts.
5. **Recheck existing verified records:** confirm their factual fields and
   application/source links on official sites before relying on current
   `verified: true` flags.
6. **Retire legacy Firebase artifacts only after verification:** confirm no
   active references, then move the Firebase config/rules/service/seed/test
   files to `_to_delete/firebase` and remove Firebase dependencies.
7. **Consider additional lint/type tooling only if desired:** there is
   currently no lint script; no lint result is claimed.

### Dashboard steps still required for Google

In Supabase Authentication settings, enable the Google provider and supply its
Google Cloud Client ID/Secret. In Google Cloud, add the Supabase callback URL
shown by Supabase (normally
`https://<project-ref>.supabase.co/auth/v1/callback`). In Supabase URL
Configuration, set the deployed app Site URL and allow the local/preview/
deployed app Redirect URLs. Then test the full redirect and session return with
a real Google account.
