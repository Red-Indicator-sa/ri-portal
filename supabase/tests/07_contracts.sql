-- Contracts. Run after 00_supabase_stub.sql and all migrations.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@ri.test', '{"role":"admin"}',  '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',   '{"full_name":"Team One"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client"}', '{"full_name":"Acme User"}'),
  ('00000000-0000-0000-0000-00000000000e', 'beta@ri.test',  '{"role":"client"}', '{"full_name":"Beta User"}');
update public.profiles set is_owner = true where id = '00000000-0000-0000-0000-00000000000a';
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
exception when insufficient_privilege or check_violation then return true; end $$;

set session authorization authenticated;
-- Assigned staff stores the contract.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into public.client_contracts (id, client_id, title, storage_path, file_name, mime_type, size_bytes, sha256, uploaded_by)
values ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Retainer 2027',
        '10000000-0000-0000-0000-000000000001/contracts/a.pdf', 'a.pdf', 'application/pdf', 10, repeat('a', 64), auth.uid());
select pg_temp.check(true, 'assigned staff stores a contract');
select pg_temp.check(pg_temp.refused($q$update public.client_contracts set title = 'changed' where id = '50000000-0000-0000-0000-000000000001'$q$)
  or not exists (select 1 from public.client_contracts where title = 'changed'), 'nobody can edit a stored contract');
select pg_temp.check(pg_temp.refused($q$select public.acknowledge_contract('50000000-0000-0000-0000-000000000001')$q$), 'staff cannot acknowledge for the client');
delete from public.client_contracts where id = '50000000-0000-0000-0000-000000000001';
select pg_temp.check(exists (select 1 from public.client_contracts), 'staff cannot delete a contract');

-- Other clients see nothing; the client sees and acknowledges once.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select pg_temp.check(not exists (select 1 from public.client_contracts), 'other clients cannot see it');
select pg_temp.check(pg_temp.refused($q$select public.acknowledge_contract('50000000-0000-0000-0000-000000000001')$q$), 'other clients cannot acknowledge it');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check(exists (select 1 from public.client_contracts), 'the client sees the contract');
select pg_temp.check(pg_temp.refused($q$insert into public.client_contracts (client_id, title, storage_path, file_name, mime_type, size_bytes, sha256, uploaded_by)
  values ('10000000-0000-0000-0000-000000000001', 'x', 'p2', 'x.pdf', 'application/pdf', 1, repeat('b', 64), auth.uid())$q$), 'the client cannot add contracts');
select public.acknowledge_contract('50000000-0000-0000-0000-000000000001');
select pg_temp.check((select acknowledged_by from public.client_contracts) = auth.uid(), 'the client acknowledges it');
select pg_temp.check(pg_temp.refused($q$select public.acknowledge_contract('50000000-0000-0000-0000-000000000001')$q$), 'acknowledgement happens once');

-- Only an owner deletes, and everything is in the activity log.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
delete from public.client_contracts where id = '50000000-0000-0000-0000-000000000001';
select pg_temp.check(not exists (select 1 from public.client_contracts), 'an owner deletes it');
reset session authorization;
select pg_temp.check((select array_agg(action order by id) from public.activity_log where entity_type = 'contract')
  = array['contract.uploaded', 'contract.acknowledged', 'contract.deleted'], 'upload, acknowledgement and delete are logged');
select 'ALL CONTRACT TESTS PASSED';
