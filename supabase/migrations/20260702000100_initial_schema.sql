create table if not exists public.companies (
  id text primary key,
  name text not null,
  sector text,
  type text,
  city text,
  state text,
  website text,
  careers_url text,
  logo text,
  verified boolean not null default false,
  source_url text,
  last_verified date,
  is_demo boolean not null default false,
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.internships (
  id text primary key,
  title text not null,
  company_id text references public.companies(id) on update cascade on delete restrict,
  company_name text not null default '',
  field text,
  skills text[] not null default '{}',
  city text,
  state text,
  mode text,
  duration_months integer,
  stipend_min numeric,
  stipend_max numeric,
  is_paid boolean,
  eligibility text,
  company_type text,
  apply_url text,
  source_url text,
  verified boolean not null default false,
  last_verified date,
  deadline date,
  description text,
  search_tokens text[] not null default '{}',
  is_demo boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  constraint internships_stipend_range check (
    stipend_min is null or stipend_max is null or stipend_min <= stipend_max
  ),
  constraint internships_duration_positive check (duration_months is null or duration_months > 0)
);

create table if not exists public.courses (
  id text primary key,
  title text not null,
  provider text,
  category text,
  verified boolean not null default false,
  source_url text,
  is_demo boolean not null default false,
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.videos (
  id text primary key,
  title text not null,
  category text,
  verified boolean not null default false,
  source_url text,
  is_demo boolean not null default false,
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.learning_paths (
  id text primary key,
  title text not null,
  field text,
  level text,
  estimated_hours integer not null check (estimated_hours > 0),
  pass_mark integer not null check (pass_mark between 1 and 100),
  required_items text[] not null default '{}',
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.path_items (
  path_id text not null references public.learning_paths(id) on delete cascade,
  item_id text not null,
  item_type text not null check (item_type in ('video', 'course')),
  required boolean not null default false,
  position integer not null check (position >= 0),
  primary key (path_id, item_id),
  unique (path_id, position)
);

create table if not exists public.quizzes (
  path_id text primary key references public.learning_paths(id) on delete cascade,
  questions jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  profile jsonb not null default '{}'::jsonb,
  completed_courses text[] not null default '{}',
  selected_skills text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null,
  item_type text not null check (item_type in ('internship', 'company', 'course', 'video')),
  created_at timestamptz not null default now(),
  primary key (user_id, item_id, item_type)
);

create table if not exists public.applications (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  internship_id text not null references public.internships(id) on update cascade on delete restrict,
  status text not null default 'Saved' check (status in ('Saved', 'Applied', 'Interview', 'Offer', 'Rejected')),
  notes text not null default '',
  applied_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.watched_videos (
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null references public.videos(id) on update cascade on delete restrict,
  watched boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists public.path_course_declarations (
  user_id uuid not null references auth.users(id) on delete cascade,
  path_id text not null references public.learning_paths(id) on delete cascade,
  course_id text not null references public.courses(id) on update cascade on delete restrict,
  note text not null default '' check (char_length(note) <= 240),
  declared_at timestamptz not null default now(),
  primary key (user_id, path_id, course_id)
);

create table if not exists public.guest_path_course_declarations (
  guest_session_hash text not null,
  path_id text not null references public.learning_paths(id) on delete cascade,
  course_id text not null references public.courses(id) on update cascade on delete restrict,
  note text not null default '' check (char_length(note) <= 240),
  declared_at timestamptz not null default now(),
  primary key (guest_session_hash, path_id, course_id)
);

create table if not exists public.path_quiz_ledgers (
  owner_key text not null,
  path_id text not null references public.learning_paths(id) on delete cascade,
  attempt_timestamps bigint[] not null default '{}',
  primary key (owner_key, path_id)
);

create table if not exists public.path_quiz_attempts (
  attempt_id uuid primary key,
  owner_key text not null,
  user_id uuid references auth.users(id) on delete cascade,
  guest_session_hash text,
  path_id text not null references public.learning_paths(id) on delete cascade,
  questions jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used boolean not null default false,
  submitted_at timestamptz,
  constraint path_quiz_attempt_owner check (
    (user_id is not null and guest_session_hash is null)
    or (user_id is null and guest_session_hash is not null)
  )
);

create table if not exists public.path_quiz_results (
  user_id uuid references auth.users(id) on delete cascade,
  guest_session_hash text,
  path_id text not null references public.learning_paths(id) on delete cascade,
  passed boolean not null,
  score integer not null check (score between 0 and 100),
  submitted_at timestamptz not null default now(),
  claimed_by uuid references auth.users(id) on delete set null,
  constraint path_quiz_result_owner check (
    (user_id is not null and guest_session_hash is null)
    or (user_id is null and guest_session_hash is not null)
  )
);

create unique index if not exists path_quiz_results_user_path
  on public.path_quiz_results(user_id, path_id) where user_id is not null;
create unique index if not exists path_quiz_results_guest_path
  on public.path_quiz_results(guest_session_hash, path_id) where guest_session_hash is not null;

create table if not exists public.certificate_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  recipient_name text not null check (char_length(recipient_name) between 2 and 100),
  name_edits integer not null default 0 check (name_edits between 0 and 1),
  updated_at timestamptz not null default now()
);

create table if not exists public.certificates (
  cert_id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  recipient_name text,
  path_id text not null references public.learning_paths(id) on delete restrict,
  path_title text not null,
  issued_at timestamptz not null default now(),
  score integer check (score between 0 and 100),
  hours integer not null check (hours > 0),
  issuer text not null,
  status text not null check (status in ('valid', 'revoked')),
  show_score_publicly boolean not null default false,
  revocation_reason text,
  public_display_consent boolean not null default false,
  signature text not null check (signature ~ '^[a-f0-9]{64}$')
);

create unique index if not exists certificates_active_user_path
  on public.certificates(user_id, path_id) where user_id is not null and status = 'valid';

create table if not exists public.ai_guidance (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot text not null check (slot in ('roadmap', 'resumeReport')),
  content jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, slot)
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin', 'moderator')),
  created_at timestamptz not null default now()
);

create table if not exists public.api_rate_limits (
  key text primary key,
  timestamps bigint[] not null default '{}',
  expires_at timestamptz not null
);

create table if not exists public.ai_usage (
  key text primary key,
  count integer not null default 0 check (count >= 0),
  expires_at timestamptz not null
);

create index if not exists companies_state_city_idx on public.companies(state, city);
create index if not exists companies_type_sector_idx on public.companies(type, sector);
create index if not exists internships_company_id_idx on public.internships(company_id);
create index if not exists internships_search_tokens_idx on public.internships using gin(search_tokens);
create index if not exists internships_skills_idx on public.internships using gin(skills);
create index if not exists internships_filters_idx on public.internships(field, state, city, mode, verified, deadline);
create index if not exists courses_category_idx on public.courses(category);
create index if not exists videos_category_idx on public.videos(category);
create index if not exists path_items_item_idx on public.path_items(item_type, item_id);
create index if not exists applications_user_status_idx on public.applications(user_id, status);
create index if not exists watched_videos_user_idx on public.watched_videos(user_id, watched);
create index if not exists certificates_user_issued_idx on public.certificates(user_id, issued_at desc);
create index if not exists certificates_path_status_idx on public.certificates(path_id, status);

create or replace function public.is_skillbridge_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.admins where user_id = auth.uid()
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
    new.id,
    new.email,
    display_name_value,
    jsonb_build_object('name', coalesce(display_name_value, ''), 'email', coalesce(new.email, ''))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_skillbridge on auth.users;
create trigger on_auth_user_created_skillbridge
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_auth_user();

create or replace function public.record_path_quiz_attempt(
  p_owner_key text,
  p_attempt_id uuid,
  p_path_id text,
  p_questions jsonb,
  p_now_ms bigint,
  p_expires_at timestamptz,
  p_user_id uuid default null,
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

create or replace function public.claim_guest_path_quiz_results(p_user_id uuid, p_guest_hash text)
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

create or replace function public.complete_path_quiz_attempt(
  p_attempt_id uuid,
  p_owner_key text,
  p_passed boolean,
  p_score integer,
  p_submitted_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  quiz_attempt public.path_quiz_attempts;
begin
  select * into quiz_attempt
    from public.path_quiz_attempts
   where attempt_id = p_attempt_id and owner_key = p_owner_key
   for update;
  if not found or quiz_attempt.used or quiz_attempt.expires_at <= now() then
    raise exception using errcode = 'P0001', message = 'quiz_attempt_invalid';
  end if;

  update public.path_quiz_attempts
     set used = true, submitted_at = p_submitted_at
   where attempt_id = p_attempt_id;

  if quiz_attempt.user_id is not null then
    insert into public.path_quiz_results(user_id, path_id, passed, score, submitted_at)
    values (quiz_attempt.user_id, quiz_attempt.path_id, p_passed, p_score, p_submitted_at)
    on conflict (user_id, path_id) where user_id is not null
    do update set passed = excluded.passed, score = excluded.score, submitted_at = excluded.submitted_at;
  else
    insert into public.path_quiz_results(guest_session_hash, path_id, passed, score, submitted_at)
    values (quiz_attempt.guest_session_hash, quiz_attempt.path_id, p_passed, p_score, p_submitted_at)
    on conflict (guest_session_hash, path_id) where guest_session_hash is not null
    do update set passed = excluded.passed, score = excluded.score, submitted_at = excluded.submitted_at;
  end if;
end;
$$;

create or replace function public.set_certificate_recipient_name(p_user_id uuid, p_name text)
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

create or replace function public.verify_skillbridge_certificate(p_cert_id text)
returns table (
  status text,
  recipient_name text,
  path_title text,
  issued_at timestamptz,
  issuer text,
  score integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    certificate.status,
    case when certificate.status = 'valid' then certificate.recipient_name else null end,
    certificate.path_title,
    certificate.issued_at,
    certificate.issuer,
    case when certificate.status = 'valid' and certificate.show_score_publicly then certificate.score else null end
  from public.certificates certificate
  where certificate.cert_id = p_cert_id
    and certificate.public_display_consent = true;
$$;

alter table public.companies enable row level security;
alter table public.internships enable row level security;
alter table public.courses enable row level security;
alter table public.videos enable row level security;
alter table public.learning_paths enable row level security;
alter table public.path_items enable row level security;
alter table public.quizzes enable row level security;
alter table public.profiles enable row level security;
alter table public.bookmarks enable row level security;
alter table public.applications enable row level security;
alter table public.watched_videos enable row level security;
alter table public.path_course_declarations enable row level security;
alter table public.guest_path_course_declarations enable row level security;
alter table public.path_quiz_ledgers enable row level security;
alter table public.path_quiz_attempts enable row level security;
alter table public.path_quiz_results enable row level security;
alter table public.certificate_settings enable row level security;
alter table public.certificates enable row level security;
alter table public.ai_guidance enable row level security;
alter table public.admins enable row level security;
alter table public.api_rate_limits enable row level security;
alter table public.ai_usage enable row level security;

create policy catalog_companies_read on public.companies for select to anon, authenticated using (true);
create policy catalog_companies_admin_write on public.companies for all to authenticated
  using (public.is_skillbridge_admin()) with check (public.is_skillbridge_admin());
create policy catalog_internships_read on public.internships for select to anon, authenticated using (true);
create policy catalog_internships_admin_write on public.internships for all to authenticated
  using (public.is_skillbridge_admin()) with check (public.is_skillbridge_admin());
create policy catalog_courses_read on public.courses for select to anon, authenticated using (true);
create policy catalog_courses_admin_write on public.courses for all to authenticated
  using (public.is_skillbridge_admin()) with check (public.is_skillbridge_admin());
create policy catalog_videos_read on public.videos for select to anon, authenticated using (true);
create policy catalog_videos_admin_write on public.videos for all to authenticated
  using (public.is_skillbridge_admin()) with check (public.is_skillbridge_admin());
create policy catalog_paths_read on public.learning_paths for select to anon, authenticated using (true);
create policy catalog_paths_admin_write on public.learning_paths for all to authenticated
  using (public.is_skillbridge_admin()) with check (public.is_skillbridge_admin());
create policy catalog_path_items_read on public.path_items for select to anon, authenticated using (true);
create policy catalog_path_items_admin_write on public.path_items for all to authenticated
  using (public.is_skillbridge_admin()) with check (public.is_skillbridge_admin());
create policy catalog_quizzes_admin_read on public.quizzes for select to authenticated
  using (public.is_skillbridge_admin());
create policy catalog_quizzes_admin_write on public.quizzes for all to authenticated
  using (public.is_skillbridge_admin()) with check (public.is_skillbridge_admin());

create policy profiles_owner_access on public.profiles for all to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
create policy bookmarks_owner_access on public.bookmarks for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy applications_owner_access on public.applications for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy watched_videos_owner_access on public.watched_videos for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy path_declarations_owner_access on public.path_course_declarations for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy path_results_owner_read on public.path_quiz_results for select to authenticated
  using (auth.uid() = user_id);
create policy certificates_owner_read on public.certificates for select to authenticated
  using (auth.uid() = user_id);
create policy certificate_settings_owner_access on public.certificate_settings for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy ai_guidance_owner_access on public.ai_guidance for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy admins_owner_read on public.admins for select to authenticated
  using (auth.uid() = user_id);

grant select on public.companies, public.internships, public.courses, public.videos,
  public.learning_paths, public.path_items to anon, authenticated;
grant insert, update, delete on public.companies, public.internships, public.courses,
  public.videos, public.learning_paths, public.path_items to authenticated;
grant select on public.profiles, public.bookmarks, public.applications, public.watched_videos,
  public.path_course_declarations, public.path_quiz_results, public.certificates,
  public.certificate_settings, public.ai_guidance, public.admins, public.quizzes to authenticated;
grant insert, update, delete on public.profiles, public.bookmarks, public.applications,
  public.watched_videos, public.path_course_declarations, public.certificate_settings,
  public.ai_guidance, public.quizzes to authenticated;
grant all on public.companies, public.internships, public.courses, public.videos,
  public.learning_paths, public.path_items, public.quizzes, public.profiles,
  public.bookmarks, public.applications, public.watched_videos,
  public.path_course_declarations, public.guest_path_course_declarations,
  public.path_quiz_ledgers, public.path_quiz_attempts, public.path_quiz_results,
  public.certificate_settings, public.certificates, public.ai_guidance, public.admins,
  public.api_rate_limits, public.ai_usage to service_role;
grant execute on function public.verify_skillbridge_certificate(text) to anon, authenticated;
revoke all on function public.record_path_quiz_attempt(text, uuid, text, jsonb, bigint, timestamptz, uuid, text)
  from public, anon, authenticated;
revoke all on function public.claim_guest_path_quiz_results(uuid, text) from public, anon, authenticated;
revoke all on function public.complete_path_quiz_attempt(uuid, text, boolean, integer, timestamptz)
  from public, anon, authenticated;
revoke all on function public.set_certificate_recipient_name(uuid, text) from public, anon, authenticated;
grant execute on function public.record_path_quiz_attempt(text, uuid, text, jsonb, bigint, timestamptz, uuid, text)
  to service_role;
grant execute on function public.claim_guest_path_quiz_results(uuid, text) to service_role;
grant execute on function public.complete_path_quiz_attempt(uuid, text, boolean, integer, timestamptz)
  to service_role;
grant execute on function public.set_certificate_recipient_name(uuid, text) to service_role;
