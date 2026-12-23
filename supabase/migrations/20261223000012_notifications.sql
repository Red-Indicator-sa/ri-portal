-- In-app notifications. Every activity entry is fanned out to the people who
-- look after that account: the staff assigned to the client (admins when no
-- one is assigned) and, for client-visible entries, the client's own logins.
-- Nobody is notified of their own action.

create table public.notifications (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  activity_id  bigint not null references public.activity_log (id) on delete cascade,
  client_id    uuid references public.clients (id) on delete cascade,
  created_at   timestamptz not null default now(),
  read_at      timestamptz,
  unique (user_id, activity_id)
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create or replace function public.fan_out_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_staff boolean;
begin
  if new.client_id is null then
    return null;
  end if;
  select exists (
    select 1 from public.client_members m join public.profiles p on p.id = m.user_id
    where m.client_id = new.client_id and p.role in ('team', 'admin') and p.is_active
  ) into v_has_staff;

  insert into public.notifications (user_id, activity_id, client_id)
  select p.id, new.id, new.client_id
  from public.profiles p
  where p.is_active
    and p.id is distinct from new.actor_id
    and (
      (p.role in ('team', 'admin') and exists (select 1 from public.client_members m where m.client_id = new.client_id and m.user_id = p.id))
      or (p.role = 'admin' and not v_has_staff)
      or (p.role = 'client' and new.visible_to_client
          and exists (select 1 from public.client_members m where m.client_id = new.client_id and m.user_id = p.id))
    )
  on conflict do nothing;
  return null;
end;
$$;

create trigger activity_log_notify
  after insert on public.activity_log
  for each row execute function public.fan_out_notifications();

revoke execute on function public.fan_out_notifications() from public, anon, authenticated;

create or replace function public.mark_notifications_read(p_ids bigint[] default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
$$;

revoke all on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

alter table public.notifications enable row level security;

create policy "notifications: own"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

grant select on public.notifications to authenticated;
