-- ============================================================================
-- Phase 3: ad performance reports.
--
-- The agency uploads an export from Meta Ads Manager (Excel or CSV). Each
-- upload is an ad_import; its rows land in ad_metrics, one row per campaign
-- (or ad set / ad) per day when the export is broken down by day, or one row
-- per campaign for the whole reporting range otherwise. The dashboard then
-- groups rows by week or month.
--
-- A new upload replaces older rows of the same client and platform for the
-- days it covers, so re-uploading a month never counts it twice.
-- Clients see imports the agency marked visible_to_client.
-- ============================================================================

create table public.ad_imports (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid not null references public.clients (id) on delete cascade,
  platform           text not null default 'meta'
                     check (platform in ('meta', 'google', 'tiktok', 'snapchat', 'x', 'linkedin', 'other')),
  file_name          text not null check (char_length(file_name) between 1 and 255),
  storage_path       text check (storage_path is null or storage_path like client_id::text || '/reports/%'),
  size_bytes         bigint check (size_bytes is null or size_bytes >= 0),
  period_start       date not null,
  period_end         date not null,
  daily              boolean not null default false,
  currency           text check (currency is null or currency ~ '^[A-Z]{3}$'),
  row_count          int not null default 0,
  visible_to_client  boolean not null default true,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  constraint ad_imports_period check (period_end >= period_start)
);

create index ad_imports_client_idx on public.ad_imports (client_id, platform, period_start);

create table public.ad_metrics (
  id             bigint generated always as identity primary key,
  import_id      uuid not null references public.ad_imports (id) on delete cascade,
  client_id      uuid not null references public.clients (id) on delete cascade,
  platform       text not null,
  period_start   date not null,
  period_end     date not null,
  campaign       text not null default '',
  adset          text,
  ad             text,
  result_type    text,
  spend          numeric(14, 2) not null default 0,
  impressions    bigint not null default 0,
  reach          bigint not null default 0,
  results        numeric(14, 2) not null default 0,
  link_clicks    bigint not null default 0,
  clicks         bigint not null default 0,
  video_views    bigint not null default 0,
  extra          jsonb not null default '{}'::jsonb,
  constraint ad_metrics_period check (period_end >= period_start)
);

create index ad_metrics_client_idx on public.ad_metrics (client_id, platform, period_start);
create index ad_metrics_import_idx on public.ad_metrics (import_id);

-- ---------------------------------------------------------------------------
-- Access helper: may the current user see this import's numbers?
-- ---------------------------------------------------------------------------
create or replace function public.can_view_import(p_import_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ad_imports i
    where i.id = p_import_id
      and (public.can_edit_client(i.client_id)
           or (i.visible_to_client and public.is_client_member(i.client_id)))
  );
$$;

