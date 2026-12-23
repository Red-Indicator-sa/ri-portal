-- Signed contracts, kept as evidence. A contract cannot be edited once it is
-- stored: the file's SHA-256 is recorded at upload, the client can confirm they
-- have read it (once), and only an owner can delete it. Every step is logged.

create table public.client_contracts (
  id               uuid primary key default gen_random_uuid(),
  client_id        uuid not null references public.clients (id) on delete cascade,
  title            text not null check (char_length(btrim(title)) between 1 and 200),
  storage_path     text not null unique,
  file_name        text not null check (char_length(file_name) between 1 and 255),
  mime_type        text not null,
  size_bytes       bigint not null check (size_bytes > 0),
  sha256           text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  signed_on        date,
  starts_on        date,
  ends_on          date,
  notes            text check (char_length(notes) <= 2000),
  uploaded_by      uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  acknowledged_by  uuid references public.profiles (id) on delete set null,
  acknowledged_at  timestamptz,
  constraint client_contracts_dates check (ends_on is null or starts_on is null or ends_on >= starts_on),
  constraint client_contracts_ack check ((acknowledged_by is null) = (acknowledged_at is null))
);

create index client_contracts_client_idx on public.client_contracts (client_id, created_at desc);

-- Nothing but the one-time acknowledgement may change, and only owners delete.
create or replace function public.protect_contracts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if not public.is_db_session()
       and not exists (select 1 from public.profiles where id = auth.uid() and is_owner) then
      raise exception 'only an owner can delete a contract' using errcode = '42501';
    end if;
    return old;
  end if;

  if (to_jsonb(new) - 'acknowledged_by' - 'acknowledged_at') is distinct from (to_jsonb(old) - 'acknowledged_by' - 'acknowledged_at') then
    raise exception 'a stored contract cannot be changed' using errcode = '42501';
  end if;
  if old.acknowledged_at is not null and not public.is_db_session() then
    raise exception 'the contract is already acknowledged' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger client_contracts_protect
  before update or delete on public.client_contracts
  for each row execute function public.protect_contracts();

-- The client (not staff) confirms they have read the contract.
create or replace function public.acknowledge_contract(p_contract_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid;
begin
  select client_id into v_client from public.client_contracts
  where id = p_contract_id and acknowledged_at is null;
  if v_client is null or public.my_role() is distinct from 'client' or not public.is_client_member(v_client) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.client_contracts
  set acknowledged_by = auth.uid(), acknowledged_at = now()
  where id = p_contract_id;
end;
$$;

revoke execute on function public.acknowledge_contract(uuid) from public, anon;
grant execute on function public.acknowledge_contract(uuid) to authenticated;

-- Activity trail, shown to the client too.
create or replace function public.log_contract()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_contracts := coalesce(new, old);
  v_action text;
begin
  v_action := case
    when tg_op = 'INSERT' then 'contract.uploaded'
    when tg_op = 'DELETE' then 'contract.deleted'
    when new.acknowledged_at is not null and old.acknowledged_at is null then 'contract.acknowledged'
  end;
  if v_action is null then
    return null;
  end if;
  insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
  values (r.client_id, auth.uid(), v_action, 'contract', r.id::text,
          jsonb_build_object('title', r.title, 'file', r.file_name, 'sha256', r.sha256), true);
  return null;
end;
$$;

create trigger client_contracts_activity
  after insert or update or delete on public.client_contracts
  for each row execute function public.log_contract();

revoke execute on function public.protect_contracts() from public, anon, authenticated;
revoke execute on function public.log_contract() from public, anon, authenticated;

alter table public.client_contracts enable row level security;

create policy "contracts: everyone on the account reads"
  on public.client_contracts for select to authenticated
  using (public.can_view_client(client_id));

create policy "contracts: assigned staff add"
  on public.client_contracts for insert to authenticated
  with check (
    public.can_edit_client(client_id)
    and uploaded_by = auth.uid()
    and acknowledged_at is null
  );

create policy "contracts: owners delete"
  on public.client_contracts for delete to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and is_owner));

grant select, insert, delete on public.client_contracts to authenticated;
