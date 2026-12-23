-- Content, approvals, comments and files. Run after 00_supabase_stub.sql and all migrations.
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@ri.test', '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',  '{"full_name":"Team One"}'),
  ('00000000-0000-0000-0000-00000000000c', 'team2@ri.test', '{"role":"team"}',  '{"full_name":"Team Two"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client"}', '{"full_name":"Acme User"}'),
  ('00000000-0000-0000-0000-00000000000e', 'beta@ri.test',  '{"role":"client"}', '{"full_name":"Beta User"}');

insert into public.clients (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Acme'),
  ('10000000-0000-0000-0000-000000000002', 'Beta');

insert into public.client_members (client_id, user_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e');

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

-- Team member of Acme creates posts ---------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into content_posts (id, client_id, title, caption, platforms, created_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Draft post', 'secret draft', '{instagram}', auth.uid()),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Review post', 'please review', '{instagram,tiktok}', auth.uid());
select pg_temp.check((select count(*) from content_posts) = 2, 'team creates posts for assigned client');

insert into content_media (post_id, client_id, storage_path, file_name, mime_type, size_bytes) values
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000001/posts/20000000-0000-0000-0000-000000000002/a.jpg', 'a.jpg', 'image/jpeg', 10);
select pg_temp.check((select count(*) from content_media) = 1, 'team attaches media');

do $$ begin
  insert into public.content_media (post_id, client_id, storage_path, file_name, mime_type, size_bytes) values
    ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
     '10000000-0000-0000-0000-000000000002/posts/x/evil.jpg', 'evil.jpg', 'image/jpeg', 1);
  raise exception 'FAILED: media path outside its folder accepted';
exception when check_violation then raise notice 'ok: media path must match client and post';
end $$;

do $$ begin
  insert into public.content_posts (client_id, title, created_by)
  values ('10000000-0000-0000-0000-000000000002', 'not mine', auth.uid());
  raise exception 'FAILED: team created post for unassigned client';
exception when insufficient_privilege then raise notice 'ok: team cannot post for unassigned client';
end $$;

do $$ begin
  insert into public.content_posts (client_id, title, platforms, created_by)
  values ('10000000-0000-0000-0000-000000000001', 'bad platform', '{myspace}', auth.uid());
  raise exception 'FAILED: unknown platform accepted';
exception when check_violation then raise notice 'ok: unknown platform rejected';
end $$;

update content_posts set status = 'pending_review' where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.check(
  (select count(*) from activity_log where action = 'post.sent_for_review' and visible_to_client) = 1,
  'sending for review is logged for the client');
select pg_temp.check(
  (select count(*) from activity_log where action = 'post.created' and not visible_to_client) = 2,
  'post creation is internal');

-- Other team member sees nothing of Acme ------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select pg_temp.check((select count(*) from content_posts) = 0, 'unassigned team sees no posts');
select pg_temp.check((select count(*) from content_media) = 0, 'unassigned team sees no media');
update content_posts set title = 'hacked' where id = '20000000-0000-0000-0000-000000000002';
reset role;
select pg_temp.check((select title from content_posts where id = '20000000-0000-0000-0000-000000000002') = 'Review post', 'unassigned team cannot edit');
set role authenticated;

-- Acme client ------------------------------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check((select count(*) from content_posts) = 1, 'client sees only sent posts');
select pg_temp.check(not exists (select 1 from content_posts where status = 'draft'), 'client never sees drafts');
select pg_temp.check((select count(*) from content_media) = 1, 'client sees media of sent post');

update content_posts set status = 'approved' where id = '20000000-0000-0000-0000-000000000002';
update content_posts set caption = 'client edit' where id = '20000000-0000-0000-0000-000000000002';
reset role;
select pg_temp.check((select status from content_posts where id = '20000000-0000-0000-0000-000000000002') = 'pending_review', 'client cannot change status directly');
select pg_temp.check((select caption from content_posts where id = '20000000-0000-0000-0000-000000000002') = 'please review', 'client cannot edit caption');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';

do $$ begin
  perform public.review_post('20000000-0000-0000-0000-000000000001', 'approved');
  raise exception 'FAILED: client reviewed a draft';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: client cannot review a draft';
end $$;

do $$ begin
  perform public.review_post('20000000-0000-0000-0000-000000000002', 'changes_requested', '   ');
  raise exception 'FAILED: change request without comment';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: change request needs a comment';
end $$;

select public.review_post('20000000-0000-0000-0000-000000000002', 'changes_requested', 'Make the logo bigger');
select pg_temp.check((select status from content_posts where id = '20000000-0000-0000-0000-000000000002') = 'changes_requested', 'client requests changes');
select pg_temp.check((select count(*) from post_comments where decision = 'changes_requested') = 1, 'change request saved as comment');

insert into post_comments (post_id, author_id, body) values ('20000000-0000-0000-0000-000000000002', auth.uid(), 'Also the colors');
select pg_temp.check((select count(*) from post_comments) = 2, 'client can comment on sent post');

do $$ begin
  insert into public.post_comments (post_id, author_id, body) values ('20000000-0000-0000-0000-000000000001', auth.uid(), 'peek');
  raise exception 'FAILED: client commented on draft';
exception when insufficient_privilege then raise notice 'ok: client cannot comment on draft';
end $$;

do $$ begin
  insert into public.post_comments (post_id, author_id, body, decision) values ('20000000-0000-0000-0000-000000000002', auth.uid(), 'ok', 'approved');
  raise exception 'FAILED: client faked a decision comment';
exception when insufficient_privilege then raise notice 'ok: decisions only through review_post';
end $$;

do $$ begin
  insert into public.post_comments (post_id, author_id, body) values ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'spoof');
  raise exception 'FAILED: client commented as someone else';
