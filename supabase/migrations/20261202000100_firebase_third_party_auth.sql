-- Migrate SkillBridge user ownership from Supabase Auth UUIDs (auth.users)
-- to Firebase Authentication string UIDs via Supabase Third-Party Auth.

drop policy if exists profiles_owner_access on public.profiles;
drop policy if exists bookmarks_owner_access on public.bookmarks;
drop policy if exists applications_owner_access on public.applications;
drop policy if exists watched_videos_owner_access on public.watched_videos;
drop policy if exists path_declarations_owner_access on public.path_course_declarations;
drop policy if exists path_results_owner_read on public.path_quiz_results;
drop policy if exists certificates_owner_read on public.certificates;
drop policy if exists certificate_settings_owner_access on public.certificate_settings;
drop policy if exists ai_guidance_owner_access on public.ai_guidance;
drop policy if exists admins_owner_read on public.admins;

alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.bookmarks drop constraint if exists bookmarks_user_id_fkey;
alter table public.applications drop constraint if exists applications_user_id_fkey;
alter table public.watched_videos drop constraint if exists watched_videos_user_id_fkey;
alter table public.path_course_declarations drop constraint if exists path_course_declarations_user_id_fkey;
alter table public.path_quiz_attempts drop constraint if exists path_quiz_attempts_user_id_fkey;
alter table public.path_quiz_results drop constraint if exists path_quiz_results_user_id_fkey;
alter table public.path_quiz_results drop constraint if exists path_quiz_results_claimed_by_fkey;
alter table public.certificate_settings drop constraint if exists certificate_settings_user_id_fkey;
alter table public.certificates drop constraint if exists certificates_user_id_fkey;
alter table public.ai_guidance drop constraint if exists ai_guidance_user_id_fkey;
alter table public.admins drop constraint if exists admins_user_id_fkey;

alter table public.profiles alter column id type text using id::text;
alter table public.bookmarks alter column user_id type text using user_id::text;
alter table public.applications alter column user_id type text using user_id::text;
alter table public.watched_videos alter column user_id type text using user_id::text;
alter table public.path_course_declarations alter column user_id type text using user_id::text;
alter table public.path_quiz_attempts alter column user_id type text using user_id::text;
alter table public.path_quiz_results
  alter column user_id type text using user_id::text,
  alter column claimed_by type text using claimed_by::text;
alter table public.certificate_settings alter column user_id type text using user_id::text;
alter table public.certificates alter column user_id type text using user_id::text;
alter table public.ai_guidance alter column user_id type text using user_id::text;
alter table public.admins alter column user_id type text using user_id::text;

create or replace function public.is_skillbridge_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admins
    where user_id = (select auth.jwt()->>'sub')
  );
$$;

