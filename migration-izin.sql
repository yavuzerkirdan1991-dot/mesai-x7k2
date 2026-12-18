-- Izin (leave) feature migration. Run ONCE in the Supabase SQL editor; safe to re-run.
-- ADDITIVE ONLY: no table is dropped or recreated, no row is changed, RLS policies are untouched
-- (the entries policies are row-level, so they cover the new column automatically).
-- Take a backup first (Dashboard > Database > Backups, or export the entries table to CSV).

-- 1) new flag; every existing row becomes is_leave = false
alter table public.entries
  add column if not exists is_leave boolean not null default false;

-- 2) a leave row stores no times: make sure both time columns accept NULL
--    (no-op when they already do; does not modify any data)
alter table public.entries alter column start_time drop not null;
alter table public.entries alter column end_time   drop not null;
