-- ============================================================================
-- Phase 2: content calendar, approvals, comments, and files.
--
-- Clients see posts once the agency sends them for review (never drafts), can
-- approve or request changes through review_post(), and can comment. Files are
-- shown to the client only when visible_to_client is set.
--
-- Media and files live in the private "client-media" storage bucket. The
-- browser never reads or writes the bucket with its own session: the server
-- checks access through these tables' RLS, then hands out short-lived signed
-- URLs. So the bucket has no storage policies at all.
-- ============================================================================

create type public.post_status as enum ('draft', 'pending_review', 'changes_requested', 'approved', 'published');
create type public.post_format as enum ('post', 'carousel', 'reel', 'story', 'video', 'article');

-- ---------------------------------------------------------------------------
-- content_posts
-- ---------------------------------------------------------------------------
create table public.content_posts (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 200),
  caption        text not null default '' check (char_length(caption) <= 5000),
  platforms      text[] not null default '{}',
  format         public.post_format not null default 'post',
  status         public.post_status not null default 'draft',
  scheduled_at   timestamptz,
  published_url  text check (published_url is null or published_url ~* '^https?://'),
  created_by     uuid references public.profiles (id) on delete set null,
  reviewed_by    uuid references public.profiles (id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint content_posts_platforms_valid check (
    platforms <@ array['instagram', 'facebook', 'tiktok', 'snapchat', 'x', 'linkedin', 'youtube', 'other']::text[]
  )
);

create index content_posts_client_idx on public.content_posts (client_id, scheduled_at);
create index content_posts_status_idx on public.content_posts (status);

create trigger content_posts_updated_at
  before update on public.content_posts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- content_media: images and videos attached to a post, in display order
-- ---------------------------------------------------------------------------
create table public.content_media (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references public.content_posts (id) on delete cascade,
  client_id     uuid not null references public.clients (id) on delete cascade,
  storage_path  text not null unique,
  file_name     text not null,
  mime_type     text not null,
  size_bytes    bigint not null check (size_bytes >= 0),
  position      int not null default 0,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  -- The object must sit under its own client's and post's folder.
  constraint content_media_path_matches check (
    storage_path like client_id::text || '/posts/' || post_id::text || '/%'
  )
);

create index content_media_post_idx on public.content_media (post_id, position);

-- ---------------------------------------------------------------------------
-- post_comments: the conversation on a post, including review decisions
-- ---------------------------------------------------------------------------
create table public.post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.content_posts (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null,
  body        text not null check (char_length(body) between 1 and 4000),
  decision    public.post_status check (decision is null or decision in ('approved', 'changes_requested')),
  created_at  timestamptz not null default now()
);

create index post_comments_post_idx on public.post_comments (post_id, created_at);

-- ---------------------------------------------------------------------------
-- client_files: deliverables and shared documents
-- ---------------------------------------------------------------------------
create table public.client_files (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid not null references public.clients (id) on delete cascade,
  name               text not null check (char_length(name) between 1 and 255),
  storage_path       text not null unique,
  mime_type          text not null,
  size_bytes         bigint not null check (size_bytes >= 0),
  category           text not null default 'deliverable'
                     check (category in ('deliverable', 'brand', 'report', 'contract', 'other')),
  visible_to_client  boolean not null default true,
  uploaded_by        uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  constraint client_files_path_matches check (storage_path like client_id::text || '/files/%')
);

