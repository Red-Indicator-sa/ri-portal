-- Content plan. Run after 00_supabase_stub.sql and all migrations.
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
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into public.content_plan_items (id, client_id, month, planned_on, title, created_by) values
  ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '2027-01-01', '2027-01-05', 'Idea A', auth.uid()),
  ('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '2027-01-01', '2027-01-09', 'Idea B', auth.uid());
select pg_temp.check(pg_temp.refused($q$insert into public.content_plan_items (client_id, month, planned_on, title) values ('10000000-0000-0000-0000-000000000001', '2027-01-01', '2027-02-03', 'x')$q$), 'a planned date must be in the plan month');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check(not exists (select 1 from public.content_plan_items), 'client does not see draft ideas');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check(not exists (select 1 from public.content_plan_items), 'unassigned staff sees nothing');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
update public.content_plan_items set status = 'pending_review';
select pg_temp.check(pg_temp.refused($q$update public.content_plan_items set status = 'approved' where id = '60000000-0000-0000-0000-000000000001'$q$), 'staff cannot approve for the client');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select pg_temp.check(not exists (select 1 from public.content_plan_items), 'other clients see nothing');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check((select count(*) from public.content_plan_items) = 2, 'client sees sent ideas');
update public.content_plan_items set title = 'hacked';
select pg_temp.check(not exists (select 1 from public.content_plan_items where title = 'hacked'), 'client cannot edit ideas directly');
select public.review_plan_item('60000000-0000-0000-0000-000000000001', 'approved');
select pg_temp.check(pg_temp.refused($q$select public.review_plan_item('60000000-0000-0000-0000-000000000002', 'changes_requested', '')$q$), 'changes need a comment');
select public.review_plan_item('60000000-0000-0000-0000-000000000002', 'changes_requested', 'Make it a reel');
select pg_temp.check((select status from public.content_plan_items where id = '60000000-0000-0000-0000-000000000002') = 'changes_requested', 'client requests changes');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check(pg_temp.refused($q$update public.content_plan_items set title = 'sneaky' where id = '60000000-0000-0000-0000-000000000001'$q$), 'editing an approved idea without resetting is refused');
update public.content_plan_items set title = 'Idea B reel', format = 'reel', status = 'draft', client_comment = null, reviewed_by = null, reviewed_at = null
 where id = '60000000-0000-0000-0000-000000000002';
select pg_temp.check((select status from public.content_plan_items where id = '60000000-0000-0000-0000-000000000002') = 'draft', 'staff revises an idea back to draft');
insert into public.content_posts (id, client_id, title, created_by) values ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Idea A', auth.uid());
update public.content_plan_items set post_id = '70000000-0000-0000-0000-000000000001' where id = '60000000-0000-0000-0000-000000000001';
select pg_temp.check(pg_temp.refused($q$update public.content_plan_items set post_id = '70000000-0000-0000-0000-000000000001' where id = '60000000-0000-0000-0000-000000000002'$q$), 'only approved ideas go to production');
delete from public.content_plan_items where id = '60000000-0000-0000-0000-000000000001';
select pg_temp.check(exists (select 1 from public.content_plan_items where id = '60000000-0000-0000-0000-000000000001'), 'an idea in production cannot be deleted');
reset session authorization;
select pg_temp.check((select count(*) from public.activity_log where entity_type = 'plan_item') = 2, 'client decisions are logged');
select 'ALL CONTENT PLAN TESTS PASSED';
