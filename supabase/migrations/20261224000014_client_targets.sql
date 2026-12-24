-- Monthly goals agreed with the client, shown against the actual numbers.
alter table public.clients
  add column target_results integer check (target_results is null or target_results > 0),
  add column target_cpr numeric(14, 2) check (target_cpr is null or target_cpr > 0),
  add column target_label text check (target_label is null or length(target_label) <= 60);

comment on column public.clients.target_results is 'Monthly target for ad results (leads, messages, purchases...).';
comment on column public.clients.target_cpr is 'Target cost per result, in the client currency.';
comment on column public.clients.target_label is 'What a result means for this client, e.g. "Leads".';

-- Which kind of ad result the goal counts (campaigns report different kinds).
alter table public.clients
  add column target_result_type text check (target_result_type is null or target_result_type in (
    'lead', 'messaging', 'purchase', 'link_click', 'landing_page_view', 'add_to_cart', 'app_install',
    'thruplay', 'video', 'post_engagement', 'page_like', 'follow', 'profile_visit', 'conversions', 'reach'));
