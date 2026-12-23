-- Reports per platform plus an all-platforms total.
-- p_platform null means every platform. Campaign totals now carry their
-- platform, and ad_totals_by_platform gives the split for the total view.

drop function public.ad_totals_by_period(uuid, text, date, date, boolean);
drop function public.ad_totals_by_campaign(uuid, text, date, date, boolean);

create function public.ad_totals_by_period(p_client_id uuid, p_platform text, p_from date, p_to date, p_shared_only boolean default false)
returns table (
  period_start date, period_end date, spend numeric, impressions bigint, reach bigint,
  results numeric, link_clicks bigint, clicks bigint, video_views bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.period_start, m.period_end, sum(m.spend), sum(m.impressions)::bigint, sum(m.reach)::bigint,
         sum(m.results), sum(m.link_clicks)::bigint, sum(m.clicks)::bigint, sum(m.video_views)::bigint
  from public.ad_metrics m
  where m.client_id = p_client_id and (p_platform is null or m.platform = p_platform)
    and m.period_start >= p_from and m.period_end <= p_to
    and (not p_shared_only or exists (
      select 1 from public.ad_imports i where i.id = m.import_id and i.visible_to_client))
  group by m.period_start, m.period_end
  order by m.period_start, m.period_end;
$$;

create function public.ad_totals_by_campaign(p_client_id uuid, p_platform text, p_from date, p_to date, p_shared_only boolean default false)
returns table (
  platform text, campaign text, result_type text, spend numeric, impressions bigint, reach bigint,
  results numeric, link_clicks bigint, clicks bigint, video_views bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.platform, m.campaign, max(m.result_type), sum(m.spend), sum(m.impressions)::bigint, sum(m.reach)::bigint,
         sum(m.results), sum(m.link_clicks)::bigint, sum(m.clicks)::bigint, sum(m.video_views)::bigint
  from public.ad_metrics m
  where m.client_id = p_client_id and (p_platform is null or m.platform = p_platform)
    and m.period_start >= p_from and m.period_end <= p_to
    and (not p_shared_only or exists (
      select 1 from public.ad_imports i where i.id = m.import_id and i.visible_to_client))
  group by m.platform, m.campaign
  order by sum(m.spend) desc;
$$;

create function public.ad_totals_by_platform(p_client_id uuid, p_from date, p_to date, p_shared_only boolean default false)
returns table (
  platform text, spend numeric, impressions bigint, reach bigint,
  results numeric, link_clicks bigint, clicks bigint, video_views bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.platform, sum(m.spend), sum(m.impressions)::bigint, sum(m.reach)::bigint,
         sum(m.results), sum(m.link_clicks)::bigint, sum(m.clicks)::bigint, sum(m.video_views)::bigint
  from public.ad_metrics m
  where m.client_id = p_client_id
    and m.period_start >= p_from and m.period_end <= p_to
    and (not p_shared_only or exists (
      select 1 from public.ad_imports i where i.id = m.import_id and i.visible_to_client))
  group by m.platform
  order by sum(m.spend) desc;
$$;

revoke execute on function public.ad_totals_by_period(uuid, text, date, date, boolean) from public, anon;
revoke execute on function public.ad_totals_by_campaign(uuid, text, date, date, boolean) from public, anon;
revoke execute on function public.ad_totals_by_platform(uuid, date, date, boolean) from public, anon;
grant execute on function public.ad_totals_by_period(uuid, text, date, date, boolean) to authenticated;
grant execute on function public.ad_totals_by_campaign(uuid, text, date, date, boolean) to authenticated;
grant execute on function public.ad_totals_by_platform(uuid, date, date, boolean) to authenticated;
