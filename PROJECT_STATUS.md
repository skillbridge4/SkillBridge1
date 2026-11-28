# SkillBridge status audit - 2026-11-28

## Current architecture

- The active browser, catalog, user, admin, and auth code uses Supabase.
- The Node API verifies browser bearer tokens with `supabase.auth.getUser(token)`.
- The active server-side certificate and AI operations use Supabase or local server data.
- Firebase-specific source, rules, emulator, seed, and test artifacts are archived under `_to_delete/firebase/`.

## Root causes found

### Sign-in unavailable

The UI checks `VITE_SUPABASE_URL` and the browser key independently of the Node API and service-role key. When those public variables are absent, the UI correctly disables email and Google together and allows guest browsing. Missing variables do not prove a server failure.

### Google login

Google login requires both Supabase provider configuration and redirect allowlists. The client now sends the OAuth callback to `<origin>/auth/callback`, with the environment origin used automatically for localhost or Vercel. The provider must be enabled and the Google/Supabase/Site/Redirect settings must match.

### Empty catalog pages

The catalog pages read public Supabase tables: `companies`, `internships`, `courses`, and `videos`. If live tables are empty or RLS is missing, pages are empty. The seed script at `scripts/seed-supabase.mjs` dry-run currently validates 148 companies, 60 internships, 26 courses, 128 videos, and 7 learning paths.

### Video Classes

Video loading uses the public `videos` Supabase table and falls back to bundled seed data on load failure. Production therefore requires public reads and/or the seed data to be present. The service worker cache was bumped from `v1.6.3` to `v1.7.0`.

### Server 503

Privileged server operations require `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Without them the server remains startable, but privileged routes return structured `503` responses with `SUPABASE_SERVER_NOT_CONFIGURED`.

### Firebase migration

Firebase was no longer the active browser path, but legacy files and packages remained. Firebase dependencies and environment names have been removed from active configuration. Legacy files are retained under `_to_delete/firebase/`.

## Supabase migration coverage

The migration includes:

- Public catalog tables and read policies for anonymous/authenticated users.
- Admin-only catalog writes through `public.is_skillbridge_admin()`.
- Owner-only profile, bookmark, application, watched-video, quiz-result, AI, and certificate settings policies.
- Server-written certificate records and public verification.
- Auth-user profile creation on `auth.users` insertion.

The migration is already present at `supabase/migrations/20260702000100_initial_schema.sql`. No additional migration was identified during the code audit. Apply it once in Supabase or with the Supabase CLI before seeding.
