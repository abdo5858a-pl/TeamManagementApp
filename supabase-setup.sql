-- Team Management App — online database setup for Supabase
-- Run this once in Supabase: SQL Editor → New query → paste everything → Run.
-- It is safe to run again: it only adds what is missing and refreshes the rules.

-- 1) Tables ---------------------------------------------------------------
create table if not exists public.tma_teams (
  id          text primary key,
  name        text not null default 'Team',
  owner_email text not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.tma_members (
  team_id text not null references public.tma_teams(id) on delete cascade,
  email   text not null,
  emp_id  text,
  role    text not null check (role in ('mgr','emp')),
  primary key (team_id, email)
);
create index if not exists tma_members_email on public.tma_members (email);

create table if not exists public.tma_docs (
  team_id    text not null references public.tma_teams(id) on delete cascade,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (team_id, id)
);

create table if not exists public.tma_tasks (
  team_id    text not null references public.tma_teams(id) on delete cascade,
  id         text not null,
  emp        text,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (team_id, id)
);
create index if not exists tma_tasks_emp on public.tma_tasks (team_id, emp);

-- 2) Helpers (run with owner rights so the rules below can look up membership) --
create or replace function public.tma_my_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.tma_role(t text) returns text
language sql stable security definer set search_path = public as $$
  select role from public.tma_members where team_id = t and email = public.tma_my_email() limit 1
$$;

create or replace function public.tma_emp(t text) returns text
language sql stable security definer set search_path = public as $$
  select emp_id from public.tma_members where team_id = t and email = public.tma_my_email() limit 1
$$;

-- Creates a new team and makes the signed-in user its manager. Returns the team ID.
create or replace function public.tma_create_team(team_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  em text := public.tma_my_email();
  a  text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  tid text;
  i int;
begin
  if em = '' then raise exception 'Sign in first'; end if;
  loop
    tid := 'TMA';
    for i in 1..16 loop
      if (i - 1) % 4 = 0 then tid := tid || '-'; end if;
      tid := tid || substr(a, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from public.tma_teams where id = tid);
  end loop;
  insert into public.tma_teams (id, name, owner_email) values (tid, coalesce(nullif(trim(team_name), ''), 'Team'), em);
  insert into public.tma_members (team_id, email, emp_id, role) values (tid, em, null, 'mgr');
  return tid;
end $$;

revoke all on function public.tma_create_team(text) from public, anon;
grant execute on function public.tma_create_team(text) to authenticated;

-- keep updated_at fresh
create or replace function public.tma_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists tma_docs_touch on public.tma_docs;
create trigger tma_docs_touch before update on public.tma_docs for each row execute function public.tma_touch();
drop trigger if exists tma_tasks_touch on public.tma_tasks;
create trigger tma_tasks_touch before update on public.tma_tasks for each row execute function public.tma_touch();

-- 3) Row-level security: each person sees only what they should -----------
alter table public.tma_teams   enable row level security;
alter table public.tma_members enable row level security;
alter table public.tma_docs    enable row level security;
alter table public.tma_tasks   enable row level security;

grant select on public.tma_teams to authenticated;
grant select, insert, update, delete on public.tma_members, public.tma_docs, public.tma_tasks to authenticated;

-- teams: members can see their team
drop policy if exists tma_teams_sel on public.tma_teams;
create policy tma_teams_sel on public.tma_teams for select to authenticated
  using (public.tma_role(id) is not null);

-- members: you see your own rows; the manager sees and manages the team's employees
drop policy if exists tma_members_sel on public.tma_members;
create policy tma_members_sel on public.tma_members for select to authenticated
  using (email = public.tma_my_email() or public.tma_role(team_id) = 'mgr');
drop policy if exists tma_members_ins on public.tma_members;
create policy tma_members_ins on public.tma_members for insert to authenticated
  with check (public.tma_role(team_id) = 'mgr' and role = 'emp');
drop policy if exists tma_members_upd on public.tma_members;
create policy tma_members_upd on public.tma_members for update to authenticated
  using (public.tma_role(team_id) = 'mgr' and role = 'emp')
  with check (public.tma_role(team_id) = 'mgr' and role = 'emp');
drop policy if exists tma_members_del on public.tma_members;
create policy tma_members_del on public.tma_members for delete to authenticated
  using (public.tma_role(team_id) = 'mgr' and role = 'emp');

-- docs: manager = everything in the team; employee = shared doc + their own two docs
drop policy if exists tma_docs_sel on public.tma_docs;
create policy tma_docs_sel on public.tma_docs for select to authenticated
  using (public.tma_role(team_id) = 'mgr'
         or (public.tma_role(team_id) = 'emp' and (id = 'shared' or id = 'pub:' || public.tma_emp(team_id) or id = 'emp:' || public.tma_emp(team_id))));
drop policy if exists tma_docs_ins on public.tma_docs;
create policy tma_docs_ins on public.tma_docs for insert to authenticated
  with check (public.tma_role(team_id) = 'mgr' or (public.tma_role(team_id) = 'emp' and id = 'emp:' || public.tma_emp(team_id)));
drop policy if exists tma_docs_upd on public.tma_docs;
create policy tma_docs_upd on public.tma_docs for update to authenticated
  using (public.tma_role(team_id) = 'mgr' or (public.tma_role(team_id) = 'emp' and id = 'emp:' || public.tma_emp(team_id)))
  with check (public.tma_role(team_id) = 'mgr' or (public.tma_role(team_id) = 'emp' and id = 'emp:' || public.tma_emp(team_id)));
drop policy if exists tma_docs_del on public.tma_docs;
create policy tma_docs_del on public.tma_docs for delete to authenticated
  using (public.tma_role(team_id) = 'mgr');

-- tasks: manager = all team tasks; employee = only their own tasks
drop policy if exists tma_tasks_sel on public.tma_tasks;
create policy tma_tasks_sel on public.tma_tasks for select to authenticated
  using (public.tma_role(team_id) = 'mgr' or (public.tma_role(team_id) = 'emp' and emp = public.tma_emp(team_id)));
drop policy if exists tma_tasks_ins on public.tma_tasks;
create policy tma_tasks_ins on public.tma_tasks for insert to authenticated
  with check (public.tma_role(team_id) = 'mgr' or (public.tma_role(team_id) = 'emp' and emp = public.tma_emp(team_id)));
drop policy if exists tma_tasks_upd on public.tma_tasks;
create policy tma_tasks_upd on public.tma_tasks for update to authenticated
  using (public.tma_role(team_id) = 'mgr' or (public.tma_role(team_id) = 'emp' and emp = public.tma_emp(team_id)))
  with check (public.tma_role(team_id) = 'mgr' or (public.tma_role(team_id) = 'emp' and emp = public.tma_emp(team_id)));
drop policy if exists tma_tasks_del on public.tma_tasks;
create policy tma_tasks_del on public.tma_tasks for delete to authenticated
  using (public.tma_role(team_id) = 'mgr');

-- 4) Live updates -----------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'tma_tasks') then
      execute 'alter publication supabase_realtime add table public.tma_tasks';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'tma_docs') then
      execute 'alter publication supabase_realtime add table public.tma_docs';
    end if;
  end if;
end $$;
