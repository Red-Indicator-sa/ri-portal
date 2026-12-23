\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',   '{"full_name":"Team One"}'),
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
values ('80000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'meeting', 'Monthly', now() + interval '3 days', auth.uid());
select pg_temp.check(pg_temp.refused($q$select public.reply_meeting('80000000-0000-0000-0000-000000000001', true)$q$), 'nothing to accept before a proposal');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check(pg_temp.refused($q$update public.client_requests set status = 'proposed', scheduled_at = null$q$), 'a proposal needs a time');
update public.client_requests set status = 'proposed', scheduled_at = now() + interval '5 days';
select pg_temp.check((select status::text from public.client_requests) = 'proposed', 'staff proposes another time');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select pg_temp.check(pg_temp.refused($q$select public.reply_meeting('80000000-0000-0000-0000-000000000001', true)$q$), 'other clients cannot answer');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check(pg_temp.refused($q$select public.reply_meeting('80000000-0000-0000-0000-000000000001', false, now() - interval '1 day')$q$), 'counter-proposal must be in the future');
select public.reply_meeting('80000000-0000-0000-0000-000000000001', false, now() + interval '6 days');
select pg_temp.check((select status::text = 'open' and scheduled_at is null from public.client_requests), 'client suggests another time, back to open');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
update public.client_requests set status = 'proposed', scheduled_at = now() + interval '7 days';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select public.reply_meeting('80000000-0000-0000-0000-000000000001', true);
select pg_temp.check((select status::text = 'accepted' and scheduled_at > now() from public.client_requests), 'client accepts the proposed time');
reset session authorization;
select pg_temp.check((select count(*) from public.activity_log where action = 'request.proposed') = 2, 'proposals are logged');
select 'ALL MEETING PROPOSAL TESTS PASSED';
