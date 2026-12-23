-- Owner protection. Runs as several database sessions, like the real API does:
-- supabase_auth_admin (Supabase Auth) and authenticator (PostgREST).
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner1@ri.test', '{"role":"admin"}', '{"full_name":"Owner One"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'owner2@ri.test', '{"role":"admin"}', '{"full_name":"Owner Two"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'team@ri.test',   '{"role":"team"}',  '{"full_name":"Team"}');
update public.profiles set is_owner = true where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2');

create function public._t_check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
-- Returns true if the statement is refused.
create function public._t_refused(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when insufficient_privilege then
  -- Only count refusals from the owner rules, not missing grants.
  if sqlerrm ~ 'owner|admins' then return true; end if;
  raise;
end $$;
grant execute on function public._t_check(boolean, text), public._t_refused(text) to public;
grant usage on schema auth, public to supabase_auth_admin;
grant all on auth.users to supabase_auth_admin;
grant select on public.profiles to supabase_auth_admin;

-- Supabase Auth (admin API) -------------------------------------------------------
\connect - supabase_auth_admin
select public._t_check(public._t_refused($$delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1'$$), 'auth API cannot delete an owner');
select public._t_check(public._t_refused($$update auth.users set banned_until = now() + interval '100 years' where id = '00000000-0000-0000-0000-0000000000a2'$$), 'auth API cannot ban an owner');
select public._t_check(public._t_refused($$update auth.users set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000a1'$$), 'auth API cannot soft-delete an owner');
select public._t_check(public._t_refused($$update auth.users set raw_app_meta_data = '{"role":"team"}' where id = '00000000-0000-0000-0000-0000000000a1'$$), 'auth API cannot demote an owner');
select public._t_check(public._t_refused($$update auth.users set raw_app_meta_data = '{"role":"admin"}' where id = '00000000-0000-0000-0000-0000000000b1'$$), 'auth API cannot make a new admin');
select public._t_check(public._t_refused($$insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-0000000000c1', 'x@ri.test', '{"role":"admin"}')$$), 'auth API cannot create an admin');
update auth.users set last_sign_in_at = now() where id = '00000000-0000-0000-0000-0000000000a1';
select public._t_check(true, 'owners can still sign in');
update auth.users set banned_until = now() + interval '100 years' where id = '00000000-0000-0000-0000-0000000000b1';
delete from auth.users where id = '00000000-0000-0000-0000-0000000000b1';
select public._t_check(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'non-owners can still be disabled and deleted');

-- PostgREST with the secret key ---------------------------------------------------
\connect - authenticator
set role service_role;
select public._t_check(public._t_refused($$update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000000a1'$$), 'API cannot disable an owner');
select public._t_check(public._t_refused($$update public.profiles set is_owner = false where id = '00000000-0000-0000-0000-0000000000a2'$$), 'API cannot remove owner status');
select public._t_check(public._t_refused($$delete from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'$$), 'API cannot delete an owner profile');
update public.profiles set full_name = 'Owner Renamed' where id = '00000000-0000-0000-0000-0000000000a1';
select public._t_check(true, 'owners can still edit their name');

\connect - postgres
select public._t_check((select count(*) from public.profiles where is_owner and is_active and role = 'admin') = 2, 'both owners intact');
select 'ALL OWNER TESTS PASSED';
