-- Client teammates and avatars. Run after 00_supabase_stub.sql and all migrations.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@ri.test', '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client"}', '{"full_name":"Acme"}'),
  ('00000000-0000-0000-0000-0000000000d1', 'm1@ri.test', '{"role":"client"}', '{"full_name":"M1"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'm2@ri.test', '{"role":"client"}', '{"full_name":"M2"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'm3@ri.test', '{"role":"client"}', '{"full_name":"M3"}'),
  ('00000000-0000-0000-0000-0000000000d4', 'm4@ri.test', '{"role":"client"}', '{"full_name":"M4"}');
insert into public.clients (id, name) values ('10000000-0000-0000-0000-000000000001', 'Acme');
insert into public.client_members (client_id, user_id, added_by) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000a');

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

insert into public.client_members (client_id, user_id, added_by) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000d'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000d');
select pg_temp.check(true, 'client adds 2 teammates');
do $$ begin
  insert into public.client_members (client_id, user_id, added_by) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d1');
  raise exception 'FAILED: third teammate added';
exception when check_violation then raise notice 'ok: a third teammate is refused, whoever invites'; end $$;
insert into public.client_members (client_id, user_id, added_by) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(true, 'the agency can still add more logins');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
update public.profiles set avatar_url = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' where id = auth.uid();
select pg_temp.check((select avatar_url from public.profiles where id = auth.uid()) like 'data:image/jpeg%', 'user sets own avatar');
do $$ begin
  update public.profiles set avatar_url = 'javascript:alert(1)' where id = auth.uid();
  raise exception 'FAILED: bad avatar accepted';
exception when check_violation then raise notice 'ok: unsafe avatar URLs are refused'; end $$;
reset role;
select 'ALL CLIENT TEAM TESTS PASSED';
