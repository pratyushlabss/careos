-- MyCareOS schema. FastAPI connects as the database owner and checks ownership itself;
-- row-level security also protects the tables if anyone reaches them with a user's Supabase token.
create table profiles (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, name text not null,
  relation text not null default 'self', sex text check (sex in ('female','male','other')),
  birth_year int check (birth_year between 1900 and 2100), consent_at timestamptz not null,
  is_demo boolean not null default false, created_at timestamptz not null default now());
create index on profiles(user_id);
create table reports (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  filename text not null, mime text not null, sha256 text not null, storage_path text, lab_name text, taken_on date,
  status text not null default 'needs_review' check (status in ('needs_review','confirmed')),
  reader text not null check (reader in ('pdf_text','groq_vision','nvidia_vision','manual','seed')),
  message text, raw_json jsonb,
  created_at timestamptz not null default now(), confirmed_at timestamptz, unique (profile_id, sha256));
create table results (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  report_id uuid not null references reports on delete cascade,
  raw_name text not null, raw_value text not null, raw_unit text, raw_range text, marker_code text, confidence real,
  value double precision, unit text, ref_low double precision, ref_high double precision,
  status text check (status in ('in_range','borderline','out_of_range')), rule text, issue text,
  edited boolean not null default false, confirmed boolean not null default false, taken_on date,
  check (not confirmed or (marker_code is not null and value is not null and taken_on is not null)));
create index on results(profile_id, marker_code, taken_on);
create table vitals (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  taken_at timestamptz not null, heart_rate real, systolic real, diastolic real, spo2 real, weight_kg real,
  assessment text check (assessment in ('usual','unusual','learning')), unusual jsonb);
create index on vitals(profile_id, taken_at);
create table medicines (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  name text not null, dose text, schedule text, started_on date not null default current_date, stopped_on date);
create table dose_logs (
  id uuid primary key default gen_random_uuid(), medicine_id uuid not null references medicines on delete cascade,
  taken_on date not null, unique (medicine_id, taken_on));
create table reminders (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  title text not null, due_on date not null, done_at timestamptz);
create table events (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  kind text not null check (kind in ('visit','prescription','note')), title text not null, happened_on date not null, notes text);
create table shares (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  token_hash text not null unique, consented_at timestamptz not null, expires_at timestamptz not null, revoked_at timestamptz);
create table audit_log (
  id bigint generated always as identity primary key, user_id uuid, profile_id uuid, action text not null,
  detail text, at timestamptz not null default now());

alter table profiles enable row level security;
create policy own_profiles on profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
do $$ declare t text; begin
  foreach t in array array['reports','results','vitals','medicines','reminders','events','shares'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for all to authenticated
      using (profile_id in (select id from profiles where user_id = (select auth.uid())))
      with check (profile_id in (select id from profiles where user_id = (select auth.uid())))', t);
  end loop;
end $$;
alter table dose_logs enable row level security;
create policy own_rows on dose_logs for all to authenticated
  using (medicine_id in (select id from medicines)) with check (medicine_id in (select id from medicines));
alter table audit_log enable row level security;  -- no policy: only the back end can read or write it
