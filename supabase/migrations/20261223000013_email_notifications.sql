-- Email copies of notifications. Staff get an email when a client acts; a
-- client gets one summary email when their account manager presses "send".
alter table public.profiles
  add column notify_email text check (notify_email is null or (char_length(notify_email) <= 254 and notify_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column email_notifications boolean not null default true;

alter table public.notifications add column emailed_at timestamptz;
create index notifications_to_email_idx on public.notifications (created_at) where emailed_at is null and read_at is null;
