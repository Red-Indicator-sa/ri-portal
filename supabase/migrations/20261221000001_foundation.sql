-- ============================================================================
-- Red Indicator Client Portal: Phase 1 foundation
-- Users and roles, clients, client access, activity log, and Row Level Security.
--
-- Security model
--   admin  : agency owners. Full access to everything.
--   team   : agency staff. Sees and edits only the clients they are assigned to.
--   client : customer users. Read-only access to their own client(s), and only
--            to rows marked as visible to clients.
--
-- Every table has RLS enabled. The browser only ever holds the anon key plus
-- the user's own JWT, so these policies are the real gatekeeper, not the UI.
-- ============================================================================

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('admin', 'team', 'client');
create type public.client_status as enum ('onboarding', 'active', 'paused', 'archived');

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  username    extensions.citext unique
              check (username is null or username ~ '^[a-zA-Z0-9._-]{3,32}$'),
  full_name   text not null default '',
  role        public.app_role not null default 'client',
  job_title   text,
  phone       text,
  avatar_url  text,
  locale      text not null default 'ar' check (locale in ('ar', 'en')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index profiles_role_idx on public.profiles (role);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- clients: the agency's customers (companies / brands)
-- ---------------------------------------------------------------------------
create table public.clients (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(trim(name)) > 0),
  name_ar         text,
  industry        text,
  website         text,
  logo_url        text,
  brand_color     text check (brand_color is null or brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  status          public.client_status not null default 'onboarding',
  contract_start  date,
  monthly_budget  numeric(14, 2) check (monthly_budget is null or monthly_budget >= 0),
  currency        text not null default 'SAR' check (currency ~ '^[A-Z]{3}$'),
  contact_name    text,
  contact_email   text,
  contact_phone   text,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index clients_status_idx on public.clients (status);

create trigger clients_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

-- Internal, staff-only notes about a client. Kept in its own table so that
-- clients can never read them (RLS works per row, not per column).
create table public.client_internal_notes (
  client_id   uuid primary key references public.clients (id) on delete cascade,
  notes       text not null default '',
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);

create trigger client_internal_notes_updated_at
  before update on public.client_internal_notes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- client_members: who can access which client.
--   A team user here  = assigned to work on this client.
--   A client user here = can log in and follow this client's work.
-- ---------------------------------------------------------------------------
create table public.client_members (
  client_id   uuid not null references public.clients (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  is_lead     boolean not null default false,  -- account manager for team users
  added_by    uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (client_id, user_id)
);

create index client_members_user_idx on public.client_members (user_id);

-- ---------------------------------------------------------------------------
-- activity_log: the timeline of updates for each client
-- ---------------------------------------------------------------------------
create table public.activity_log (
  id                 bigint generated always as identity primary key,
  client_id          uuid references public.clients (id) on delete cascade,
  actor_id           uuid references public.profiles (id) on delete set null,
  action             text not null,          -- e.g. client.created, member.added
  entity_type        text,
  entity_id          text,
  meta               jsonb not null default '{}'::jsonb,
  visible_to_client  boolean not null default true,
  created_at         timestamptz not null default now()
);

create index activity_log_client_idx on public.activity_log (client_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Authorization helpers.
-- SECURITY DEFINER so they can read profiles/client_members without
-- recursing into those tables' own RLS policies.
-- ---------------------------------------------------------------------------
create or replace function public.my_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.my_role() in ('admin', 'team'), false)
$$;

create or replace function public.is_client_member(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_members m
    join public.profiles p on p.id = m.user_id
    where m.client_id = p_client_id
      and m.user_id = auth.uid()
      and p.is_active
  )
$$;

-- Can read anything about this client (subject to visible_to_client rules).
create or replace function public.can_view_client(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or public.is_client_member(p_client_id)
$$;

-- Can change this client's work: admins, or team members assigned to it.
create or replace function public.can_edit_client(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or (public.my_role() = 'team' and public.is_client_member(p_client_id))
$$;

-- Do the current user and another user share at least one client?
create or replace function public.shares_client_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_members mine
    join public.client_members theirs on theirs.client_id = mine.client_id
    where mine.user_id = auth.uid()
      and theirs.user_id = p_user_id
  )
$$;

revoke all on function public.my_role() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_client_member(uuid) from public, anon;
revoke all on function public.can_view_client(uuid) from public, anon;
revoke all on function public.can_edit_client(uuid) from public, anon;
revoke all on function public.shares_client_with(uuid) from public, anon;
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_client_member(uuid) to authenticated;
grant execute on function public.can_view_client(uuid) to authenticated;
grant execute on function public.can_edit_client(uuid) to authenticated;
grant execute on function public.shares_client_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- New auth user -> profile.
-- The role is read ONLY from app_metadata, which only the service role can set.
-- user_metadata is user-editable and must never decide permissions.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  begin
    v_role := coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'client');
  exception when invalid_text_representation then
    v_role := 'client';
  end;

  insert into public.profiles (id, email, username, full_name, role, locale)
  values (
    new.id,
    new.email,
    nullif(new.raw_app_meta_data ->> 'username', ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    v_role,
    case when new.raw_user_meta_data ->> 'locale' = 'en' then 'en' else 'ar' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Supabase Auth inserts the user row first and writes app_metadata in a
-- follow-up UPDATE, so role / username / email are also synced on update.
-- Only the service role can change app_metadata, so this stays trusted.
create or replace function public.sync_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  if new.raw_app_meta_data ->> 'role' is distinct from old.raw_app_meta_data ->> 'role'
     and new.raw_app_meta_data ->> 'role' is not null then
    begin
      v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
      update public.profiles set role = v_role where id = new.id;
    exception when invalid_text_representation then
      null;
    end;
  end if;

  if new.raw_app_meta_data ->> 'username' is distinct from old.raw_app_meta_data ->> 'username' then
    update public.profiles
    set username = nullif(new.raw_app_meta_data ->> 'username', '')
    where id = new.id;
  end if;

  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_updated
  after update of raw_app_meta_data, email on auth.users
  for each row execute function public.sync_profile_from_auth();

-- Users may edit their own profile, but never their role, username, email or
-- active flag. Those are admin-only. The service role (no auth.uid()) and
-- admins bypass this check.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.username is distinct from old.username
     or new.email is distinct from old.email
     or new.is_active is distinct from old.is_active then
    raise exception 'not allowed to change role, username, email or status'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- ---------------------------------------------------------------------------
-- Automatic activity entries for client-level events
-- ---------------------------------------------------------------------------
create or replace function public.log_client_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta)
    values (new.id, auth.uid(), 'client.created', 'client', new.id::text,
            jsonb_build_object('name', new.name));
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta)
    values (new.id, auth.uid(), 'client.status_changed', 'client', new.id::text,
            jsonb_build_object('from', old.status, 'to', new.status));
  elsif tg_op = 'UPDATE' then
    insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
    values (new.id, auth.uid(), 'client.updated', 'client', new.id::text, '{}'::jsonb, false);
  end if;
  return new;
end;
$$;

create trigger clients_activity
  after insert or update on public.clients
  for each row execute function public.log_client_change();

create or replace function public.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row  public.client_members;
  v_role public.app_role;
  v_name text;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  select role, full_name into v_role, v_name from public.profiles where id = v_row.user_id;

  -- When a whole client is deleted, its members cascade; nothing to log.
  if tg_op = 'DELETE' and not exists (select 1 from public.clients where id = v_row.client_id) then
    return old;
  end if;

  insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
  values (
    v_row.client_id,
    auth.uid(),
    case when tg_op = 'DELETE' then 'member.removed' else 'member.added' end,
    'member',
    v_row.user_id::text,
    jsonb_build_object('name', v_name, 'role', v_role),
    coalesce(v_role <> 'client', false)  -- team changes are shown to the client
  );
  return v_row;
end;
$$;

create trigger client_members_activity
  after insert or delete on public.client_members
  for each row execute function public.log_member_change();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles              enable row level security;
alter table public.clients               enable row level security;
alter table public.client_internal_notes enable row level security;
alter table public.client_members        enable row level security;
alter table public.activity_log          enable row level security;

-- profiles
create policy "profiles: read self, staff read all, clients read their team"
  on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff() or public.shares_client_with(id));

create policy "profiles: update self"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "profiles: admin update any"
  on public.profiles for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Profiles are created by the auth trigger and removed with the auth user,
-- so there are no insert/delete policies for end users.

-- clients
create policy "clients: read if member or admin"
  on public.clients for select to authenticated
  using (public.can_view_client(id));

create policy "clients: admin insert"
  on public.clients for insert to authenticated
  with check (public.is_admin());

create policy "clients: assigned staff update"
  on public.clients for update to authenticated
  using (public.can_edit_client(id))
  with check (public.can_edit_client(id));

create policy "clients: admin delete"
  on public.clients for delete to authenticated
  using (public.is_admin());

-- client_internal_notes (staff only)
create policy "internal notes: assigned staff read"
  on public.client_internal_notes for select to authenticated
  using (public.can_edit_client(client_id));

create policy "internal notes: assigned staff insert"
  on public.client_internal_notes for insert to authenticated
  with check (public.can_edit_client(client_id));

create policy "internal notes: assigned staff update"
  on public.client_internal_notes for update to authenticated
  using (public.can_edit_client(client_id))
  with check (public.can_edit_client(client_id));

-- client_members
create policy "members: read if can view client"
  on public.client_members for select to authenticated
  using (public.can_view_client(client_id));

create policy "members: admin insert"
  on public.client_members for insert to authenticated
  with check (public.is_admin());

create policy "members: admin update"
  on public.client_members for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "members: admin delete"
  on public.client_members for delete to authenticated
  using (public.is_admin());

-- activity_log
create policy "activity: staff read assigned, clients read visible"
  on public.activity_log for select to authenticated
  using (
    public.can_edit_client(client_id)
    or (visible_to_client and public.is_client_member(client_id))
  );

create policy "activity: assigned staff insert as self"
  on public.activity_log for insert to authenticated
  with check (public.can_edit_client(client_id) and actor_id = auth.uid());

create policy "activity: admin delete"
  on public.activity_log for delete to authenticated
  using (public.is_admin());

-- Nothing in this schema is for anonymous visitors.
revoke all on public.profiles, public.clients, public.client_internal_notes,
              public.client_members, public.activity_log from anon;
