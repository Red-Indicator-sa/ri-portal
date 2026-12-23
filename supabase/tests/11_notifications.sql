\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@ri.test', '{"role":"admin"}',  '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',   '{"full_name":"Team One"}'),
  ('00000000-0000-0000-0000-00000000000c', 'team2@ri.test', '{"role":"team"}',   '{"full_name":"Team Two"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client"}', '{"full_name":"Acme User"}'),
  ('00000000-0000-0000-0000-00000000000e', 'beta@ri.test',  '{"role":"client"}', '{"full_name":"Beta User"}');
insert into public.clients (id, name) values ('10000000-0000-0000-0000-000000000001', 'Acme'), ('10000000-0000-0000-0000-000000000002', 'Beta');
insert into public.client_members (client_id, user_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e');
delete from public.notifications;
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
create or replace function pg_temp.n(u text) returns bigint language sql as $$ select count(*) from public.notifications where user_id = u::uuid $$;

set session authorization authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
insert into public.client_requests (client_id, kind, title, created_by) values ('10000000-0000-0000-0000-000000000001', 'other', 'Hi', auth.uid());
reset session authorization;
select pg_temp.check(pg_temp.n('00000000-0000-0000-0000-00000000000b') = 1, 'assigned staff is notified of a client request');
select pg_temp.check(pg_temp.n('00000000-0000-0000-0000-00000000000c') = 0, 'unassigned staff is not notified');
select pg_temp.check(pg_temp.n('00000000-0000-0000-0000-00000000000a') = 0, 'admin not notified when someone is assigned');
select pg_temp.check(pg_temp.n('00000000-0000-0000-0000-00000000000d') = 0, 'nobody is notified of their own action');
select pg_temp.check(pg_temp.n('00000000-0000-0000-0000-00000000000e') = 0, 'other clients are not notified');

insert into public.activity_log (client_id, action, meta, visible_to_client) values ('10000000-0000-0000-0000-000000000001', 'notes.updated', '{}', false);
select pg_temp.check(pg_temp.n('00000000-0000-0000-0000-00000000000d') = 0, 'clients do not get internal entries');
insert into public.activity_log (client_id, action, meta, visible_to_client) values ('10000000-0000-0000-0000-000000000002', 'file.uploaded', '{"title":"x"}', true);
select pg_temp.check(pg_temp.n('00000000-0000-0000-0000-00000000000a') = 1, 'admins cover clients with no assigned staff');

set session authorization authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select count(*) from public.notifications) = 2, 'users only see their own notifications');
select public.mark_notifications_read();
select pg_temp.check(not exists (select 1 from public.notifications where read_at is null), 'mark all read');
reset session authorization;
select pg_temp.check((select count(*) from public.notifications where read_at is null and user_id = '00000000-0000-0000-0000-00000000000a') = 1, 'marking read only touches your own');
select 'ALL NOTIFICATION TESTS PASSED';
