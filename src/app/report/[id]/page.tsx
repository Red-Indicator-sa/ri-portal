import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getClient } from "@/lib/data";
import { getI18n } from "@/lib/i18n/server";
import { fmt, formatCompact, formatDate, formatDay, formatMoney, formatMoneyExact, formatNumber, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { Derived } from "@/lib/reports/data";
import type { Granularity, Period } from "@/lib/reports/periods";
import { loadDashboard } from "@/lib/reports/view";
import { loadReportExtras, type ReportExtras } from "@/lib/reports/extras";
import { PLATFORM_COLOR, periodLabel, resultLabel } from "@/components/reports/dashboard";
import { ClientLogo, clientName } from "@/components/app/bits";
import { goalsOf } from "@/lib/health";
import { GoalsPanel, goalLabel, hasGoals } from "@/components/reports/goals";
import { PrintButton } from "@/components/reports/print-button";
import { cn } from "@/lib/cn";
import "./report.css";

type Data = Awaited<ReturnType<typeof loadDashboard>>["data"];

async function load(id: string, sp: Record<string, string | string[] | undefined>) {
  const user = await requireUser();
  const client = await getClient(id);
  if (!client) notFound();
  // The report is something the client keeps, so it only shows numbers shared with them.
  const dash = await loadDashboard(client.id, sp, { sharedOnly: true });
  return { user, client, dash };
}

export async function generateMetadata({ params, searchParams }: PageProps<"/report/[id]">): Promise<Metadata> {
  const { id } = await params;
  const { client, dash } = await load(id, await searchParams);
  const { t } = await getI18n();
  // The browser uses the title as the PDF's file name.
  return { title: { absolute: `Red Indicator - ${client.name} - ${dash.data.period.key} - ${t.report.fileWord}` } };
}

export default async function ReportPage({ params, searchParams }: PageProps<"/report/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { user, client, dash } = await load(id, sp);
  const { locale, t } = await getI18n();
  const { gran, data, currency, platform } = dash;
  const extras = await loadReportExtras(client.id, data.period, gran === "month");
  const name = clientName(client, locale);
  const back = user.role === "client" ? `/portal/reports?view=${gran}&period=${data.period.key}` : `/clients/${client.id}?tab=reports&view=${gran}&period=${data.period.key}&platform=${platform}`;
  const logo = (tone: "white" | "light") => `/brand/ri-horizontal-${locale === "ar" ? "ar" : "en"}-${tone}.svg`;
  const scope = platform === "all" ? t.reports.allPlatforms : t.reports.platforms[platform];
  const period = periodLabel(gran, data.period, locale, t);

  return (
    <div className="report-root">
      <div className="report-toolbar print:hidden">
        <Link href={back} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
          <ArrowRight size={15} className="ltr:rotate-180" />
          {t.report.back}
        </Link>
        <div className="flex items-center gap-3">
          <p className="hidden text-xs text-muted sm:block">{t.report.printHint}</p>
          <PrintButton label={t.report.save} />
        </div>
      </div>

      {/* Cover */}
      <section className="sheet cover">
        <div className="cover-glow" aria-hidden />
        <header className="flex items-start justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo("white")} alt="Red Indicator" className="h-11 w-auto" />
          <span className="cover-chip">{gran === "month" ? t.report.monthly : t.report.weekly}</span>
        </header>
        <div className="relative mt-auto">
          <div className="mb-8 h-1.5 w-24 rounded-full bg-brand" />
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-white/50">{t.report.coverKicker}</p>
          <h1 className="mt-3 text-[44px] font-extrabold leading-tight text-white">{t.report.coverTitle}</h1>
          <p className="mt-2 text-2xl font-bold text-brand">{period}</p>
          <p className="mt-1 text-sm text-white/60">{scope}</p>
          <div className="mt-14 flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-5">
            <ClientLogo client={client} size={64} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-white/50">{t.report.preparedFor}</p>
              <p className="mt-1 text-2xl font-extrabold text-white">{name}</p>
            </div>
          </div>
        </div>
        <footer className="relative mt-16 flex items-end justify-between border-t border-white/10 pt-5 text-xs text-white/50">
          <span>{fmt(t.report.issued, { date: formatDate(new Date(), locale) })}</span>
          <span className="ltr-text">red-indicator.com</span>
        </footer>
      </section>

      {/* Body */}
      <section className="sheet body">
        <header className="report-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo("light")} alt="Red Indicator" className="h-7 w-auto" />
          <div className="text-end">
            <p className="text-sm font-bold">{name}</p>
            <p className="text-xs text-muted">
              {period} · {scope}
            </p>
          </div>
        </header>

        {data.current.hasData ? (
          <>
            <Summary data={data} gran={gran} currency={currency} locale={locale} t={t} />
            <Kpis data={data} gran={gran} currency={currency} locale={locale} t={t} />
            {gran === "month" && (platform === "all" || dash.withData.length <= 1) && hasGoals(goalsOf(client, data.current, data.period, data.latest, data.campaigns)) && (
              <div className="avoid-break">
                <SectionTitle>{t.goals.title}</SectionTitle>
                <GoalsPanel goals={goalsOf(client, data.current, data.period, data.latest, data.campaigns)} currency={currency} locale={locale} t={t} label={goalLabel(client, t)} className="block-card shadow-none" />
              </div>
            )}
            <Platforms data={data} currency={currency} locale={locale} t={t} />
            <Trend data={data} gran={gran} currency={currency} locale={locale} t={t} />
            <Campaigns data={data} currency={currency} locale={locale} t={t} />
          </>
        ) : (
          <div className="block-card mt-8 p-8 text-center text-sm text-muted">{t.report.noAds}</div>
        )}

        <ContentBlock extras={extras} locale={locale} t={t} />

        <footer className="report-foot">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/ri-mark-light.svg" alt="" className="h-6 w-auto" />
            <div>
              <p className="text-xs font-bold">{t.report.agency}</p>
              <p className="text-[11px] text-muted">{fmt(t.report.confidential, { client: name })}</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-brand ltr-text">red-indicator.com</span>
        </footer>
      </section>
    </div>
  );
}

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-3 mt-9 flex items-baseline justify-between gap-4">
      <h2 className="flex items-center gap-2.5 text-lg font-extrabold">
        <span className="h-5 w-1 rounded-full bg-brand" />
        {children}
      </h2>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

const pct = (now: number | null, before: number | null) => {
  if (now === null || before === null || before === 0) return null;
  const c = ((now - before) / Math.abs(before)) * 100;
  return Number.isFinite(c) ? c : null;
};

function Summary({ data, gran, currency, locale, t }: { data: Data; gran: Granularity; currency: string; locale: Locale; t: Dictionary }) {
  const c = data.current;
  const names = data.byPlatform.filter((p) => p.spend > 0).map((p) => t.reports.platforms[p.platform as keyof typeof t.reports.platforms] ?? p.platform);
  const spendChange = data.prev.hasData ? pct(c.spend, data.prev.spend) : null;
  const top = [...data.campaigns].sort((a, b) => b.results - a.results)[0];
  const periodWord = gran === "month" ? t.reports.periodMonth : t.reports.periodWeek;
  const mixed = data.resultsByType.length > 1;
  return (
    <>
      <SectionTitle>{t.report.summary}</SectionTitle>
      <div className="summary-card">
        <p className="text-[15px] leading-8">
          {fmt(mixed ? t.report.summaryLineMixed : t.report.summaryLine, {
            spend: formatMoney(c.spend, currency, locale),
            results: formatNumber(c.results, locale),
            clicks: formatNumber(c.link_clicks, locale),
            impressions: formatCompact(c.impressions, locale),
          })}
          {names.length > 1 && ` ${fmt(t.report.summaryPlatforms, { platforms: new Intl.ListFormat(locale, { type: "conjunction" }).format(names) })}`}
          {spendChange !== null &&
            ` ${fmt(spendChange >= 0 ? t.report.summaryUp : t.report.summaryDown, { pct: `${Math.abs(spendChange).toFixed(0)}%`, period: periodWord })}`}
        </p>
        {top && top.results > 0 && !mixed && (
          <p className="mt-2 text-sm text-muted">
            {fmt(t.report.topCampaign, { name: top.campaign || t.reports.noCampaign, results: formatNumber(top.results, locale) })}
            {top.result_type ? ` (${resultLabel(top.result_type, t)})` : ""}
          </p>
        )}
      </div>
    </>
  );
}

type MetricKey = "spend" | "results" | "cpr" | "reach" | "impressions" | "link_clicks" | "ctr" | "cpm";
const KPIS: { key: MetricKey; kind: "money" | "moneyExact" | "count" | "percent"; lowerIsBetter?: boolean }[] = [
  { key: "spend", kind: "money" },
  { key: "results", kind: "count" },
  { key: "cpr", kind: "moneyExact", lowerIsBetter: true },
  { key: "link_clicks", kind: "count" },
  { key: "impressions", kind: "count" },
  { key: "reach", kind: "count" },
  { key: "ctr", kind: "percent" },
  { key: "cpm", kind: "moneyExact", lowerIsBetter: true },
];

function show(v: number | null, kind: (typeof KPIS)[number]["kind"], currency: string, locale: Locale) {
  if (v === null) return "–";
  if (kind === "money") return formatMoney(v, currency, locale);
  if (kind === "moneyExact") return formatMoneyExact(v, currency, locale);
  if (kind === "percent") return `${formatNumber(v, locale, 2)}%`;
  return v >= 1_000_000 ? formatCompact(v, locale) : formatNumber(v, locale);
}

function Kpis({ data, gran, currency, locale, t }: { data: Data; gran: Granularity; currency: string; locale: Locale; t: Dictionary }) {
  const periodWord = gran === "month" ? t.reports.periodMonth : t.reports.periodWeek;
  const mixed = data.resultsByType.length > 1;
  return (
    <>
      <SectionTitle hint={data.prev.hasData ? fmt(t.reports.vsPrevious, { period: periodWord }) : undefined}>{t.report.keyNumbers}</SectionTitle>
      <div className="grid grid-cols-4 gap-3">
        {KPIS.map(({ key, kind, lowerIsBetter }, i) => {
          const main = mixed && (key === "results" || key === "cpr") ? data.resultsByType[0] : null;
          const v = main ? (key === "results" ? main.results : main.cpr) : (data.current[key] as number | null);
          const approx = key === "reach" && data.current.reachApprox;
          const change = data.prev.hasData && key !== "reach" && !main ? pct(v, data.prev[key] as number | null) : null;
          const good = change === null || Math.abs(change) < 0.5 ? null : lowerIsBetter ? change < 0 : change > 0;
          return (
            <div key={key} className={cn("block-card p-4", i === 0 && "kpi-hero")}>
              <p className={cn("text-[11px] font-semibold", i === 0 ? "text-white/70" : "text-muted")}>{t.reports.kpi[key]}</p>
              <p className="mt-1.5 text-[20px] font-extrabold leading-tight tracking-tight">
                <span className="ltr-text">
                  {approx ? "≈ " : ""}
                  {show(v, kind, currency, locale)}
                </span>
              </p>
              <p className={cn("mt-1 h-4 text-[11px] font-semibold", good === null ? (i === 0 ? "text-white/60" : "text-muted") : good ? (i === 0 ? "text-white" : "text-emerald-700") : i === 0 ? "text-white" : "text-brand-dark")}>
                {main && <span className="font-medium">{resultLabel(main.type, t) || t.reports.kpi.results}</span>}
                {change !== null && <span className="ltr-text">{`${change >= 0 ? "▲ +" : "▼ "}${change.toFixed(Math.abs(change) < 10 ? 1 : 0)}%`}</span>}
              </p>
            </div>
          );
        })}
      </div>
      {data.resultsByType.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {data.resultsByType.slice(0, 6).map((r) => (
            <span key={r.type} className="rounded-full border border-line bg-white px-3 py-1 text-[11px]">
              <b className="ltr-text">{formatNumber(r.results, locale)}</b> {resultLabel(r.type, t) || t.reports.kpi.results}
              <span className="text-muted"> · {formatMoneyExact(r.cpr, currency, locale)}</span>
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function Platforms({ data, currency, locale, t }: { data: Data; currency: string; locale: Locale; t: Dictionary }) {
  const rows = data.byPlatform.filter((r) => r.spend > 0 || r.impressions > 0);
  if (rows.length < 2) return null;
  const total = rows.reduce((a, r) => a + r.spend, 0);
  return (
    <div className="avoid-break">
      <SectionTitle>{t.report.byPlatform}</SectionTitle>
      <div className="block-card p-5">
        {total > 0 && (
          <div className="mb-4 flex h-3.5 gap-[2px] overflow-hidden rounded-full">
            {rows.map((r) => (
              <div key={r.platform} style={{ width: `${(r.spend / total) * 100}%`, background: PLATFORM_COLOR[r.platform] ?? "#6b6b6b" }} />
            ))}
          </div>
        )}
        <table className="report-table">
          <thead>
            <tr>
              <th>{t.reports.platform}</th>
              <th>{t.reports.kpi.spend}</th>
              <th>{t.reports.spendShare}</th>
              <th>{t.reports.kpi.results}</th>
              <th>{t.reports.kpi.link_clicks}</th>
              <th>{t.reports.kpi.ctr}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.platform}>
                <td>
                  <span className="flex items-center gap-2 font-semibold">
                    <span className="size-2.5 rounded-full" style={{ background: PLATFORM_COLOR[r.platform] ?? "#6b6b6b" }} />
                    {t.reports.platforms[r.platform as keyof typeof t.reports.platforms] ?? r.platform}
                  </span>
                </td>
                <td className="font-semibold">{formatMoney(r.spend, currency, locale)}</td>
                <td>{total > 0 ? `${formatNumber((r.spend / total) * 100, locale, 0)}%` : "–"}</td>
                <td>{formatNumber(r.results, locale)}</td>
                <td>{formatNumber(r.link_clicks, locale)}</td>
                <td>{r.ctr === null ? "–" : `${formatNumber(r.ctr, locale, 2)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Bars({ points, current, format }: { points: { key: string; label: string; value: number }[]; current?: string; format: (n: number) => string }) {
  const max = Math.max(...points.map((p) => p.value), 0);
  const many = points.length > 16;
  return (
    <div>
      <div className="flex h-32 items-end gap-[3px] border-b border-line">
        {points.map((p) => {
          const on = current ? p.key === current : true;
          const h = max > 0 ? Math.max((p.value / max) * 100, p.value > 0 ? 2 : 0) : 0;
          return (
            <div key={p.key} className="flex h-full flex-1 flex-col items-center justify-end">
              {on && current && p.value > 0 && <span className="mb-1 whitespace-nowrap text-[10px] font-bold ltr-text">{format(p.value)}</span>}
              <div className={cn("w-full max-w-9 rounded-t-[4px]", on ? "bg-brand" : "bg-[#f3b7b9]")} style={{ height: `${h}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {points.map((p, i) => (
          <span key={p.key} className="flex-1 truncate text-center text-[10px] text-muted">
            {!many || i % Math.ceil(points.length / 8) === 0 ? p.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function shortLabel(gran: Granularity, p: Period, locale: Locale) {
  if (gran === "week") return formatDay(p.start, locale);
  const [y, m] = p.key.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

function Trend({ data, gran, currency, locale, t }: { data: Data; gran: Granularity; currency: string; locale: Locale; t: Dictionary }) {
  const periodWord = gran === "month" ? t.reports.periodMonth : t.reports.periodWeek;
  const pts = (pick: (d: Derived) => number) => data.trend.map(({ period, totals }) => ({ key: period.key, label: shortLabel(gran, period, locale), value: pick(totals) }));
  return (
    <div className="avoid-break">
      <SectionTitle>{t.report.trend}</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <div className="block-card p-4">
          <p className="mb-3 text-xs font-bold">{fmt(t.reports.trendSpend, { period: periodWord })}</p>
          <Bars points={pts((d) => d.spend)} current={data.period.key} format={(n) => formatMoney(n, currency, locale)} />
        </div>
        <div className="block-card p-4">
          <p className="mb-3 text-xs font-bold">{fmt(t.reports.trendClicks, { period: periodWord })}</p>
          <Bars points={pts((d) => d.link_clicks)} current={data.period.key} format={(n) => formatNumber(n, locale)} />
        </div>
      </div>
      {data.days.length > 1 && (
        <div className="block-card mt-3 p-4">
          <p className="mb-3 text-xs font-bold">{t.reports.dailySpend}</p>
          <Bars points={data.days.map((d) => ({ key: d.day, label: String(Number(d.day.slice(8))), value: d.totals.spend }))} format={(n) => formatMoney(n, currency, locale)} />
        </div>
      )}
    </div>
  );
}

function Campaigns({ data, currency, locale, t }: { data: Data; currency: string; locale: Locale; t: Dictionary }) {
  if (data.campaigns.length === 0) return null;
  const rows = [...data.campaigns].sort((a, b) => b.spend - a.spend);
  const multi = data.byPlatform.length > 1;
  return (
    <>
      <SectionTitle hint={fmt(t.report.campaignCount, { count: formatNumber(rows.length, locale) })}>{t.reports.campaigns}</SectionTitle>
      <div className="block-card overflow-hidden">
        <table className="report-table">
          <thead>
            <tr>
              <th>{t.reports.campaign}</th>
              <th>{t.reports.kpi.results}</th>
              <th>{t.reports.kpi.cpr}</th>
              <th>{t.reports.kpi.spend}</th>
              <th>{t.reports.kpi.link_clicks}</th>
              <th>{t.reports.kpi.ctr}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={`${c.platform}:${c.campaign}`}>
                <td className="max-w-64">
                  <p className="font-semibold leading-snug">{c.campaign || t.reports.noCampaign}</p>
                  <p className="flex items-center gap-1.5 text-[10px] text-muted">
                    {multi && (
                      <>
                        <span className="size-1.5 rounded-full" style={{ background: PLATFORM_COLOR[c.platform] ?? "#6b6b6b" }} />
                        {t.reports.platforms[c.platform as keyof typeof t.reports.platforms] ?? c.platform}
                        {c.result_type && " · "}
                      </>
                    )}
                    {c.result_type && resultLabel(c.result_type, t)}
                  </p>
                </td>
                <td className="font-semibold">{formatNumber(c.results, locale)}</td>
                <td>{formatMoneyExact(c.cpr, currency, locale)}</td>
                <td>{formatMoney(c.spend, currency, locale)}</td>
                <td>{formatNumber(c.link_clicks, locale)}</td>
                <td>{c.ctr === null ? "–" : `${formatNumber(c.ctr, locale, 2)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ContentBlock({ extras, locale, t }: { extras: ReportExtras; locale: Locale; t: Dictionary }) {
  const tiles = [
    { label: t.report.postsPublished, value: formatNumber(extras.posts.published, locale) },
    { label: t.report.postsApproved, value: formatNumber(extras.posts.approved, locale) },
    extras.plan
      ? { label: t.report.ideasApproved, value: fmt(t.report.ofTotal, { n: formatNumber(extras.plan.approved, locale), total: formatNumber(extras.plan.total, locale) }) }
      : { label: t.report.postsInReview, value: formatNumber(extras.posts.inReview, locale) },
    { label: t.report.meetings, value: formatNumber(extras.meetings, locale) },
  ];
  return (
    <div className="avoid-break">
      <SectionTitle>{t.report.content}</SectionTitle>
      <div className="grid grid-cols-4 gap-3">
        {tiles.map((x) => (
          <div key={x.label} className="block-card p-4">
            <p className="text-[11px] font-semibold text-muted">{x.label}</p>
            <p className="mt-1.5 text-[22px] font-extrabold">{x.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
