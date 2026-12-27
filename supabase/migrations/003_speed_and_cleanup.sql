-- MyCareOS: indexes, tighter access and a nightly clean-up. Run after 002_health_system.sql.

-- An index for every foreign key that had none: lists, joins and cascading deletes use them.
create index if not exists results_report_id_idx on results(report_id);
create index if not exists medicines_profile_id_idx on medicines(profile_id);
create index if not exists reminders_profile_due_idx on reminders(profile_id, due_on);
create index if not exists reminders_visit_id_idx on reminders(visit_id);
create index if not exists shares_profile_id_idx on shares(profile_id);
create index if not exists workout_sets_workout_id_idx on workout_sets(workout_id);
create index if not exists recovery_plans_profile_id_idx on recovery_plans(profile_id);
create index if not exists recovery_steps_profile_id_idx on recovery_steps(profile_id);
create index if not exists recovery_steps_plan_id_idx on recovery_steps(plan_id);
create index if not exists goals_profile_id_idx on goals(profile_id);
create index if not exists check_ups_profile_id_idx on check_ups(profile_id);
create index if not exists visits_profile_starts_idx on visits(profile_id, starts_at);
create index if not exists visit_questions_profile_id_idx on visit_questions(profile_id);
create index if not exists visit_questions_visit_id_idx on visit_questions(visit_id);

-- Someone who is not signed in has no reason to touch these tables. Row-level security already hides every
-- row from them; this removes the permission as well, for these tables and any added later.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon;
    alter default privileges in schema public revoke all on tables from anon;
  end if;
end $$;

-- Supabase Cron: every night, remove demo profiles older than two days. Ones with uploaded files are left to
-- the API, which deletes the files first. Skipped on plain PostgreSQL (CI), which has no pg_cron.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('mycareos-remove-old-demos', '15 21 * * *', $job$
      delete from public.profiles p
      where p.is_demo and p.created_at < now() - interval '2 days'
        and not exists (select 1 from public.reports r where r.profile_id = p.id and r.storage_path is not null)
    $job$);
  end if;
end $$;
