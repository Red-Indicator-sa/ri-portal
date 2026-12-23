-- Client requests. Run after 00_supabase_stub.sql and all migrations.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',   '{"full_name":"Team One"}'),
  ('00000000-0000-0000-0000-00000000000c', 'team2@ri.test', '{"role":"team"}',   '{"full_name":"Team Two"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client"}', '{"full_name":"Acme User"}'),
  ('00000000-0000-0000-0000-00000000000e', 'beta@ri.test',  '{"role":"client"}', '{"full_name":"Beta User"}');
insert into public.clients (id, name) values ('10000000-0000-0000-0000-000000000001', 'Acme'), ('10000000-0000-0000-0000-000000000002', 'Beta');
insert into public.client_members (client_id, user_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e');

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
create or replace function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false;
exception when insufficient_privilege or check_violation or invalid_parameter_value then return true; end $$;

set session authorization authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
insert into public.client_requests (id, client_id, kind, title, preferred_at, created_by)
values ('80000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'meeting', 'Monthly meeting', now() + interval '3 days', auth.uid());
select pg_temp.check(true, 'client requests a meeting');
select pg_temp.check(pg_temp.refused($q$insert into public.client_requests (client_id, kind, title, status, created_by)
  values ('10000000-0000-0000-0000-000000000001', 'content', 'x', 'accepted', auth.uid())$q$), 'client cannot open an already accepted request');
select pg_temp.check(pg_temp.refused($q$insert into public.client_requests (client_id, kind, title, created_by)
  values ('10000000-0000-0000-0000-000000000002', 'content', 'x', auth.uid())$q$), 'client cannot open requests for another client');
update public.client_requests set status = 'accepted', scheduled_at = now();
select pg_temp.check((select status from public.client_requests) = 'open', 'client cannot accept their own request');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select pg_temp.check(not exists (select 1 from public.client_requests), 'other clients see nothing');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
update public.client_requests set status = 'declined';
select pg_temp.check(not exists (select 1 from public.client_requests), 'unassigned staff sees and changes nothing');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check(pg_temp.refused($q$update public.client_requests set status = 'accepted'$q$), 'an accepted meeting needs a time');
update public.client_requests set status = 'accepted', scheduled_at = now() + interval '4 days', meeting_url = 'https://meet.example.com/x', handled_by = auth.uid(), handled_at = now();
select pg_temp.check((select status from public.client_requests) = 'accepted', 'staff accepts with a time and link');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select public.cancel_request('80000000-0000-0000-0000-000000000001');
select pg_temp.check((select status from public.client_requests) = 'cancelled', 'client can cancel');
select pg_temp.check(pg_temp.refused($q$select public.cancel_request('80000000-0000-0000-0000-000000000001')$q$), 'a closed request stays closed');
reset session authorization;
select pg_temp.check((select array_agg(action order by id) from public.activity_log where entity_type = 'request')
  = array['request.created', 'request.accepted', 'request.cancelled'], 'request steps are logged');
select 'ALL REQUEST TESTS PASSED';
