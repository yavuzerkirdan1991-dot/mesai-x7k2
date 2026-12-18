-- Mesai takip - Supabase schema (run once in the SQL editor; safe to re-run).
-- Security model: Row Level Security on every table. Role changes only via the SQL editor.

-- ---------------------------------------------------------------- tables
create table if not exists public.profiles (
  id        uuid primary key references auth.users(id) on delete cascade,
  username  text unique not null,
  full_name text not null default '',
  role      text not null default 'employee' check (role in ('employee','control'))
);

create table if not exists public.entries (
  user_id        uuid not null references auth.users(id) on delete cascade,
  work_date      date not null,
  start_time     time,
  end_time       time,
  holiday_choice text check (holiday_choice in ('normal','mesai')),
  updated_at     timestamptz not null default now(),
  primary key (user_id, work_date)
);
-- Leave (izin) day: is_leave = true, start/end NULL. Same as migration-izin.sql for existing installs.
alter table public.entries add column if not exists is_leave boolean not null default false;

create table if not exists public.approvals (
  user_id     uuid not null references auth.users(id) on delete cascade,
  month       text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now(),
  primary key (user_id, month)
);

create table if not exists public.holidays (
  day  date primary key,
  name text not null
);

-- ---------------------------------------------------------------- helpers (SECURITY DEFINER, fixed search_path)
-- They bypass RLS on purpose, so policies can use them without recursion.
create or replace function public.is_control()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'control');
$$;

create or replace function public.month_approved(uid uuid, d date)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  -- only answers for the caller's own rows (or for control), so it cannot probe other employees
  select (uid = auth.uid() or public.is_control())
     and exists (
       select 1 from public.approvals
       where user_id = uid and month = to_char(d, 'YYYY-MM')
     );
$$;

revoke all on function public.is_control() from public, anon;
revoke all on function public.month_approved(uuid, date) from public, anon;
grant execute on function public.is_control() to authenticated;
grant execute on function public.month_approved(uuid, date) to authenticated;

-- ---------------------------------------------------------------- new user -> profile (always 'employee')
-- Username is taken from the e-mail local part (username@mesai.example.com), NOT from
-- client-supplied metadata, so nobody can claim another person's username. Role is never
-- read from metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  uname text := lower(split_part(coalesce(new.email, ''), '@', 1));
  edom  text := lower(split_part(coalesce(new.email, ''), '@', 2));
  fname text := left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 100);
begin
  -- Only app-style sign-ups are allowed. Keep this domain in sync with EMAIL_DOMAIN in app.js.
  if edom <> 'mesai.example.com' or uname !~ '^[a-z0-9._-]{3,}$' then
    raise exception 'Registration is only possible through the app.';
  end if;
  insert into public.profiles (id, username, full_name, role)
  values (new.id, uname, case when fname = '' then uname else fname end, 'employee');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- privileges
-- Defense in depth on top of RLS: anon gets nothing; profiles are read-only for clients.
revoke all on public.profiles, public.entries, public.approvals, public.holidays from anon;
revoke insert, update, delete, truncate on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
grant select, insert, delete on public.approvals to authenticated;
grant select, insert, update, delete on public.holidays to authenticated;

-- ---------------------------------------------------------------- RLS
alter table public.profiles  enable row level security;
alter table public.entries   enable row level security;
alter table public.approvals enable row level security;
alter table public.holidays  enable row level security;

-- profiles: own row, or everything for control. NO insert/update/delete policy -> role cannot be changed by clients.
drop policy if exists profiles_select_own     on public.profiles;
drop policy if exists profiles_select_control on public.profiles;
create policy profiles_select_own     on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_select_control on public.profiles for select to authenticated using (public.is_control());

-- entries: employee manages own rows only while the month is NOT approved (old and new row both checked).
-- control can read everything but cannot write entries.
drop policy if exists entries_select_own     on public.entries;
drop policy if exists entries_select_control on public.entries;
drop policy if exists entries_insert_own     on public.entries;
drop policy if exists entries_update_own     on public.entries;
drop policy if exists entries_delete_own     on public.entries;
create policy entries_select_own     on public.entries for select to authenticated using (user_id = auth.uid());
create policy entries_select_control on public.entries for select to authenticated using (public.is_control());
create policy entries_insert_own     on public.entries for insert to authenticated
  with check (user_id = auth.uid() and not public.month_approved(user_id, work_date));
create policy entries_update_own     on public.entries for update to authenticated
  using      (user_id = auth.uid() and not public.month_approved(user_id, work_date))
  with check (user_id = auth.uid() and not public.month_approved(user_id, work_date));
create policy entries_delete_own     on public.entries for delete to authenticated
  using (user_id = auth.uid() and not public.month_approved(user_id, work_date));

-- approvals: employee sees own (to show the read-only note); control sees all, inserts and deletes.
drop policy if exists approvals_select_own     on public.approvals;
drop policy if exists approvals_select_control on public.approvals;
drop policy if exists approvals_insert_control on public.approvals;
drop policy if exists approvals_delete_control on public.approvals;
create policy approvals_select_own     on public.approvals for select to authenticated using (user_id = auth.uid());
create policy approvals_select_control on public.approvals for select to authenticated using (public.is_control());
create policy approvals_insert_control on public.approvals for insert to authenticated
  with check (public.is_control() and approved_by = auth.uid());
create policy approvals_delete_control on public.approvals for delete to authenticated using (public.is_control());

-- holidays: readable by every signed-in user, writable by control.
drop policy if exists holidays_select        on public.holidays;
drop policy if exists holidays_write_control on public.holidays;
create policy holidays_select        on public.holidays for select to authenticated using (true);
create policy holidays_write_control on public.holidays for all to authenticated
  using (public.is_control()) with check (public.is_control());

-- ---------------------------------------------------------------- seed: public holidays 2026-2027
-- Fixed-date holidays first, so on overlaps (2027-05-19) the national-day name wins.
insert into public.holidays (day, name)
select make_date(y, md.m, md.d), md.name
from generate_series(2026, 2027) as y,
     (values (1,1,'Yılbaşı'), (4,23,'Ulusal Egemenlik ve Çocuk Bayramı'), (5,1,'Emek ve Dayanışma Günü'),
             (5,19,'Atatürk''ü Anma, Gençlik ve Spor Bayramı'), (7,15,'Demokrasi ve Milli Birlik Günü'),
             (8,30,'Zafer Bayramı'), (10,29,'Cumhuriyet Bayramı')) as md(m, d, name)
on conflict (day) do nothing;

insert into public.holidays (day, name)
select d::date, r.name || ' ' || (d::date - r.s + 1) || '. gün'
from (values ('Ramazan Bayramı', date '2026-03-20', date '2026-03-22'),
             ('Kurban Bayramı',  date '2026-05-27', date '2026-05-30'),
             ('Ramazan Bayramı', date '2027-03-09', date '2027-03-11'),
             ('Kurban Bayramı',  date '2027-05-16', date '2027-05-19')) as r(name, s, e),
     generate_series(r.s, r.e, interval '1 day') as d
on conflict (day) do nothing;

-- ---------------------------------------------------------------- promote control users (run MANUALLY, after they registered)
-- First check the four rows with:  select id, username, full_name, role from public.profiles order by username;
-- update public.profiles set role = 'control' where username in ('kontrol1','kontrol2','kontrol3','kontrol4');