create index client_files_client_idx on public.client_files (client_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
-- A post is visible to the client's assigned staff (and admins) always, and to
-- the client's own logins once it has left draft.
create or replace function public.can_view_post(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.content_posts p
    where p.id = p_post_id
      and (
        public.can_edit_client(p.client_id)
        or (p.status <> 'draft' and public.is_client_member(p.client_id))
      )
  )
$$;

revoke all on function public.can_view_post(uuid) from public, anon;
grant execute on function public.can_view_post(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Client review: the only way a client changes a post.
-- ---------------------------------------------------------------------------
create or replace function public.review_post(p_post_id uuid, p_decision public.post_status, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.content_posts;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;

  select * into v_post from public.content_posts where id = p_post_id for update;
  if not found or not public.is_client_member(v_post.client_id) or public.my_role() <> 'client' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_post.status not in ('pending_review', 'changes_requested', 'approved') then
    raise exception 'post is not awaiting review' using errcode = '22023';
  end if;
  if p_decision = 'changes_requested' and v_comment is null then
    raise exception 'a comment is required to request changes' using errcode = '22023';
  end if;

  update public.content_posts
     set status = p_decision, reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_post_id;

  insert into public.post_comments (post_id, author_id, body, decision)
  values (p_post_id, auth.uid(), coalesce(v_comment, '✓'), p_decision);
end;
$$;

revoke all on function public.review_post(uuid, public.post_status, text) from public, anon;
grant execute on function public.review_post(uuid, public.post_status, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Activity entries
-- ---------------------------------------------------------------------------
create or replace function public.log_post_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text;
begin
  if tg_op = 'INSERT' then
    insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
    values (new.client_id, auth.uid(), 'post.created', 'post', new.id::text,
            jsonb_build_object('title', new.title), false);
    return new;
  end if;

  if new.status is distinct from old.status then
    v_action := case new.status
      when 'pending_review'    then 'post.sent_for_review'
      when 'approved'          then 'post.approved'
      when 'changes_requested' then 'post.changes_requested'
      when 'published'         then 'post.published'
      else 'post.moved_to_draft'
    end;
    insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
    values (new.client_id, auth.uid(), v_action, 'post', new.id::text,
            jsonb_build_object('title', new.title), new.status <> 'draft');
  end if;
  return new;
end;
$$;

create trigger content_posts_activity
  after insert or update on public.content_posts
  for each row execute function public.log_post_change();

create or replace function public.log_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.content_posts;
begin
  -- Review decisions already produce a status entry.
  if new.decision is not null then
    return new;
  end if;
  select * into v_post from public.content_posts where id = new.post_id;
  insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
  values (v_post.client_id, auth.uid(), 'post.commented', 'post', v_post.id::text,
          jsonb_build_object('title', v_post.title), v_post.status <> 'draft');
  return new;
end;
$$;

create trigger post_comments_activity
  after insert on public.post_comments
  for each row execute function public.log_comment();

create or replace function public.log_file_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
  values (new.client_id, auth.uid(), 'file.uploaded', 'file', new.id::text,
          jsonb_build_object('title', new.name), new.visible_to_client);
  return new;
end;
$$;

create trigger client_files_activity
  after insert on public.client_files
  for each row execute function public.log_file_upload();

revoke execute on function public.log_post_change() from public, anon, authenticated;
revoke execute on function public.log_comment() from public, anon, authenticated;
revoke execute on function public.log_file_upload() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.content_posts enable row level security;
alter table public.content_media enable row level security;
alter table public.post_comments enable row level security;
alter table public.client_files  enable row level security;

-- content_posts: staff manage; clients read non-drafts. Clients change status
-- only through review_post().
create policy "posts: staff read all, clients read sent"
  on public.content_posts for select to authenticated
  using (
    public.can_edit_client(client_id)
    or (status <> 'draft' and public.is_client_member(client_id))
  );

create policy "posts: assigned staff insert"
  on public.content_posts for insert to authenticated
  with check (public.can_edit_client(client_id) and created_by = auth.uid());

create policy "posts: assigned staff update"
  on public.content_posts for update to authenticated
  using (public.can_edit_client(client_id))
  with check (public.can_edit_client(client_id));

create policy "posts: assigned staff delete"
  on public.content_posts for delete to authenticated
  using (public.can_edit_client(client_id));

-- content_media follows its post.
create policy "media: read with post"
  on public.content_media for select to authenticated
  using (public.can_view_post(post_id));

create policy "media: assigned staff insert"
  on public.content_media for insert to authenticated
  with check (
    public.can_edit_client(client_id)
    and exists (select 1 from public.content_posts p where p.id = post_id and p.client_id = content_media.client_id)
  );

create policy "media: assigned staff update"
  on public.content_media for update to authenticated
  using (public.can_edit_client(client_id))
  with check (public.can_edit_client(client_id));

create policy "media: assigned staff delete"
  on public.content_media for delete to authenticated
  using (public.can_edit_client(client_id));

-- post_comments: anyone who can see the post can read and add plain comments.
-- Decisions come only from review_post().
create policy "comments: read with post"
  on public.post_comments for select to authenticated
  using (public.can_view_post(post_id));

create policy "comments: add as self"
  on public.post_comments for insert to authenticated
  with check (author_id = auth.uid() and decision is null and public.can_view_post(post_id));

create policy "comments: author or admin delete"
  on public.post_comments for delete to authenticated
  using ((author_id = auth.uid() and decision is null) or public.is_admin());

-- client_files
create policy "files: staff read all, clients read shared"
  on public.client_files for select to authenticated
  using (
    public.can_edit_client(client_id)
    or (visible_to_client and public.is_client_member(client_id))
  );

create policy "files: assigned staff insert"
  on public.client_files for insert to authenticated
  with check (public.can_edit_client(client_id) and uploaded_by = auth.uid());

create policy "files: assigned staff update"
  on public.client_files for update to authenticated
  using (public.can_edit_client(client_id))
  with check (public.can_edit_client(client_id));

create policy "files: assigned staff delete"
  on public.client_files for delete to authenticated
  using (public.can_edit_client(client_id));

revoke all on public.content_posts, public.content_media, public.post_comments, public.client_files from anon;

-- ---------------------------------------------------------------------------
-- Private storage bucket (skipped where the storage schema is absent, e.g.
-- the plain-PostgreSQL test database).
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('client-media', 'client-media', false, 52428800)
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
  end if;
end;
$$;
