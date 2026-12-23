-- Profile pictures and client teammates.
--
-- Avatars are small images stored inline as data URLs (resized in the
-- browser), or https links. Clients can add up to 2 teammates to their own
-- account; the limit is enforced here as well as in the app.

update public.profiles set avatar_url = null
where avatar_url is not null and avatar_url !~ '^(https://|data:image/(jpeg|png|webp);base64,)';

alter table public.profiles add constraint profiles_avatar_url_valid check (
  avatar_url is null
  or (avatar_url ~ '^https://' and char_length(avatar_url) <= 2048)
  or (avatar_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' and char_length(avatar_url) <= 200000)
);

create or replace function public.limit_client_invites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inviter_role public.app_role;
  v_count int;
begin
  select role into v_inviter_role from public.profiles where id = new.added_by;
  if v_inviter_role is distinct from 'client' then
    return new;
  end if;
  select count(*) into v_count
  from public.client_members m
  join public.profiles p on p.id = m.added_by
  where m.client_id = new.client_id and p.role = 'client';
  if v_count >= 2 then
    raise exception 'a client can add at most 2 teammates' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger client_members_limit_invites
  before insert on public.client_members
  for each row execute function public.limit_client_invites();

revoke execute on function public.limit_client_invites() from public, anon, authenticated;