exception when insufficient_privilege then raise notice 'ok: cannot comment as someone else';
end $$;

select public.review_post('20000000-0000-0000-0000-000000000002', 'approved');
select pg_temp.check((select status from content_posts where id = '20000000-0000-0000-0000-000000000002') = 'approved', 'client approves');
select pg_temp.check((select reviewed_by from content_posts where id = '20000000-0000-0000-0000-000000000002') = '00000000-0000-0000-0000-00000000000d', 'approval records the reviewer');

-- Beta client sees nothing of Acme -----------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select pg_temp.check((select count(*) from content_posts) = 0, 'other client sees no posts');
select pg_temp.check((select count(*) from post_comments) = 0, 'other client sees no comments');
do $$ begin
  perform public.review_post('20000000-0000-0000-0000-000000000002', 'changes_requested', 'sabotage');
  raise exception 'FAILED: other client reviewed';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: other client cannot review';
end $$;

-- Staff cannot use the client review path -------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  perform public.review_post('20000000-0000-0000-0000-000000000002', 'approved');
  raise exception 'FAILED: staff approved on behalf of client';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: staff cannot approve as client';
end $$;

-- Files ------------------------------------------------------------------------------------
insert into client_files (client_id, name, storage_path, mime_type, size_bytes, visible_to_client, uploaded_by) values
  ('10000000-0000-0000-0000-000000000001', 'Brand guide.pdf', '10000000-0000-0000-0000-000000000001/files/a.pdf', 'application/pdf', 100, true, auth.uid()),
  ('10000000-0000-0000-0000-000000000001', 'Internal costs.xlsx', '10000000-0000-0000-0000-000000000001/files/b.xlsx', 'application/vnd.ms-excel', 100, false, auth.uid());
select pg_temp.check((select count(*) from client_files) = 2, 'team uploads files');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check((select count(*) from client_files) = 1, 'client sees shared files only');
select pg_temp.check((select name from client_files) = 'Brand guide.pdf', 'client sees the shared file');
select pg_temp.check((select count(*) from activity_log where action = 'file.uploaded') = 1, 'client sees only shared-file activity');
do $$ begin
  insert into public.client_files (client_id, name, storage_path, mime_type, size_bytes, uploaded_by)
  values ('10000000-0000-0000-0000-000000000001', 'x', '10000000-0000-0000-0000-000000000001/files/x', 'text/plain', 1, auth.uid());
  raise exception 'FAILED: client uploaded a file';
exception when insufficient_privilege then raise notice 'ok: client cannot upload files';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select pg_temp.check((select count(*) from client_files) = 0, 'other client sees no files');

-- Admin sees everything; deleting a post removes its media and comments -----------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select count(*) from content_posts) = 2, 'admin sees all posts, drafts included');
delete from content_posts where id = '20000000-0000-0000-0000-000000000002';
reset role;
select pg_temp.check((select count(*) from content_media) = 0 and (select count(*) from post_comments) = 0, 'post delete cascades');

select 'ALL CONTENT TESTS PASSED' as result;
