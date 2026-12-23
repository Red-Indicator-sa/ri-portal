-- Meetings can be rescheduled from either side: the agency proposes another
-- time instead of accepting, and the client accepts it or suggests another.
alter type public.request_status add value if not exists 'proposed' after 'open';

alter table public.client_requests
  add constraint client_requests_proposal_time check (status::text <> 'proposed' or (kind = 'meeting' and scheduled_at is not null));

-- The client's answer to a proposed time, or a new time for an open/accepted meeting.
create or replace function public.reply_meeting(p_request_id uuid, p_accept boolean, p_new_at timestamptz default null, p_alt_at timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.client_requests;
begin
  select * into v_req from public.client_requests where id = p_request_id for update;
  if not found or v_req.kind <> 'meeting' or public.my_role() is distinct from 'client' or not public.is_client_member(v_req.client_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_accept then
    if v_req.status::text <> 'proposed' then
      raise exception 'no proposal to accept' using errcode = '22023';
    end if;
    update public.client_requests set status = 'accepted', handled_at = now() where id = p_request_id;
    return;
  end if;
  if v_req.status::text not in ('open', 'proposed', 'accepted') then
    raise exception 'request is closed' using errcode = '22023';
  end if;
  if p_new_at is null or p_new_at < now() then
    raise exception 'a future time is required' using errcode = '22023';
  end if;
  update public.client_requests
     set status = 'open', preferred_at = p_new_at, alternative_at = p_alt_at, scheduled_at = null
   where id = p_request_id;
end;
$$;

revoke all on function public.reply_meeting(uuid, boolean, timestamptz, timestamptz) from public, anon;
grant execute on function public.reply_meeting(uuid, boolean, timestamptz, timestamptz) to authenticated;
