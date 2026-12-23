import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, ChevronLeft, ChevronRight } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { formatMoney, formatMoneyExact, formatMonth, formatNumber } from "@/lib/i18n/config";
import { listClients } from "@/lib/data";
import { clientsMonthSummary, getImportCurrency } from "@/lib/reports/data";
import { resolvePeriod, shiftPeriod } from "@/lib/reports/periods";
import { zonedDayKey } from "@/lib/time";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { ClientLogo, clientName } from "@/components/app/bits";
import { cn } from "@/lib/cn";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.reports.title };
}

export default async function ReportsOverviewPage({ searchParams }: PageProps<"/reports">) {
  await requireStaff();
  const sp = await searchParams;
  const { locale, t } = await getI18n();
  const today = zonedDayKey(new Date());
  const period = resolvePeriod("month", typeof sp.period === "string" ? sp.period : undefined, today);
  const prev = shiftPeriod("month", period, -1);
  const next = shiftPeriod("month", period, 1);

  const clients = await listClients();
  const [summary, currencies] = await Promise.all([
    clientsMonthSummary(clients.map((c) => c.id), period),
    Promise.all(clients.map(async (c) => [c.id, (await getImportCurrency(c.id, "meta")) ?? "SAR"] as const)).then(Object.fromEntries) as Promise<Record<string, string>>,
  ]);
  const rows = clients
    .map((c) => ({ client: c, s: summary[c.id] }))
    .sort((a, b) => (b.s?.spend ?? 0) - (a.s?.spend ?? 0));
  const any = rows.some((r) => r.s?.hasData);

  const th = "px-4 py-2.5 text-start text-[11px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap";
  const td = "px-4 py-3 whitespace-nowrap text-end ltr-text";
  const nav = "grid size-9 place-items-center rounded-lg border border-line bg-panel text-muted hover:text-ink";

  return (
    <>
      <PageHeader
        title={t.reports.title}
        description={t.reports.overviewSubtitle}
        actions={
          <div className="flex items-center gap-1">
            <Link href={`/reports?period=${prev.key}`} className={nav} aria-label={t.reports.previous}>
              <ChevronRight size={16} className="ltr:rotate-180" />
            </Link>
            <span className="min-w-36 px-2 text-center text-sm font-bold">{formatMonth(period.key, locale)}</span>
            {next.start <= today ? (
              <Link href={`/reports?period=${next.key}`} className={nav} aria-label={t.reports.next}>
                <ChevronLeft size={16} className="ltr:rotate-180" />
              </Link>
            ) : (
              <span className={cn(nav, "text-line hover:text-line")} aria-hidden>
                <ChevronLeft size={16} className="ltr:rotate-180" />
              </span>
            )}
          </div>
        }
      />
      <Card className="overflow-hidden">
        {clients.length === 0 ? (
          <EmptyState icon={<BarChart3 size={20} />} title={t.clients.empty} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-canvas">
                <tr>
                  <th className={th}>{t.reports.clientCol}</th>
                  <th className={cn(th, "text-end")}>{t.reports.kpi.spend}</th>
                  <th className={cn(th, "text-end")}>{t.reports.kpi.results}</th>
                  <th className={cn(th, "text-end")}>{t.reports.kpi.cpr}</th>
                  <th className={cn(th, "text-end")}>{t.reports.kpi.impressions}</th>
                  <th className={cn(th, "text-end")}>{t.reports.kpi.link_clicks}</th>
                  <th className={cn(th, "text-end")}>{t.reports.kpi.ctr}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ client, s }) => {
                  const cur = currencies[client.id] ?? "SAR";
                  const has = s?.hasData;
                  return (
                    <tr key={client.id} className="hover:bg-canvas/60">
                      <td className="px-4 py-3">
                        <Link href={`/clients/${client.id}?tab=reports&view=month&period=${period.key}`} className="flex items-center gap-3 font-semibold hover:text-brand">
                          <ClientLogo client={client} size={32} />
                          <span className="truncate">{clientName(client, locale)}</span>
                        </Link>
                      </td>
                      <td className={cn(td, "font-semibold")}>{has ? formatMoney(s.spend, cur, locale) : "–"}</td>
                      <td className={td}>{has ? formatNumber(s.results, locale) : "–"}</td>
                      <td className={td}>{has ? formatMoneyExact(s.cpr, cur, locale) : "–"}</td>
                      <td className={td}>{has ? formatNumber(s.impressions, locale) : "–"}</td>
                      <td className={td}>{has ? formatNumber(s.link_clicks, locale) : "–"}</td>
                      <td className={td}>{has && s.ctr !== null ? `${formatNumber(s.ctr, locale, 2)}%` : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!any && <p className="border-t border-line px-5 py-4 text-sm text-muted">{t.reports.noData}</p>}
          </div>
        )}
      </Card>
    </>
  );
}
