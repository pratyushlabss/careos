-- MyCareOS version 3: the health system. Run after 001_init.sql.
-- Extends vitals, medicines, dose_logs, reminders, events and profiles instead of duplicating them.
-- Every log row a phone can create offline carries a client-made id (client_id), unique per profile,
-- so a retried sync returns the saved row instead of adding a second one.
-- Row-level security works as in 001: only the owner of the profile can reach a row.

-- Extend existing tables -------------------------------------------------------------------
alter table profiles
  add column time_zone text not null default 'Asia/Kolkata',
  add column pregnant boolean not null default false,
  add column heart_condition boolean not null default false,
  add column recent_surgery boolean not null default false;

alter table vitals
  add column blood_sugar real,
  add column blood_sugar_timing text check (blood_sugar_timing in ('fasting','before_meal','after_meal','random')),
  add column bp_session text check (bp_session in ('morning','evening')),
  add column bp_week_start date,
  add column source text not null default 'manual' check (source in ('manual','import','seed')),
  add column client_id text,
  add unique (profile_id, client_id);

alter table medicines
  add column time_of_day text check (time_of_day in ('morning','afternoon','evening','night'));

alter table dose_logs add column taken_at timestamptz;

alter table events
  add column client_id text,
  add unique (profile_id, client_id);

-- New tables -------------------------------------------------------------------------------
create table daily_logs (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  log_date date not null, client_id text,
  sleep_hours real check (sleep_hours between 0 and 24),
  sleep_quality text check (sleep_quality in ('badly','okay','well')),
  energy text check (energy in ('low','okay','high')),
  soreness text check (soreness in ('no','a_little','very')),
  mood text check (mood in ('low','okay','good')),
  steps int, active_minutes int, resting_hr real, checked_in_at timestamptz, sources jsonb, notes text,
  created_at timestamptz not null default now(),
  unique (profile_id, log_date), unique (profile_id, client_id));

create table workouts (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  client_id text, done_on date not null,
  kind text not null check (kind in ('strength','walk','cardio','mobility','sport','other')),
  title text not null, minutes int not null check (minutes between 1 and 600),
  intensity text not null default 'moderate' check (intensity in ('light','moderate','vigorous')),
  effort int check (effort between 1 and 10), source text not null default 'manual', notes text,
  created_at timestamptz not null default now(), unique (profile_id, client_id));
create index on workouts(profile_id, done_on);

create table workout_sets (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  workout_id uuid not null references workouts on delete cascade, client_id text,
  exercise_id text not null, set_no int not null default 1, reps int check (reps between 0 and 500),
  weight_kg real, seconds int, effort int check (effort between 1 and 10), completed boolean not null default true,
  created_at timestamptz not null default now(), unique (profile_id, client_id));

create table recovery_plans (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  title text not null, clinic_name text, clinic_phone text, clinician_name text, starts_on date not null,
  days int not null check (days between 1 and 365), original_text text, original_path text, source_note text,
  warning_signs jsonb, status text not null default 'active' check (status in ('active','finished')),
  created_at timestamptz not null default now());

create table recovery_steps (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  plan_id uuid not null references recovery_plans on delete cascade, title text not null, detail text,
  slot text not null default 'any' check (slot in ('morning','afternoon','evening','any')),
  position int not null default 0, confirmed boolean not null default false,
  created_at timestamptz not null default now());

create table pain_logs (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  plan_id uuid not null references recovery_plans on delete cascade, client_id text, log_date date not null,
  pain int check (pain between 0 and 10), warning_signs jsonb, steps_done jsonb, notes text,
  created_at timestamptz not null default now(), unique (plan_id, log_date), unique (profile_id, client_id));

create table symptoms (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  client_id text, description text not null,
  severity text not null default 'mild' check (severity in ('mild','medium','severe')),
  started_label text check (started_label in ('today','this_week','longer')),
  started_on date not null, ended_on date, add_to_visit boolean not null default false,
  created_at timestamptz not null default now(), unique (profile_id, client_id));

create table goals (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  title text not null,
  kind text not null default 'custom' check (kind in ('activity_minutes','sleep_nights','custom')),
  target real, per_week int, reason text, linked_marker text, active boolean not null default true,
  created_at timestamptz not null default now(), ended_at timestamptz);
-- At most 3 active goals per profile is enforced by the API.

create table check_ups (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  title text not null,
  kind text not null default 'other' check (kind in ('test','visit','screening','vaccine','other')),
  due_on date, done_on date, note text,
  source text not null default 'user' check (source in ('user','programme')),
  created_at timestamptz not null default now());

create table visits (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  title text not null, clinician text, place text, starts_at timestamptz not null,
  after_notes text, after_recorded_at timestamptz, proposed_reminders jsonb,
  created_at timestamptz not null default now());

create table visit_questions (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  visit_id uuid not null references visits on delete cascade, text text not null,
  source text not null default 'user' check (source in ('report','workout','symptom','ask','user')),
  chosen boolean not null default true, position int not null default 0,
  created_at timestamptz not null default now());

create table emergency_cards (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  blood_group text, allergies text, conditions text, medicines text, contacts jsonb, notes text,
  reviewed_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (profile_id));

-- Reminders made from visit notes point back at the visit (created after visits exists).
alter table reminders
  add column note text,
  add column source text not null default 'user' check (source in ('user','visit','check_up','ask')),
  add column visit_id uuid references visits on delete set null;

-- Row-level security: the same rule as 001 for every new table.
do $$ declare t text; begin
  foreach t in array array['daily_logs','workouts','workout_sets','recovery_plans','recovery_steps','pain_logs',
                           'symptoms','goals','check_ups','visits','visit_questions','emergency_cards'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for all to authenticated
      using (profile_id in (select id from profiles where user_id = (select auth.uid())))
      with check (profile_id in (select id from profiles where user_id = (select auth.uid())))', t);
  end loop;
end $$;
