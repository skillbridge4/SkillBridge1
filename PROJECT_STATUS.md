# SkillBridge: Phase A audit and root-cause report

**Scope:** Read-only application audit and baseline validation before the Supabase migration. No application source code has been changed for the migration. The `AI_API_KEY` assignment in `server/.env.example` was blanked as a safety cleanup; no secret value is included here.

## Executive summary

This repository is a Vite-served vanilla JavaScript frontend and an Express API. The active authentication, database, seed, and server authorization code still uses Firebase Authentication and Cloud Firestore. Supabase is not an active backend: it is only a dependency, local environment-variable names, and an unused CommonJS module.

The reported zero-count states were **not reproduced** in this checkout. The seeded catalog displays 20 of 60 internships and 128 of 148 companies; demo records are excluded by default. A fresh guest correctly begins at 0 of 8 watched videos, and marking one watched changes progress to 1 of 8. The Firebase-based Google sign-in button is disabled because Firebase client configuration is absent; the Supabase values in the local root `.env` do not configure the Firebase client.

## 1. Stack, active services, and configuration

- **Frontend:** Vanilla HTML/CSS/JavaScript served and bundled by Vite 6.4.6; there is no React/Vue frontend. Entry page is `index.html`; application behavior is primarily in `js/app.js`.
- **API:** Node.js + Express 5.1.0 in `server/index.js`, default port **3001**. The API verifies Firebase ID tokens with Firebase Admin and uses Firestore for server-owned paths, quiz, certificate, and related operations.
- **Auth/database today:** Firebase Authentication (email/password and Google) and Cloud Firestore. The client initializes Firebase in `client/src/services/firebase.js`; Firebase-backed services include auth, catalog, user data, admin, AI, and certificate operations.
- **Supabase today:** Not active. `@supabase/supabase-js` is installed and `server/supabase.js` exists, but no production source imports it. That file uses `require`/`module.exports` although the root package is ESM (`"type": "module"`), and uses a publishable key rather than a server service-role key.
- **Data fallback:** `js/app.js` loads bundled records from `data/seed/*.json`; when Firebase is not configured, remote Firebase catalog loading is skipped and the bundled seed data remains available.
- **Manifests:** Only root `package.json` exists; there are no separate `client/package.json` or `server/package.json` files. There is no lint script.
- **Ports observed/configured:** Vite **3000**, Express API **3001**, Playwright Vite server **4173**, Firebase Auth Emulator **9099**, Firestore Emulator **8080**, Emulator UI **4000**. Development port overrides are handled in `scripts/dev-config.mjs`.
- **Environment:** Root `.env` variable names were checked without printing values: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. `server/.env` is absent. The required client `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`, and server `SUPABASE_SERVICE_ROLE_KEY` were not available. No Supabase CLI or Java executable was found on PATH. The Vite config uses `client` as its env directory; server configuration is loaded by the Node development setup.

### Provider-reference inventory

**Firebase references (active paths and configuration):**

- `client/src/services/firebase.js`, `auth.js`, `catalog.js`, `users.js`, `admin.js`, `ai.js`, and `certificates.js`
- `js/app.js`, `server/index.js`, and `scripts/seed.mjs`
- `firebase.json`, `.firebaserc`, `firestore.rules`, and `firestore.indexes.json`
- `package.json`, `package-lock.json`, `.env.example`, `client/.env.example`, `README.md`, `tests/firestore-rules.test.mjs`, and `tests/e2e/auth.spec.js`
- A duplicate Firebase service tree is also present under `data/client/src/services/` (auth, Firebase initialization, catalog, users, admin, AI, and certificates); it is not the active application source tree.

**Supabase references:**

- `package.json` / `package-lock.json`, `server/supabase.js`, and local `.env` variable names.
- No active application import/call site exists for `server/supabase.js`.

## 2. Reproduced bug report

