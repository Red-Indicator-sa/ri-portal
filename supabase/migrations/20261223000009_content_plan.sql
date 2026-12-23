-- Monthly content plan: a sheet of ideas the client reviews before anything is
-- produced. An approved idea becomes a post (production, then the usual design
-- review); once the client approves the finished post it sits on the calendar.

create type public.plan_item_status as enum ('draft', 'pending_review', 'changes_requested', 'approved');

create table public.content_plan_items (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references public.clients (id) on delete cascade,
  month           date not null check (extract(day from month) = 1),
  planned_on      date,
  platforms       text[] not null default '{}',
  format          public.post_format not null default 'post',
  title           text not null check (char_length(btrim(title)) between 1 and 300),
  details         text not null default '' check (char_length(details) <= 5000),
  reference_url   text check (reference_url is null or (reference_url ~* '^https?://' and char_length(reference_url) <= 2048)),
  position        int not null default 0,
  status          public.plan_item_status not null default 'draft',
  client_comment  text check (char_length(client_comment) <= 2000),
  reviewed_by     uuid references public.profiles (id) on delete set null,
  reviewed_at     timestamptz,
  post_id         uuid unique references public.content_posts (id) on delete set null,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint content_plan_items_platforms_valid check (
    platforms <@ array['instagram', 'facebook', 'tiktok', 'snapchat', 'x', 'linkedin', 'youtube', 'other']::text[]
  ),
  constraint content_plan_items_in_month check (planned_on is null or date_trunc('month', planned_on)::date = month),
  constraint content_plan_items_post_needs_approval check (post_id is null or status = 'approved')
);

create index content_plan_items_month_idx on public.content_plan_items (client_id, month, planned_on, position);

create trigger content_plan_items_updated_at
  before update on public.content_plan_items
  for each row execute function public.set_updated_at();

-- Staff may not rewrite an idea once production started, nor fake a client review.
create or replace function public.guard_plan_items()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_db_session() or current_setting('ri.plan_review', true) = 'on' then
    return new;
  end if;
  if old.post_id is not null and (new.title, new.details, new.planned_on, new.platforms, new.format, new.status)
       is distinct from (old.title, old.details, old.planned_on, old.platforms, old.format, old.status) then
    raise exception 'this idea is already in production' using errcode = '42501';
  end if;
  -- Changing what the client reviewed sends the idea back to draft.
  if (new.title, new.details, new.planned_on, new.platforms, new.format, new.reference_url)
       is distinct from (old.title, old.details, old.planned_on, old.platforms, old.format, old.reference_url)
     and old.status <> 'draft' and new.status <> 'draft' then
    raise exception 'an edited idea goes back to draft' using errcode = '42501';
  end if;
  if new.status = 'approved' and old.status is distinct from 'approved' then
    raise exception 'only the client approves ideas' using errcode = '42501';
  end if;
  if new.status = 'changes_requested' and old.status is distinct from 'changes_requested' then
    raise exception 'only the client requests changes' using errcode = '42501';
  end if;
  if (new.reviewed_by, new.reviewed_at, new.client_comment) is distinct from (old.reviewed_by, old.reviewed_at, old.client_comment)
     and new.status <> 'draft' then
    raise exception 'review fields are set by the client' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger content_plan_items_guard
  before update on public.content_plan_items
  for each row execute function public.guard_plan_items();

-- The client's review of one idea.
create or replace function public.review_plan_item(p_item_id uuid, p_decision public.plan_item_status, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.content_plan_items;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  select * into v_item from public.content_plan_items where id = p_item_id for update;
  if not found or public.my_role() is distinct from 'client' or not public.is_client_member(v_item.client_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_item.status = 'draft' or v_item.post_id is not null then
    raise exception 'idea is not awaiting review' using errcode = '22023';
  end if;
  if p_decision = 'changes_requested' and v_comment is null then
    raise exception 'a comment is required to request changes' using errcode = '22023';
  end if;
  perform set_config('ri.plan_review', 'on', true);
  update public.content_plan_items
     set status = p_decision, client_comment = v_comment, reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_item_id;
  perform set_config('ri.plan_review', 'off', true);

  insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
  values (v_item.client_id, auth.uid(),
          case p_decision when 'approved' then 'plan.idea_approved' else 'plan.idea_changes' end,
          'plan_item', v_item.id::text, jsonb_build_object('title', v_item.title), true);
end;
$$;

revoke all on function public.review_plan_item(uuid, public.plan_item_status, text) from public, anon;
grant execute on function public.review_plan_item(uuid, public.plan_item_status, text) to authenticated;
revoke execute on function public.guard_plan_items() from public, anon, authenticated;

alter table public.content_plan_items enable row level security;

create policy "plan: staff all, clients once sent"
  on public.content_plan_items for select to authenticated
  using (public.can_edit_client(client_id) or (status <> 'draft' and public.is_client_member(client_id)));

create policy "plan: assigned staff add"
  on public.content_plan_items for insert to authenticated
  with check (public.can_edit_client(client_id) and status = 'draft' and post_id is null and reviewed_by is null);

create policy "plan: assigned staff edit"
  on public.content_plan_items for update to authenticated
  using (public.can_edit_client(client_id))
  with check (public.can_edit_client(client_id));

create policy "plan: assigned staff delete"
  on public.content_plan_items for delete to authenticated
  using (public.can_edit_client(client_id) and post_id is null);

grant select, insert, update, delete on public.content_plan_items to authenticated;
