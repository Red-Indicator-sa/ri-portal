-- Client uploads. Run after 00_supabase_stub.sql and all migrations.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',  '{"full_name":"Team One"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client"}', '{"full_name":"Acme User"}'),
  ('00000000-0000-0000-0000-00000000000f', 'acme2@ri.test', '{"role":"client"}', '{"full_name":"Acme Two"}'),
  ('00000000-0000-0000-0000-00000000000e', 'beta@ri.test',  '{"role":"client"}', '{"full_name":"Beta User"}');
insert into public.clients (id, name) values ('10000000-0000-0000-0000-000000000001', 'Acme'), ('10000000-0000-0000-0000-000000000002', 'Beta');
insert into public.client_members (client_id, user_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000f'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e');
insert into public.client_files (id, client_id, name, storage_path, mime_type, size_bytes, category, visible_to_client, uploaded_by) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'deliverable.pdf', '10000000-0000-0000-0000-000000000001/files/a.pdf', 'application/pdf', 1, 'deliverable', true, '00000000-0000-0000-0000-00000000000b');

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
create or replace function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false;
exception when insufficient_privilege or check_violation then return true; end $$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
insert into client_files (client_id, name, storage_path, mime_type, size_bytes, category, visible_to_client, uploaded_by, uploaded_by_client)
values ('10000000-0000-0000-0000-000000000001', 'logo.png', '10000000-0000-0000-0000-000000000001/files/logo.png', 'image/png', 5, 'brand', true, auth.uid(), true);
select pg_temp.check((select count(*) from client_files where uploaded_by_client) = 1, 'client uploads a brand file');
select pg_temp.check(pg_temp.refused($$insert into client_files (client_id, name, storage_path, mime_type, size_bytes, category, visible_to_client, uploaded_by, uploaded_by_client) values ('10000000-0000-0000-0000-000000000002', 'x', '10000000-0000-0000-0000-000000000002/files/x', 'text/plain', 1, 'brand', true, auth.uid(), true)$$), 'client cannot upload to another client');
select pg_temp.check(pg_temp.refused($$insert into client_files (client_id, name, storage_path, mime_type, size_bytes, category, visible_to_client, uploaded_by, uploaded_by_client) values ('10000000-0000-0000-0000-000000000001', 'x', '10000000-0000-0000-0000-000000000001/files/x', 'text/plain', 1, 'brand', false, auth.uid(), true)$$), 'client cannot upload hidden files');
select pg_temp.check(pg_temp.refused($$insert into client_files (client_id, name, storage_path, mime_type, size_bytes, category, visible_to_client, uploaded_by, uploaded_by_client) values ('10000000-0000-0000-0000-000000000001', 'x', '10000000-0000-0000-0000-000000000001/files/x', 'text/plain', 1, 'deliverable', true, auth.uid(), false)$$), 'client uploads are always marked as theirs');
select pg_temp.check(pg_temp.refused($$insert into client_files (client_id, name, storage_path, mime_type, size_bytes, category, visible_to_client, uploaded_by, uploaded_by_client) values ('10000000-0000-0000-0000-000000000001', 'x', '10000000-0000-0000-0000-000000000001/files/x', 'text/plain', 1, 'brand', true, '00000000-0000-0000-0000-00000000000f', true)$$), 'client cannot upload as someone else');
delete from client_files where id = '30000000-0000-0000-0000-000000000001';
update client_files set name = 'hacked' where id = '30000000-0000-0000-0000-000000000001';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000f';
delete from client_files where name = 'logo.png';
select pg_temp.check((select count(*) from client_files) = 2, 'clients cannot delete or change the agency''s files or each other''s');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
delete from client_files where name = 'logo.png';
select pg_temp.check((select count(*) from client_files) = 1 and (select name from client_files) = 'deliverable.pdf', 'client deletes own upload only');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check(exists (select 1 from activity_log where action = 'file.uploaded' and actor_id = '00000000-0000-0000-0000-00000000000d'), 'team sees the client upload in activity');
reset role;
select 'ALL CLIENT UPLOAD TESTS PASSED';
