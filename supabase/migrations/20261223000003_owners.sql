-- Owners: the agency's partners. Only owners may hold the admin role, and no
-- one using the app or the Auth admin API can demote, disable, ban or delete
-- an owner. Changing who is an owner needs a direct database session
-- (Supabase SQL editor), never an API key.

alter table public.profiles add column is_owner boolean not null default false;

-- True only for a direct database session, not for requests that arrive
-- through PostgREST (authenticator) or Supabase Auth (supabase_auth_admin),
-- whatever key they use. SECURITY DEFINER functions change current_user but
-- not session_user, so a trigger cannot be used to get around this.
create or replace function public.is_db_session()
returns boolean
language sql
stable
set search_path = ''
as $$
  select session_user not in ('authenticator', 'supabase_auth_admin', 'anon', 'authenticated', 'service_role');
$$;

create or replace function public.protect_owners()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_db_session() then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.is_owner then
      raise exception 'owners cannot be deleted' using errcode = '42501';
    end if;
    return old;
  end if;
  if new.is_owner is distinct from old.is_owner then
    raise exception 'owners can only be changed from the database' using errcode = '42501';
  end if;
  if old.is_owner and (new.role is distinct from old.role or not new.is_active) then
    raise exception 'owners cannot be demoted or disabled' using errcode = '42501';
  end if;
  if new.role = 'admin' and old.role is distinct from 'admin' and not new.is_owner then
    raise exception 'only owners can be admins' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_owners
  before update or delete on public.profiles
  for each row execute function public.protect_owners();

create or replace function public.protect_owner_inserts()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_db_session() then
    return new;
  end if;
  if new.is_owner or new.role = 'admin' then
    raise exception 'only owners can be admins' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_owner_inserts
  before insert on public.profiles
  for each row execute function public.protect_owner_inserts();

-- Auth side: block deleting, soft-deleting or banning an owner.
create or replace function public.protect_owner_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner boolean;
begin
  if public.is_db_session() then
    return coalesce(new, old);
  end if;
  select is_owner into v_owner from public.profiles where id = old.id;
  if coalesce(v_owner, false) then
    if tg_op = 'DELETE'
       or new.deleted_at is not null
       or (new.banned_until is not null and new.banned_until > now()) then
      raise exception 'owner accounts cannot be deleted or disabled' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger on_auth_user_protect_owner
  before update or delete on auth.users
  for each row execute function public.protect_owner_accounts();

revoke execute on function public.protect_owners() from public, anon, authenticated;
revoke execute on function public.protect_owner_inserts() from public, anon, authenticated;
revoke execute on function public.protect_owner_accounts() from public, anon, authenticated;