-- ---------------------------------------------------------------------------
-- import_ad_metrics: one call saves an upload atomically. Runs with the
-- caller's rights, so RLS decides who may import for which client.
-- p_rows: [{period_start, period_end, campaign, adset, ad, result_type,
--           spend, impressions, reach, results, link_clicks, clicks,
--           video_views, extra}]
-- ---------------------------------------------------------------------------
create or replace function public.import_ad_metrics(
  p_client_id uuid,
  p_platform text,
  p_file_name text,
  p_storage_path text,
  p_size_bytes bigint,
  p_currency text,
  p_daily boolean,
  p_visible boolean,
  p_rows jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_start date;
  v_end date;
  v_count int;
begin
  if not public.can_edit_client(p_client_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'no rows to import' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 50000 then
    raise exception 'too many rows' using errcode = '22023';
  end if;

  select min((r ->> 'period_start')::date), max((r ->> 'period_end')::date), count(*)
    into v_start, v_end, v_count
  from jsonb_array_elements(p_rows) r;

  -- Replace what this file covers. Daily rows replace the same days; a
  -- whole-range file replaces rows that fall inside its range.
  delete from public.ad_metrics m
  where m.client_id = p_client_id
    and m.platform = p_platform
    and m.period_start >= v_start
    and m.period_end <= v_end;

  -- Imports left with no rows are dropped too.
  delete from public.ad_imports i
  where i.client_id = p_client_id
    and i.platform = p_platform
    and not exists (select 1 from public.ad_metrics m where m.import_id = i.id);

  insert into public.ad_imports
    (client_id, platform, file_name, storage_path, size_bytes, period_start, period_end,
     daily, currency, row_count, visible_to_client, created_by)
  values
    (p_client_id, p_platform, p_file_name, p_storage_path, p_size_bytes, v_start, v_end,
     coalesce(p_daily, false), nullif(upper(p_currency), ''), v_count, coalesce(p_visible, true), auth.uid())
  returning id into v_id;

  insert into public.ad_metrics
    (import_id, client_id, platform, period_start, period_end, campaign, adset, ad, result_type,
     spend, impressions, reach, results, link_clicks, clicks, video_views, extra)
  select
    v_id, p_client_id, p_platform,
    (r ->> 'period_start')::date,
    (r ->> 'period_end')::date,
    left(coalesce(r ->> 'campaign', ''), 500),
    nullif(left(r ->> 'adset', 500), ''),
    nullif(left(r ->> 'ad', 500), ''),
    nullif(left(r ->> 'result_type', 200), ''),
    coalesce((r ->> 'spend')::numeric, 0),
    coalesce((r ->> 'impressions')::numeric, 0)::bigint,
    coalesce((r ->> 'reach')::numeric, 0)::bigint,
    coalesce((r ->> 'results')::numeric, 0),
    coalesce((r ->> 'link_clicks')::numeric, 0)::bigint,
    coalesce((r ->> 'clicks')::numeric, 0)::bigint,
    coalesce((r ->> 'video_views')::numeric, 0)::bigint,
    case when jsonb_typeof(r -> 'extra') = 'object' then r -> 'extra' else '{}'::jsonb end
  from jsonb_array_elements(p_rows) r;

  return v_id;
end;
$$;

revoke execute on function public.import_ad_metrics(uuid, text, text, text, bigint, text, boolean, boolean, jsonb) from public, anon;
grant execute on function public.import_ad_metrics(uuid, text, text, text, bigint, text, boolean, boolean, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Aggregates for the dashboard. SECURITY INVOKER, so RLS still decides which
-- rows count. Only rows that fall fully inside [p_from, p_to] are included;
-- p_shared_only limits staff previews to what the client sees.
-- ---------------------------------------------------------------------------
create or replace function public.ad_totals_by_period(p_client_id uuid, p_platform text, p_from date, p_to date, p_shared_only boolean default false)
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
  where m.client_id = p_client_id and m.platform = p_platform
    and m.period_start >= p_from and m.period_end <= p_to
    and (not p_shared_only or exists (
      select 1 from public.ad_imports i where i.id = m.import_id and i.visible_to_client))
  group by m.period_start, m.period_end
  order by m.period_start, m.period_end;
$$;

create or replace function public.ad_totals_by_campaign(p_client_id uuid, p_platform text, p_from date, p_to date, p_shared_only boolean default false)
returns table (
  campaign text, result_type text, spend numeric, impressions bigint, reach bigint,
  results numeric, link_clicks bigint, clicks bigint, video_views bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.campaign, max(m.result_type), sum(m.spend), sum(m.impressions)::bigint, sum(m.reach)::bigint,
         sum(m.results), sum(m.link_clicks)::bigint, sum(m.clicks)::bigint, sum(m.video_views)::bigint
  from public.ad_metrics m
  where m.client_id = p_client_id and m.platform = p_platform
    and m.period_start >= p_from and m.period_end <= p_to
    and (not p_shared_only or exists (
      select 1 from public.ad_imports i where i.id = m.import_id and i.visible_to_client))
  group by m.campaign
  order by sum(m.spend) desc;
$$;

revoke execute on function public.ad_totals_by_period(uuid, text, date, date, boolean) from public, anon;
revoke execute on function public.ad_totals_by_campaign(uuid, text, date, date, boolean) from public, anon;
grant execute on function public.ad_totals_by_period(uuid, text, date, date, boolean) to authenticated;
grant execute on function public.ad_totals_by_campaign(uuid, text, date, date, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Activity: tell the client when new numbers are shared.
-- ---------------------------------------------------------------------------
create or replace function public.log_ad_import()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity_log (client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client)
  values (new.client_id, auth.uid(), 'report.imported', 'ad_import', new.id::text,
          jsonb_build_object('title', new.file_name, 'platform', new.platform,
                             'from', new.period_start, 'to', new.period_end),
          new.visible_to_client);
  return new;
end;
$$;

create trigger ad_imports_activity
  after insert on public.ad_imports
  for each row execute function public.log_ad_import();

revoke execute on function public.log_ad_import() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.ad_imports enable row level security;
alter table public.ad_metrics enable row level security;

create policy "imports: staff read all, clients read shared"
  on public.ad_imports for select to authenticated
  using (
    public.can_edit_client(client_id)
    or (visible_to_client and public.is_client_member(client_id))
  );

create policy "imports: assigned staff insert"
  on public.ad_imports for insert to authenticated
  with check (public.can_edit_client(client_id) and created_by = auth.uid());

create policy "imports: assigned staff update"
  on public.ad_imports for update to authenticated
  using (public.can_edit_client(client_id))
  with check (public.can_edit_client(client_id));

create policy "imports: assigned staff delete"
  on public.ad_imports for delete to authenticated
  using (public.can_edit_client(client_id));

create policy "metrics: read with import"
  on public.ad_metrics for select to authenticated
  using (public.can_view_import(import_id));

create policy "metrics: assigned staff insert"
  on public.ad_metrics for insert to authenticated
  with check (
    public.can_edit_client(client_id)
    and exists (select 1 from public.ad_imports i where i.id = import_id and i.client_id = ad_metrics.client_id)
  );

create policy "metrics: assigned staff delete"
  on public.ad_metrics for delete to authenticated
  using (public.can_edit_client(client_id));

revoke all on public.ad_imports, public.ad_metrics from anon;
