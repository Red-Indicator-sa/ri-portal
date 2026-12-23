import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, BarChart3, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  fmt,
  formatCompact,
  formatDay,
  formatMoney,
  formatMoneyExact,
  formatMonth,
  formatNumber,
  type Locale,
} from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { Derived, getAdDashboard } from "@/lib/reports/data";
import type { Granularity, Period } from "@/lib/reports/periods";

type Data = Awaited<ReturnType<typeof getAdDashboard>>;

export const PLATFORM_COLOR: Record<string, string> = {
  meta: "#1877F2",
  google: "#34A853",
  tiktok: "#111111",
  snapchat: "#E6C800",
  x: "#111111",
  linkedin: "#0A66C2",
  other: "#6b6b6b",
};

export function PlatformDot({ platform }: { platform: string }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ background: PLATFORM_COLOR[platform] ?? "#6b6b6b" }} />;
}

export function PlatformTabs({
  tabs,
  active,
  hrefFor,
  withData,
  t,
}: {
  tabs: string[];
  active: string;
  hrefFor: (platform: string) => string;
  withData: string[];
  t: Dictionary;
}) {
  return (
    <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t.reports.platform}>
      {tabs.map((p) => {
        const on = p === active;
        const label = p === "all" ? t.reports.allPlatforms : t.reports.platforms[p as keyof typeof t.reports.platforms];
        return (
          <Link
            key={p}
            href={hrefFor(p)}
            role="tab"
            aria-selected={on}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
              on ? "border-ink bg-ink text-white" : "border-line bg-panel text-ink-2 hover:border-ink/30",
            )}
          >
            {p !== "all" && <PlatformDot platform={p} />}
            {label}
            {p !== "all" && !withData.includes(p) && <span className={cn("text-[10px] font-medium", on ? "text-white/60" : "text-subtle")}>{t.reports.empty}</span>}
          </Link>
        );
      })}
    </div>
  );
}

