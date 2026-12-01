alter table public.companies
  add column if not exists country text,
  add column if not exists hq_city text,
  add column if not exists hq_state text,
  add column if not exists ownership text,
  add column if not exists group_name text,
  add column if not exists is_indian_company boolean not null default false,
  add column if not exists needs_review boolean not null default false;

alter table public.internships
  add column if not exists degree text[] not null default '{}',
  add column if not exists branches text[] not null default '{}',
  add column if not exists specializations text[] not null default '{}',
  add column if not exists year_of_study text[] not null default '{}',
  add column if not exists program_type text,
  add column if not exists duration_text text,
  add column if not exists is_indian_company boolean not null default false;

create index if not exists companies_country_indian_review_idx
  on public.companies(country, is_indian_company, needs_review);
create index if not exists companies_hq_location_idx
  on public.companies(hq_state, hq_city);
create index if not exists internships_degree_idx
  on public.internships using gin(degree);
create index if not exists internships_branches_idx
  on public.internships using gin(branches);
create index if not exists internships_specializations_idx
  on public.internships using gin(specializations);
create index if not exists internships_year_of_study_idx
  on public.internships using gin(year_of_study);
create index if not exists internships_program_type_idx
  on public.internships(program_type);
create index if not exists internships_indian_program_type_idx
  on public.internships(is_indian_company, program_type);

-- Catalog read and admin-write policies are intentionally unchanged.