| Reported symptom | Evidence and root-cause conclusion |
|---|---|
| Google login fails | Reproduced as **unavailable/disabled**, not as a failed provider redirect. `client/src/services/auth.js` calls Firebase popup/redirect APIs and checks Firebase configuration. The Firebase client config is missing, while the local Supabase variables are not consumed by that code. Root cause in this checkout: the app still uses Firebase Auth and has no Firebase client config; Supabase is not wired in. A real Google-provider redirect/session was not testable. |
| “0 of 0 internships/organizations” | **Not reproduced.** The app showed **20 of 60 internships** and **128 of 148 companies**. The source files contain 40 demo internships and 20 demo companies, hidden by the default non-demo view. The catalog pages rendered 20 internship cards and 128 company cards. Because no zero state occurred, this audit cannot assign an exact cause to the prior report; a missing/failed remote catalog is not necessary to render the current bundled data. |
| “0 of 8 watched” | **Expected for a fresh guest**, not a tracking defect. The page computes progress from the eight IDs in `js/video-utils.js`; guest updates are stored locally. In the smoke check, marking a video watched changed the count from 0 to 1 of 8. A new browser storage/session naturally starts at zero. |
| Broken internship filter/reset | **Not reproduced in the checked scenario.** Selecting Software Engineering produced 1 of 60; Reset restored the default 20 of 60. The search/filter test suite passed 1,084/1,084 cases. This does not prove every possible multi-filter combination against an external database. |
| API, CORS, or port failure | **Not reproduced.** Vite and Express started on 3000/3001. A browser-origin fetch from 3000 to `GET /api/health` on 3001 returned HTTP 200 with `{"status":"ok"}`. The smoke run recorded no failed requests or browser console errors. This verifies process health and the tested CORS request, not Firebase/Supabase connectivity. |
| Static-edition developer text | Found in `js/app.js`: “The static edition does not include a separate skills-video catalog yet.” This is visible developer-facing copy and should be replaced as part of the requested UX cleanup. |
| Empty/dead code and duplicate trees | No zero-byte files were found in the inspected source/test/data directories. `server/supabase.js` has no caller and is incompatible with the package’s ESM mode. `data/client/src/services/` duplicates the Firebase service tree; prior inspection found matching copied styles/icons as well. The duplicate files’ origin is not provable from repository contents. |

## 3. Feature inventory and verification

Features found in code include home/activity stats; internship and company directories; search and filters; course catalog; skills matcher; video catalog and local watch progress; learning paths and quizzes; certificate download/verification; guest tracker, bookmarks, and profile; Firebase email/Google/reset/logout auth; admin catalog/certificate operations; AI guidance and resume analysis; and PWA/theme support.

**Run-verified in this audit:** catalog rendering/responsive layouts; default demo exclusion and demo-safe apply behavior; URL-synced navigation/filter scenarios; video filters, aliases, modal, and guest watch persistence; learning-path guest quiz flow; certificate UI/download/verification behavior; AI disabled/fallback UI; the development API health endpoint; production build; and local unit/search/data validations. The relevant Playwright/API test paths use local data or mocked API responses in several cases; they do not prove live provider/database behavior.

**Not verified:** live Firebase or Supabase sign-up/sign-in, Google OAuth completion, password reset email delivery, authenticated cross-device persistence, actual Firestore contents, Supabase RLS, live certificate issuance/revocation, admin operations against a remote database, live AI-provider calls, or offline PWA installation.

## 4. Data inventory

Counts are from checked-in seed files, not a live database. `verified` is only the record’s existing metadata flag; this audit did not independently confirm listings on official sites.

| Seed file | Count | Metadata notes |
|---|---:|---|
| `data/seed/companies.json` | 148 | 14 `verified: true`; 20 `isDemo: true`. |
| `data/seed/internships.json` | 60 | 17 `verified: true`; 40 `isDemo: true`. |
| `data/seed/courses.json` | 26 | Source-file records; external availability not rechecked. |
| `data/seed/videos.json` | 128 | Source-file records; video availability not rechecked live. |
| `data/seed/paths.json` | 7 paths | Contains learning-path/quiz content; catalog references are covered by existing tests. |

Live Firebase/Supabase table or collection counts are **not verified**. External URLs, opening status, and deadlines were not rechecked during this audit.

## 5. Baseline validation results

- `npm run build`: **passed**, Vite transformed 272 modules.
- `npm run validate:data`: **passed**, 148 organizations, 60 internships, 26 courses, 128 videos.
- `npm run test:search`: **1,084 passed, 0 failed**.
- `npm run test:videos`, `test:ai`, `test:certificates`, and `node --test tests/dev-config.test.mjs`: **24 passed, 0 failed**.
- `npm run test:e2e`: **35 passed, 13 skipped, 0 failed**. The skipped tests are the Firebase Auth Emulator cases; the emulator was not enabled.
- Manual browser/API smoke: filter/reset returned expected counts; `/api/health` returned 200; **0 console errors and 0 failed requests**.
- Firebase rules/emulator tests were not run: Java is unavailable. Supabase migrations/seed/RLS cannot be run yet: the Supabase CLI and server service-role key are unavailable.

## 6. Open problems and next steps

1. Replace the active Firebase client/server service paths with Supabase in a staged migration; keep Firebase assets until the replacement is verified, as requested.
2. Add and apply a Supabase schema/RLS migration and seed the unchanged `data/seed` source only after server credentials are supplied. Do not claim remote counts or authorization until queried.
3. Keep Supabase service-role credentials server-only; configure the public Vite URL/anon-key variables separately. The current local Supabase variable names do not satisfy the requested Vite/server configuration.
4. Correct the stale developer-facing skills-video message and update stale Firebase setup documentation once migration behavior is implemented.
5. Resolve the README’s literal merge-conflict markers and confirm the canonical source/style/icon directories before removing any duplicate copy.
6. Re-run the auth, API, data, RLS, and browser matrix against a configured Supabase project (or explicit local Supabase stack). A Google dashboard/provider setup and a real account may still be required for end-to-end OAuth.

