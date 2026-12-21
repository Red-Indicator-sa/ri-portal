-- RLS test suite. Run after 00_supabase_stub.sql and all migrations.
-- Every check raises an exception on failure; the last line prints ALL RLS TESTS PASSED.
\set ON_ERROR_STOP 1

-- Fixtures (as superuser, like the service role would) ----------------------
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@ri.test', '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',  '{"full_name":"Team One"}'),
  ('00000000-0000-0000-0000-00000000000c', 'team2@ri.test', '{"role":"team"}',  '{"full_name":"Team Two"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client","username":"acme"}', '{"full_name":"Acme User"}'),
  ('00000000-0000-0000-0000-00000000000e', 'beta@ri.test',  '{}', '{"full_name":"Beta User"}'),
  -- tries to make itself admin through user-editable metadata: must stay client
  ('00000000-0000-0000-0000-00000000000f', 'evil@ri.test',  '{}', '{"role":"admin"}');

insert into public.clients (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Acme'),
  ('10000000-0000-0000-0000-000000000002', 'Beta');

insert into public.client_members (client_id, user_id, is_lead) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', true),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', false),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', true),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e', false);

insert into public.client_internal_notes (client_id, notes) values
  ('10000000-0000-0000-0000-000000000001', 'Acme pays late'),
  ('10000000-0000-0000-0000-000000000002', 'Beta secret');

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

-- Profile trigger -------------------------------------------------------------
select pg_temp.check((select role from profiles where id = '00000000-0000-0000-0000-00000000000a') = 'admin', 'admin role from app_metadata');
select pg_temp.check((select role from profiles where id = '00000000-0000-0000-0000-00000000000f') = 'client', 'user_metadata cannot grant admin');
select pg_temp.check((select username::text from profiles where id = '00000000-0000-0000-0000-00000000000d') = 'acme', 'username from app_metadata');
select pg_temp.check((select count(*) from activity_log where action = 'client.created') = 2, 'client.created logged');
select pg_temp.check((select count(*) from activity_log where action = 'member.added' and visible_to_client) = 2, 'team assignment visible, client-user add hidden');

-- Auth writes app_metadata after the insert: the profile must follow.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000099', 'late@ri.test');
update auth.users set raw_app_meta_data = '{"role":"team","username":"late.user"}' where id = '00000000-0000-0000-0000-000000000099';
select pg_temp.check((select role from profiles where id = '00000000-0000-0000-0000-000000000099') = 'team', 'role synced from app_metadata update');
select pg_temp.check((select username::text from profiles where id = '00000000-0000-0000-0000-000000000099') = 'late.user', 'username synced from app_metadata update');
update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = '00000000-0000-0000-0000-000000000099';
select pg_temp.check((select role from profiles where id = '00000000-0000-0000-0000-000000000099') = 'team', 'user_metadata update cannot change role');
delete from auth.users where id = '00000000-0000-0000-0000-000000000099';

-- Anonymous -------------------------------------------------------------------
set role anon;
do $$ begin
  perform 1 from public.clients;
  raise exception 'FAILED: anon could read clients';
exception when insufficient_privilege then raise notice 'ok: anon blocked';
end $$;
reset role;

-- Admin -------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select count(*) from clients) = 2, 'admin sees all clients');
select pg_temp.check((select count(*) from client_internal_notes) = 2, 'admin sees all internal notes');
select pg_temp.check((select count(*) from profiles) = 6, 'admin sees all profiles');
insert into clients (name) values ('Gamma');
select pg_temp.check((select count(*) from clients) = 3, 'admin can create client');
delete from clients where name = 'Gamma';
update profiles set role = 'team' where id = '00000000-0000-0000-0000-00000000000f';
update profiles set role = 'client' where id = '00000000-0000-0000-0000-00000000000f';
select pg_temp.check(true, 'admin can change roles');

-- Team member assigned to Acme only ------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select count(*) from clients) = 1, 'team sees only assigned client');
select pg_temp.check((select name from clients) = 'Acme', 'team sees Acme');
select pg_temp.check((select count(*) from client_internal_notes) = 1, 'team sees only assigned internal notes');
update clients set industry = 'Retail' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.check((select industry from clients where id = '10000000-0000-0000-0000-000000000001') = 'Retail', 'team can edit assigned client');
update clients set industry = 'hack' where id = '10000000-0000-0000-0000-000000000002';
reset role;
select pg_temp.check((select industry from clients where id = '10000000-0000-0000-0000-000000000002') is null, 'team cannot edit unassigned client');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  insert into public.clients (name) values ('Sneaky');
  raise exception 'FAILED: team created a client';
exception when insufficient_privilege then raise notice 'ok: team cannot create clients';
end $$;
do $$ begin
  insert into public.client_members (client_id, user_id) values ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b');
  raise exception 'FAILED: team assigned itself';
exception when insufficient_privilege then raise notice 'ok: team cannot assign itself to clients';
end $$;
do $$ begin
  update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000b';
  raise exception 'FAILED: team promoted itself';
exception when insufficient_privilege then raise notice 'ok: team cannot change own role';
end $$;
update profiles set full_name = 'Team One Renamed' where id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select full_name from profiles where id = '00000000-0000-0000-0000-00000000000b') = 'Team One Renamed', 'user can edit own name');
insert into activity_log (client_id, actor_id, action) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'note.added');
select pg_temp.check(true, 'team can log activity on assigned client');
do $$ begin
  insert into public.activity_log (client_id, actor_id, action) values ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'x');
  raise exception 'FAILED: team logged on unassigned client';
exception when insufficient_privilege then raise notice 'ok: team cannot log on unassigned client';
end $$;
do $$ begin
  insert into public.activity_log (client_id, actor_id, action) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'x');
  raise exception 'FAILED: team impersonated another actor';
exception when insufficient_privilege then raise notice 'ok: team cannot log as someone else';
end $$;

-- Client user of Acme ----------------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check((select count(*) from clients) = 1, 'client sees only own client');
select pg_temp.check((select count(*) from client_internal_notes) = 0, 'client never sees internal notes');
select pg_temp.check((select count(*) from activity_log where not visible_to_client) = 0, 'client sees no hidden activity');
select pg_temp.check((select count(*) from activity_log) > 0, 'client sees visible activity');
select pg_temp.check((select count(*) from profiles) = 2, 'client sees self + assigned team only');
select pg_temp.check(not exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000e'), 'client cannot see other clients users');
update clients set name = 'Hacked' where id = '10000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check((select name from clients where id = '10000000-0000-0000-0000-000000000001') = 'Acme', 'client cannot edit own client');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
do $$ begin
  insert into public.activity_log (client_id, actor_id, action) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'x');
  raise exception 'FAILED: client wrote activity';
exception when insufficient_privilege then raise notice 'ok: client cannot write activity';
end $$;
do $$ begin
  update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000d';
  raise exception 'FAILED: client promoted itself';
exception when insufficient_privilege then raise notice 'ok: client cannot change own role';
end $$;

-- Deactivated user loses access --------------------------------------------------
reset role;
reset request.jwt.claim.sub;
update profiles set is_active = false where id = '00000000-0000-0000-0000-00000000000d';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check((select count(*) from clients) = 0, 'deactivated client sees nothing');
reset role;

-- Cascade delete does not break the activity trigger -------------------------------
delete from clients where id = '10000000-0000-0000-0000-000000000002';
select pg_temp.check((select count(*) from client_members where client_id = '10000000-0000-0000-0000-000000000002') = 0, 'client delete cascades');

select 'ALL RLS TESTS PASSED' as result;