create or replace function public.create_profile_for_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  display_name_value text;
begin
  display_name_value := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    new.raw_user_meta_data ->> 'display_name'
  );
  insert into public.profiles (id, email, display_name, profile)
  values (
    new.id::text,
    new.email,
    display_name_value,
    jsonb_build_object('name', coalesce(display_name_value, ''), 'email', coalesce(new.email, ''))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop function if exists public.record_path_quiz_attempt(text, uuid, text, jsonb, bigint, timestamptz, uuid, text);
create or replace function public.record_path_quiz_attempt(
  p_owner_key text,
  p_attempt_id uuid,
  p_path_id text,
  p_questions jsonb,
  p_now_ms bigint,
  p_expires_at timestamptz,
  p_user_id text default null,
  p_guest_session_hash text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_attempts bigint[];
begin
  insert into public.path_quiz_ledgers(owner_key, path_id, attempt_timestamps)
  values (p_owner_key, p_path_id, '{}')
  on conflict (owner_key, path_id) do nothing;

  select attempt_timestamps
    into recent_attempts
    from public.path_quiz_ledgers
   where owner_key = p_owner_key and path_id = p_path_id
   for update;
  select coalesce(array_agg(timestamp_value), '{}'::bigint[])
    into recent_attempts
    from unnest(recent_attempts) as recent(timestamp_value)
   where recent.timestamp_value > p_now_ms - 86400000;

  if cardinality(recent_attempts) >= 3 then
    raise exception using errcode = 'P0001', message = 'quiz_attempt_limit';
  end if;

  recent_attempts := array_append(recent_attempts, p_now_ms);
  insert into public.path_quiz_ledgers(owner_key, path_id, attempt_timestamps)
  values (p_owner_key, p_path_id, recent_attempts)
  on conflict (owner_key, path_id) do update
    set attempt_timestamps = excluded.attempt_timestamps;

  insert into public.path_quiz_attempts(
    attempt_id, owner_key, user_id, guest_session_hash, path_id, questions, expires_at
  ) values (
    p_attempt_id, p_owner_key, p_user_id, p_guest_session_hash, p_path_id, p_questions, p_expires_at
  );
end;
$$;

drop function if exists public.claim_guest_path_quiz_results(uuid, text);
create or replace function public.claim_guest_path_quiz_results(p_user_id text, p_guest_hash text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  guest_result record;
  claimed_count integer := 0;
begin
  for guest_result in
    select path_id, passed, score, submitted_at
      from public.path_quiz_results
     where guest_session_hash = p_guest_hash
       and passed = true
       and claimed_by is null
     for update
  loop
    insert into public.path_quiz_results(user_id, path_id, passed, score, submitted_at)
    values (p_user_id, guest_result.path_id, guest_result.passed, guest_result.score, guest_result.submitted_at)
    on conflict (user_id, path_id) where user_id is not null
    do update set passed = excluded.passed, score = excluded.score, submitted_at = excluded.submitted_at;

    update public.path_quiz_results
       set claimed_by = p_user_id
     where guest_session_hash = p_guest_hash and path_id = guest_result.path_id;
    claimed_count := claimed_count + 1;
  end loop;
  return claimed_count;
end;
$$;

drop function if exists public.set_certificate_recipient_name(uuid, text);
create or replace function public.set_certificate_recipient_name(p_user_id text, p_name text)
returns public.certificate_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  current_settings public.certificate_settings;
  has_active_certificate boolean;
begin
  insert into public.certificate_settings(user_id, recipient_name, name_edits)
  values (p_user_id, p_name, 0)
  on conflict (user_id) do nothing;

  select * into current_settings
    from public.certificate_settings
   where user_id = p_user_id
   for update;
  if current_settings.recipient_name = p_name then
    return current_settings;
  end if;

  select exists (
    select 1 from public.certificates
     where user_id = p_user_id and status = 'valid'
  ) into has_active_certificate;
  if has_active_certificate then
    raise exception using errcode = 'P0001', message = 'certificate_name_locked';
  end if;
  if current_settings.name_edits >= 1 then
    raise exception using errcode = 'P0001', message = 'certificate_name_edit_used';
  end if;

  update public.certificate_settings
     set recipient_name = p_name,
         name_edits = name_edits + 1,
         updated_at = now()
   where user_id = p_user_id
   returning * into current_settings;
  return current_settings;
end;
$$;

revoke all on function public.record_path_quiz_attempt(text, uuid, text, jsonb, bigint, timestamptz, text, text)
  from public, anon, authenticated;
revoke all on function public.claim_guest_path_quiz_results(text, text) from public, anon, authenticated;
revoke all on function public.set_certificate_recipient_name(text, text) from public, anon, authenticated;
grant execute on function public.record_path_quiz_attempt(text, uuid, text, jsonb, bigint, timestamptz, text, text)
  to service_role;
grant execute on function public.claim_guest_path_quiz_results(text, text) to service_role;
grant execute on function public.set_certificate_recipient_name(text, text) to service_role;

create policy profiles_owner_access on public.profiles for all to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = id)
  with check ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = id);
create policy bookmarks_owner_access on public.bookmarks for all to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id)
  with check ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy applications_owner_access on public.applications for all to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id)
  with check ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy watched_videos_owner_access on public.watched_videos for all to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id)
  with check ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy path_declarations_owner_access on public.path_course_declarations for all to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id)
  with check ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy path_results_owner_read on public.path_quiz_results for select to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy certificates_owner_read on public.certificates for select to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy certificate_settings_owner_access on public.certificate_settings for all to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id)
  with check ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy ai_guidance_owner_access on public.ai_guidance for all to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id)
  with check ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
create policy admins_owner_read on public.admins for select to authenticated
  using ((select auth.jwt()->>'sub') is not null and (select auth.jwt()->>'sub') = user_id);