function ByPlatform({ data, currency, locale, t }: { data: Data; currency: string; locale: Locale; t: Dictionary }) {
  const rows = data.byPlatform;
  if (rows.length === 0) return null;
  const total = rows.reduce((a, r) => a + r.spend, 0);
  const th = "px-4 py-2.5 text-start text-[11px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap";
  const td = "px-4 py-3 whitespace-nowrap ltr-text text-end";
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t.reports.byPlatform} />
      {total > 0 && (
        <div className="px-5 pb-4">
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={t.reports.spendShare}>
            {rows.map((r) => (
              <div key={r.platform} className="h-full" style={{ width: `${(r.spend / total) * 100}%`, background: PLATFORM_COLOR[r.platform] ?? "#6b6b6b" }} title={`${t.reports.platforms[r.platform as keyof typeof t.reports.platforms] ?? r.platform}: ${formatNumber((r.spend / total) * 100, locale, 0)}%`} />
            ))}
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-line bg-canvas">
            <tr>
              <th className={th}>{t.reports.platform}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.spend}</th>
              <th className={cn(th, "text-end")}>{t.reports.spendShare}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.results}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.impressions}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.link_clicks}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.ctr}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.platform}>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <PlatformDot platform={r.platform} />
                    {t.reports.platforms[r.platform as keyof typeof t.reports.platforms] ?? r.platform}
                  </span>
                </td>
                <td className={cn(td, "font-semibold")}>{formatMoney(r.spend, currency, locale)}</td>
                <td className={td}>{total > 0 ? `${formatNumber((r.spend / total) * 100, locale, 0)}%` : "–"}</td>
                <td className={td}>{formatNumber(r.results, locale)}</td>
                <td className={td}>{formatNumber(r.impressions, locale)}</td>
                <td className={td}>{formatNumber(r.link_clicks, locale)}</td>
                <td className={td}>{r.ctr === null ? "–" : `${formatNumber(r.ctr, locale, 2)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
type MetricKey = "spend" | "results" | "cpr" | "reach" | "impressions" | "link_clicks" | "ctr" | "cpm";

const KPIS: { key: MetricKey; kind: "money" | "moneyExact" | "count" | "percent"; lowerIsBetter?: boolean }[] = [
  { key: "spend", kind: "money" },
  { key: "results", kind: "count" },
  { key: "cpr", kind: "moneyExact", lowerIsBetter: true },
  { key: "reach", kind: "count" },
  { key: "impressions", kind: "count" },
  { key: "link_clicks", kind: "count" },
  { key: "ctr", kind: "percent" },
  { key: "cpm", kind: "moneyExact", lowerIsBetter: true },
];

export function periodLabel(gran: Granularity, p: Period, locale: Locale, t: Dictionary) {
  if (gran === "month") return formatMonth(p.key, locale);
  return fmt(t.reports.weekOf, { date: `${formatDay(p.start, locale)} – ${formatDay(p.end, locale, true)}` });
}

function shortLabel(gran: Granularity, p: Period, locale: Locale) {
  if (gran === "week") return formatDay(p.start, locale);
  const [y, m] = p.key.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 15)),
  );
}

function formatValue(v: number | null, kind: (typeof KPIS)[number]["kind"], currency: string, locale: Locale) {
  if (v === null) return "–";
  if (kind === "money") return formatMoney(v, currency, locale);
  if (kind === "moneyExact") return formatMoneyExact(v, currency, locale);
  if (kind === "percent") return `${formatNumber(v, locale, 2)}%`;
  return v >= 100000 ? formatCompact(v, locale) : formatNumber(v, locale);
}

/** Maps Meta's result indicator (e.g. "actions:link_click") to a readable name. */
export function resultLabel(raw: string | null | undefined, t: Dictionary) {
  if (!raw) return "";
  const s = raw.toLowerCase();
  const map = t.reports.resultTypes;
  const keys: [string, keyof typeof map][] = [
    ["landing_page_view", "landing_page_view"],
    ["link_click", "link_click"],
    ["messaging", "messaging"],
    ["lead", "lead"],
    ["purchase", "purchase"],
    ["add_to_cart", "add_to_cart"],
    ["thruplay", "thruplay"],
    ["video", "video"],
    ["post_engagement", "post_engagement"],
    ["like", "page_like"],
    ["follow", "follow"],
    ["profile_visit", "profile_visit"],
    ["app_install", "app_install"],
    ["impression", "impressions"],
    ["conversion", "conversions"],
    ["reach", "reach"],
  ];
  const hit = keys.find(([k]) => s.includes(k));
  return hit ? map[hit[1]] : raw;
}

function Delta({ now, before, lowerIsBetter, t, gran }: { now: number | null; before: number | null; lowerIsBetter?: boolean; t: Dictionary; gran: Granularity }) {
  if (now === null || before === null || before === 0) return <span className="text-[11px] text-subtle">&nbsp;</span>;
  const change = ((now - before) / Math.abs(before)) * 100;
  if (!Number.isFinite(change)) return null;
  const up = change >= 0;
  const good = Math.abs(change) < 0.5 ? null : lowerIsBetter ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-[11px] font-semibold",
        good === null ? "text-muted" : good ? "text-emerald-700" : "text-brand-dark",
      )}
      title={fmt(t.reports.vsPrevious, { period: gran === "month" ? t.reports.periodMonth : t.reports.periodWeek })}
    >
      <Icon size={13} />
      <span className="ltr-text">{`${up ? "+" : ""}${change.toFixed(Math.abs(change) < 10 ? 1 : 0)}%`}</span>
    </span>
  );
}

function Toolbar({ data, gran, hrefFor, locale, t }: { data: Data; gran: Granularity; hrefFor: (gran: Granularity, key?: string) => string; locale: Locale; t: Dictionary }) {
  const { period } = data;
  const prevKey = data.previous.key;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex rounded-lg border border-line bg-panel p-0.5" role="tablist">
        {(["month", "week"] as const).map((g) => (
          <Link
            key={g}
            href={hrefFor(g)}
            role="tab"
            aria-selected={gran === g}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold",
              gran === g ? "bg-ink text-white" : "text-muted hover:text-ink",
            )}
          >
            {t.reports[g]}
          </Link>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <Link href={hrefFor(gran, prevKey)} className="grid size-9 place-items-center rounded-lg border border-line bg-panel text-muted hover:text-ink" aria-label={t.reports.previous}>
          <ChevronRight size={16} className="ltr:rotate-180" />
        </Link>
        <span className="min-w-44 px-2 text-center text-sm font-bold">{periodLabel(gran, period, locale, t)}</span>
        <NextLink data={data} gran={gran} hrefFor={hrefFor} t={t} />
        {data.latest && (
          <Link href={hrefFor(gran)} className="ms-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-muted hover:text-ink">
            {t.reports.latest}
          </Link>
        )}
      </div>
    </div>
  );
}

function NextLink({ data, gran, hrefFor, t }: { data: Data; gran: Granularity; hrefFor: (gran: Granularity, key?: string) => string; t: Dictionary }) {
  const next = data.nextKey;
  const cls = "grid size-9 place-items-center rounded-lg border border-line bg-panel";
  if (!next) {
    return (
      <span className={cn(cls, "text-line")} aria-hidden>
        <ChevronLeft size={16} className="ltr:rotate-180" />
      </span>
    );
  }
  return (
    <Link href={hrefFor(gran, next)} className={cn(cls, "text-muted hover:text-ink")} aria-label={t.reports.next}>
      <ChevronLeft size={16} className="ltr:rotate-180" />
    </Link>
  );
}

function Kpis({ data, currency, locale, t, gran }: { data: Data; currency: string; locale: Locale; t: Dictionary; gran: Granularity }) {
  const now = data.current;
  const before = data.prev;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {KPIS.map(({ key, kind, lowerIsBetter }) => {
        const v = now[key] as number | null;
        const approx = key === "reach" && now.reachApprox;
        const mixed = (key === "results" || key === "cpr") && data.resultsByType.length > 1;
        if (mixed) {
          return (
            <Card key={key} className="p-4">
              <p className="text-xs font-medium text-muted">{t.reports.kpi[key]}</p>
              <ul className="mt-1.5 space-y-1">
                {data.resultsByType.slice(0, 4).map((r) => (
                  <li key={r.type} className="flex items-baseline justify-between gap-2">
                    <span className="text-base font-extrabold ltr-text">
                      {key === "results" ? formatValue(r.results, "count", currency, locale) : formatValue(r.cpr, "moneyExact", currency, locale)}
                    </span>
                    <span className="truncate text-[11px] text-muted">{resultLabel(r.type, t) || t.reports.kpi.results}</span>
                  </li>
                ))}
              </ul>
            </Card>
          );
        }
        return (
          <Card key={key} className="p-4">
            <p className="flex items-center gap-1 text-xs font-medium text-muted">
              {t.reports.kpi[key]}
              {approx && (
                <span title={t.reports.reachApprox} className="text-subtle">
                  <Info size={12} />
                </span>
              )}
            </p>
            <p className="mt-1.5 text-xl font-extrabold tracking-tight">
              <span className="ltr-text">{approx ? "≈ " : ""}{formatValue(v, kind, currency, locale)}</span>
            </p>
            <div className="mt-1 h-4">
              {before.hasData && !(key === "reach" && (now.reachApprox || before.reachApprox)) && <Delta now={v} before={before[key] as number | null} lowerIsBetter={lowerIsBetter} t={t} gran={gran} />}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

/**
 * One-series bar chart. Bars are plain HTML so they inherit the page's
 * direction and fonts; each bar carries a hover tooltip and an accessible label.
 */
function Bars({
  points,
  format,
  highlight,
  label,
}: {
  points: { key: string; label: string; value: number; tooltip: string }[];
  format: (n: number) => string;
  highlight?: string;
  label: string;
}) {
  const max = Math.max(...points.map((p) => p.value), 0);
  const many = points.length > 16;
  return (
    <div className="px-5 pb-4 pt-2">
      <div className="relative h-40" role="img" aria-label={label}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-line" />
        <span className="pointer-events-none absolute -top-2 end-0 bg-panel ps-1 text-[10px] text-subtle ltr-text">{max > 0 ? format(max) : ""}</span>
        <div className="absolute inset-0 flex items-end gap-0.5 border-b border-line">
          {points.map((p) => {
            const h = max > 0 ? Math.max((p.value / max) * 100, p.value > 0 ? 2 : 0) : 0;
            const on = highlight ? p.key === highlight : true;
            return (
              <div key={p.key} className="group relative flex h-full flex-1 items-end justify-center">
                <div
                  className={cn("w-full max-w-10 rounded-t-[4px] transition-colors", on ? "bg-brand" : "bg-brand/30 group-hover:bg-brand/60")}
                  style={{ height: `${h}%` }}
                />
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] font-medium text-white shadow-lg group-hover:block">
                  {p.tooltip}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 flex gap-0.5">
        {points.map((p, i) => (
          <span key={p.key} className="flex-1 truncate text-center text-[10px] text-subtle">
            {!many || i % Math.ceil(points.length / 8) === 0 ? p.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function Charts({ data, gran, currency, locale, t }: { data: Data; gran: Granularity; currency: string; locale: Locale; t: Dictionary }) {
  const periodWord = gran === "month" ? t.reports.periodMonth : t.reports.periodWeek;
  const pts = (pick: (d: Derived) => number, show: (n: number) => string) =>
    data.trend.map(({ period, totals }) => ({
      key: period.key,
      label: shortLabel(gran, period, locale),
      value: pick(totals),
      tooltip: `${periodLabel(gran, period, locale, t)}: ${show(pick(totals))}`,
    }));
  const money = (n: number) => formatMoney(n, currency, locale);
  const count = (n: number) => formatNumber(n, locale);
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={fmt(t.reports.trendSpend, { period: periodWord })} />
          <Bars points={pts((d) => d.spend, money)} format={(n) => formatCompact(n, locale)} highlight={data.period.key} label={fmt(t.reports.trendSpend, { period: periodWord })} />
        </Card>
        <Card>
          <CardHeader title={fmt(t.reports.trendClicks, { period: periodWord })} />
          <Bars points={pts((d) => d.link_clicks, count)} format={(n) => formatCompact(n, locale)} highlight={data.period.key} label={fmt(t.reports.trendClicks, { period: periodWord })} />
        </Card>
      </div>
      {data.days.length > 1 && (
        <Card>
          <CardHeader title={t.reports.dailySpend} />
          <Bars
            points={data.days.map((d) => ({
              key: d.day,
              label: String(Number(d.day.slice(8))),
              value: d.totals.spend,
              tooltip: `${formatDay(d.day, locale)}: ${money(d.totals.spend)} · ${t.reports.kpi.link_clicks} ${count(d.totals.link_clicks)}`,
            }))}
            format={(n) => formatCompact(n, locale)}
            label={t.reports.dailySpend}
          />
        </Card>
      )}
    </div>
  );
}

function Campaigns({ data, currency, locale, t }: { data: Data; currency: string; locale: Locale; t: Dictionary }) {
  if (data.campaigns.length === 0) return null;
  const th = "px-4 py-2.5 text-start text-[11px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap";
  const td = "px-4 py-3 whitespace-nowrap ltr-text text-end";
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t.reports.campaigns} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-line bg-canvas">
            <tr>
              <th className={th}>{t.reports.campaign}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.results}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.cpr}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.spend}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.impressions}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.link_clicks}</th>
              <th className={cn(th, "text-end")}>{t.reports.kpi.ctr}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.campaigns.map((c) => (
              <tr key={`${c.platform}:${c.campaign}`} className="hover:bg-canvas/60">
                <td className="max-w-72 px-4 py-3">
                  <p className="truncate font-semibold" title={c.campaign}>{c.campaign || t.reports.noCampaign}</p>
                  <p className="flex items-center gap-1.5 truncate text-[11px] text-muted">
                    {data.byPlatform.length > 0 && (
                      <>
                        <PlatformDot platform={c.platform} />
                        {t.reports.platforms[c.platform as keyof typeof t.reports.platforms] ?? c.platform}
                        {c.result_type && " · "}
                      </>
                    )}
                    {c.result_type && resultLabel(c.result_type, t)}
                  </p>
                </td>
                <td className={cn(td, "font-semibold")}>{formatNumber(c.results, locale)}</td>
                <td className={td}>{formatMoneyExact(c.cpr, currency, locale)}</td>
                <td className={td}>{formatMoney(c.spend, currency, locale)}</td>
                <td className={td}>{formatNumber(c.impressions, locale)}</td>
                <td className={td}>{formatNumber(c.link_clicks, locale)}</td>
                <td className={td}>{c.ctr === null ? "–" : `${formatNumber(c.ctr, locale, 2)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function AdDashboard({
  data,
  gran,
  currency,
  locale,
  t,
  hrefFor,
  emptyText,
  emptyHint,
}: {
  data: Data;
  gran: Granularity;
  currency: string;
  locale: Locale;
  t: Dictionary;
  hrefFor: (gran: Granularity, key?: string) => string;
  emptyText: string;
  emptyHint?: string;
}) {
  return (
    <div className="space-y-6">
      <Toolbar data={data} gran={gran} hrefFor={hrefFor} locale={locale} t={t} />
      {gran === "week" && data.coarse && !data.current.hasData && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <Info size={14} className="mt-0.5 shrink-0" />
          {t.reports.coarseHint}
        </p>
      )}
      {data.current.hasData ? (
        <>
          <Kpis data={data} currency={currency} locale={locale} t={t} gran={gran} />
          <ByPlatform data={data} currency={currency} locale={locale} t={t} />
          <Charts data={data} gran={gran} currency={currency} locale={locale} t={t} />
          <Campaigns data={data} currency={currency} locale={locale} t={t} />
        </>
      ) : (
        <Card>
          <EmptyState icon={<BarChart3 size={20} />} title={emptyText} hint={emptyHint} />
        </Card>
      )}
    </div>
  );
}
