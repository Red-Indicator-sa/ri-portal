-- Ad performance imports. Run after 00_supabase_stub.sql and all migrations.
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@ri.test', '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'team1@ri.test', '{"role":"team"}',  '{"full_name":"Team One"}'),
  ('00000000-0000-0000-0000-00000000000c', 'team2@ri.test', '{"role":"team"}',  '{"full_name":"Team Two"}'),
  ('00000000-0000-0000-0000-00000000000d', 'acme@ri.test',  '{"role":"client"}', '{"full_name":"Acme User"}'),
  ('00000000-0000-0000-0000-00000000000e', 'beta@ri.test',  '{"role":"client"}', '{"full_name":"Beta User"}');
insert into public.clients (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Acme'),
  ('10000000-0000-0000-0000-000000000002', 'Beta');
insert into public.client_members (client_id, user_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e');

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

create or replace function pg_temp.days(p_from date, p_to date, p_campaign text, p_spend numeric) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('period_start', d::date, 'period_end', d::date, 'campaign', p_campaign,
                                      'spend', p_spend, 'impressions', 1000, 'reach', 800, 'results', 5, 'link_clicks', 20))
  from generate_series(p_from, p_to, interval '1 day') d;
$$;

-- Team imports daily November data for Acme --------------------------------------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check(public.import_ad_metrics('10000000-0000-0000-0000-000000000001', 'meta', 'nov.xlsx', null, 100, 'sar', true, true,
  pg_temp.days('2026-11-01', '2026-11-30', 'Brand', 10) || pg_temp.days('2026-11-01', '2026-11-30', 'Leads', 20)) is not null, 'team imports daily rows');
select pg_temp.check((select count(*) from ad_metrics) = 60, 'all rows saved');
select pg_temp.check((select sum(spend) from ad_metrics) = 900, 'spend adds up');
select pg_temp.check((select currency from ad_imports) = 'SAR' and (select period_start from ad_imports) = '2026-11-01' and (select period_end from ad_imports) = '2026-11-30', 'import records currency and range');

-- Re-uploading the second half replaces those days, never double counts
select public.import_ad_metrics('10000000-0000-0000-0000-000000000001', 'meta', 'nov-2.xlsx', null, 100, 'SAR', true, true,
  pg_temp.days('2026-11-16', '2026-11-30', 'Brand', 15));
select pg_temp.check((select sum(spend) from ad_metrics) = 15*10 + 15*20 + 15*15, 'overlapping upload replaces the same days');
select pg_temp.check((select count(*) from ad_imports) = 2, 'both imports kept while they still have rows');
select pg_temp.check((select count(*) from public.ad_totals_by_period('10000000-0000-0000-0000-000000000001', 'meta', '2026-11-01', '2026-11-07')) = 7, 'daily totals per day');
select pg_temp.check((select sum(spend) from public.ad_totals_by_period('10000000-0000-0000-0000-000000000001', 'meta', '2026-11-01', '2026-11-07')) = 210, 'weekly spend');
select pg_temp.check((select spend from public.ad_totals_by_campaign('10000000-0000-0000-0000-000000000001', 'meta', '2026-11-01', '2026-11-30') where campaign = 'Brand') = 15*10 + 15*15, 'campaign totals');

-- Re-uploading the whole month drops the older imports
select public.import_ad_metrics('10000000-0000-0000-0000-000000000001', 'meta', 'nov-final.xlsx', null, 100, 'SAR', false, true,
  '[{"period_start":"2026-11-01","period_end":"2026-11-30","campaign":"Brand","spend":500,"reach":12000}]');
select pg_temp.check((select count(*) from ad_imports) = 1 and (select sum(spend) from ad_metrics) = 500, 'full-month upload replaces the month');

-- Another platform is kept apart, and the total adds both
select public.import_ad_metrics('10000000-0000-0000-0000-000000000001', 'google', 'google.csv', null, 100, 'SAR', false, true,
  '[{"period_start":"2026-11-01","period_end":"2026-11-30","campaign":"Search","spend":300,"clicks":90}]');
select pg_temp.check((select sum(spend) from public.ad_totals_by_period('10000000-0000-0000-0000-000000000001', 'meta', '2026-11-01', '2026-11-30')) = 500, 'a Google upload does not touch Meta numbers');
select pg_temp.check((select sum(spend) from public.ad_totals_by_period('10000000-0000-0000-0000-000000000001', null, '2026-11-01', '2026-11-30')) = 800, 'all-platforms total adds every platform');
select pg_temp.check((select count(*) from public.ad_totals_by_platform('10000000-0000-0000-0000-000000000001', '2026-11-01', '2026-11-30')) = 2, 'split by platform');
select pg_temp.check((select platform from public.ad_totals_by_campaign('10000000-0000-0000-0000-000000000001', null, '2026-11-01', '2026-11-30') where campaign = 'Search') = 'google', 'campaigns carry their platform');
delete from ad_imports where platform = 'google';

-- Team two cannot import for or read Acme
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  perform public.import_ad_metrics('10000000-0000-0000-0000-000000000001', 'meta', 'x.csv', null, 1, null, false, true,
    '[{"period_start":"2026-11-01","period_end":"2026-11-30","spend":1}]');
  raise exception 'FAILED: other team imported';
exception when insufficient_privilege then raise notice 'ok: other team cannot import'; end $$;
select pg_temp.check((select count(*) from ad_metrics) = 0, 'other team sees no numbers');
select pg_temp.check((select count(*) from public.ad_totals_by_campaign('10000000-0000-0000-0000-000000000001', 'meta', '2026-01-01', '2026-12-31')) = 0, 'aggregates respect access');

-- Clients ---------------------------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check((select count(*) from ad_metrics) = 1 and (select count(*) from ad_imports) = 1, 'client sees shared numbers');
select pg_temp.check((select count(*) from activity_log where action = 'report.imported') >= 1, 'client sees the report activity');
do $$ begin
  perform public.import_ad_metrics('10000000-0000-0000-0000-000000000001', 'meta', 'x.csv', null, 1, null, false, true,
    '[{"period_start":"2026-11-01","period_end":"2026-11-30","spend":1}]');
  raise exception 'FAILED: client imported';
exception when insufficient_privilege then raise notice 'ok: client cannot import'; end $$;
delete from ad_metrics; delete from ad_imports;
update ad_imports set visible_to_client = false;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select count(*) from ad_metrics) = 1, 'client cannot delete or change numbers');

-- Hidden imports
update ad_imports set visible_to_client = false;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.check((select count(*) from ad_metrics) = 0 and (select count(*) from ad_imports) = 0, 'client does not see hidden imports');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select pg_temp.check((select count(*) from ad_imports) = 0, 'other client sees nothing');

-- Delete cascades
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
delete from ad_imports;
select pg_temp.check((select count(*) from ad_metrics) = 0, 'deleting an import removes its numbers');

reset role;
select 'ALL REPORT TESTS PASSED';
