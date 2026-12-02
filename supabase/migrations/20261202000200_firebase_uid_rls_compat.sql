-- Allow verified Firebase Third-Party Auth JWTs for project skillbridge-32904
-- even when custom claim role='authenticated' is not attached on Firebase Spark plans,
-- while rejecting unauthenticated anon-key requests.

create or replace function public.current_skillbridge_uid()
returns text
language sql
stable
set search_path = public, auth
as $$
  select case
    when current_user = 'authenticated' then nullif(auth.jwt()->>'sub', '')
    when current_user = 'anon'
      and auth.jwt()->>'iss' = 'https://securetoken.google.com/skillbridge-32904'
      and auth.jwt()->>'aud' = 'skillbridge-32904'
      then nullif(auth.jwt()->>'sub', '')
    else null
  end;
$$;

create or replace function public.is_skillbridge_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select public.current_skillbridge_uid()) is not null
    and exists (
      select 1
      from public.admins
      where user_id = (select public.current_skillbridge_uid())
    ),
    false
  );
$$;

revoke all on function public.create_profile_for_new_auth_user() from public, anon, authenticated;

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

drop policy if exists catalog_companies_admin_write on public.companies;
drop policy if exists catalog_internships_admin_write on public.internships;
drop policy if exists catalog_courses_admin_write on public.courses;
drop policy if exists catalog_videos_admin_write on public.videos;
drop policy if exists catalog_paths_admin_write on public.learning_paths;
drop policy if exists catalog_path_items_admin_write on public.path_items;
drop policy if exists catalog_quizzes_admin_read on public.quizzes;
drop policy if exists catalog_quizzes_admin_write on public.quizzes;

create policy catalog_companies_admin_write on public.companies for all to anon, authenticated
  using ((select public.is_skillbridge_admin())) with check ((select public.is_skillbridge_admin()));
create policy catalog_internships_admin_write on public.internships for all to anon, authenticated
  using ((select public.is_skillbridge_admin())) with check ((select public.is_skillbridge_admin()));
create policy catalog_courses_admin_write on public.courses for all to anon, authenticated
  using ((select public.is_skillbridge_admin())) with check ((select public.is_skillbridge_admin()));
create policy catalog_videos_admin_write on public.videos for all to anon, authenticated
  using ((select public.is_skillbridge_admin())) with check ((select public.is_skillbridge_admin()));
create policy catalog_paths_admin_write on public.learning_paths for all to anon, authenticated
  using ((select public.is_skillbridge_admin())) with check ((select public.is_skillbridge_admin()));
create policy catalog_path_items_admin_write on public.path_items for all to anon, authenticated
  using ((select public.is_skillbridge_admin())) with check ((select public.is_skillbridge_admin()));
create policy catalog_quizzes_admin_read on public.quizzes for select to anon, authenticated
  using ((select public.is_skillbridge_admin()));
create policy catalog_quizzes_admin_write on public.quizzes for all to anon, authenticated
  using ((select public.is_skillbridge_admin())) with check ((select public.is_skillbridge_admin()));

create policy profiles_owner_access on public.profiles for all to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = id)
  with check ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = id);
create policy bookmarks_owner_access on public.bookmarks for all to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id)
  with check ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy applications_owner_access on public.applications for all to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id)
  with check ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy watched_videos_owner_access on public.watched_videos for all to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id)
  with check ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy path_declarations_owner_access on public.path_course_declarations for all to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id)
  with check ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy path_results_owner_read on public.path_quiz_results for select to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy certificates_owner_read on public.certificates for select to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy certificate_settings_owner_access on public.certificate_settings for all to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id)
  with check ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy ai_guidance_owner_access on public.ai_guidance for all to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id)
  with check ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
create policy admins_owner_read on public.admins for select to anon, authenticated
  using ((select public.current_skillbridge_uid()) is not null and (select public.current_skillbridge_uid()) = user_id);
