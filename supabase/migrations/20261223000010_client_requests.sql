-- Client requests: content ideas, meetings, and anything else the client wants
-- to ask or comment on. The client opens a request; the agency accepts (for a
-- meeting, with the confirmed time and link), declines, or marks it done.

create type public.request_kind as enum ('content', 'meeting', 'other');
create type public.request_status as enum ('open', 'accepted', 'declined', 'done', 'cancelled');

create table public.client_requests (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id) on delete cascade,
  kind           public.request_kind not null,
  title          text not null check (char_length(btrim(title)) between 1 and 200),
  details        text not null default '' check (char_length(details) <= 4000),
  preferred_at   timestamptz,
  alternative_at timestamptz,
  meeting_mode   text check (meeting_mode in ('online', 'in_person')),
  status         public.request_status not null default 'open',
  scheduled_at   timestamptz,
  meeting_url    text check (meeting_url is null or (meeting_url ~* '^https://' and char_length(meeting_url) <= 2048)),
  response       text check (char_length(response) <= 2000),
  plan_item_id   uuid references public.content_plan_items (id) on delete set null,
  created_by     uuid references public.profiles (id) on delete set null,
  handled_by     uuid references public.profiles (id) on delete set null,
  handled_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint client_requests_meeting_time check (kind <> 'meeting' or status <> 'accepted' or scheduled_at is not null)
);

create index client_requests_client_idx on public.client_requests (client_id, created_at desc);
create index client_requests_open_idx on public.client_requests (status) where status = 'open';

create trigger client_requests_updated_at
  before update on public.client_requests
  for each row execute function public.set_updated_at();

-- The client cancels their own open request.
create or replace function public.cancel_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.client_requests;
begin
  select * into v_req from public.client_requests where id = p_request_id for update;
  if not found or public.my_role() is distinct from 'client' or not public.is_client_member(v_req.client_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_req.status not in ('open', 'accepted') then
    raise exception 'request is closed' using errcode = '22023';
  end if;
  update public.client_requests set status = 'cancelled', handled_by = auth.uid(), handled_at = now() where id = p_request_id;
end;
$$;

revoke all on function public.cancel_request(uuid) from public, anon;
grant execute on function public.cancel_request(uuid) to authenticated;

create or replace function public.log_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
    values (new.client_id, auth.uid(), 'request.created', 'request', new.id::text,
            jsonb_build_object('title', new.title, 'kind', new.kind), true);
  elsif new.status is distinct from old.status then
    insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
    values (new.client_id, auth.uid(), 'request.' || new.status::text, 'request', new.id::text,
            jsonb_build_object('title', new.title, 'kind', new.kind), true);
  end if;
  return null;
end;
$$;

create trigger client_requests_activity
  after insert or update on public.client_requests
  for each row execute function public.log_request();

revoke execute on function public.log_request() from public, anon, authenticated;

alter table public.client_requests enable row level security;

create policy "requests: everyone on the account reads"
  on public.client_requests for select to authenticated
  using (public.can_view_client(client_id));

-- Clients open requests; staff may also log one for the client (e.g. a meeting set by phone).
create policy "requests: client or assigned staff opens"
  on public.client_requests for insert to authenticated
  with check (
    created_by = auth.uid()
    and plan_item_id is null
    and handled_by is null
    and (
      (public.my_role() = 'client' and public.is_client_member(client_id)
        and status = 'open' and scheduled_at is null and meeting_url is null and response is null)
      or public.can_edit_client(client_id)
    )
  );

create policy "requests: assigned staff handle"
  on public.client_requests for update to authenticated
  using (public.can_edit_client(client_id))
  with check (public.can_edit_client(client_id));

grant select, insert, update on public.client_requests to authenticated;
