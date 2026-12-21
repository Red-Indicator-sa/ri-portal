import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Plus, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/i18n/config";
import { listClients, loginsOf, teamOf } from "@/lib/data";
import { Avatar, Button, ButtonLink, Card, EmptyState, Input, PageHeader, Select } from "@/components/ui";
import { ClientLogo, StatusBadge, clientName } from "@/components/app/bits";
import { CLIENT_STATUSES, type ClientStatus } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.clients.title };
}

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  const user = await requireStaff();
  const { locale, t } = await getI18n();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = (CLIENT_STATUSES as string[]).includes(String(sp.status)) ? (sp.status as ClientStatus) : "";
  const clients = await listClients({ q, status });

  return (
    <>
      <PageHeader
        title={t.clients.title}
        description={t.clients.subtitle}
        actions={
          user.role === "admin" && (
            <ButtonLink href="/clients/new">
              <Plus size={16} />
              {t.clients.new}
            </ButtonLink>
          )
        }
      />

      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1">
          <Search size={16} className="pointer-events-none absolute inset-y-0 start-3 my-auto text-subtle" />
          <Input name="q" defaultValue={q} placeholder={t.clients.searchPlaceholder} className="ps-9" />
        </div>
        <Select name="status" defaultValue={status} className="w-auto min-w-40">
          <option value="">{t.common.all}</option>
          {CLIENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t.status[s]}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="dark">
          {t.common.search}
        </Button>
      </form>

      <Card className="overflow-hidden">
        {clients.length === 0 ? (
          <EmptyState
            icon={<Building2 size={20} />}
            title={t.clients.empty}
            hint={!q && !status ? t.clients.emptyHint : undefined}
            action={
              user.role === "admin" && !q && !status ? (
                <ButtonLink href="/clients/new">
                  <Plus size={16} />
                  {t.clients.new}
                </ButtonLink>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line bg-canvas/50 text-start text-xs text-muted">
                  <th className="px-5 py-3 text-start font-medium">{t.clients.name.split(" (")[0]}</th>
                  <th className="px-3 py-3 text-start font-medium">{t.clients.status}</th>
                  <th className="px-3 py-3 text-start font-medium">{t.clients.team}</th>
                  <th className="px-3 py-3 text-start font-medium">{t.clients.logins}</th>
                  <th className="px-5 py-3 text-end font-medium">{t.clients.monthlyBudget}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {clients.map((c) => {
                  const team = teamOf(c);
                  return (
                    <tr key={c.id} className="group transition-colors hover:bg-canvas/60">
                      <td className="px-5 py-3">
                        <Link href={`/clients/${c.id}`} className="flex items-center gap-3">
                          <ClientLogo client={c} size={36} />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold group-hover:text-brand">{clientName(c, locale)}</span>
                            <span className="block truncate text-xs text-muted">{c.industry || "—"}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={c.status} t={t} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex -space-x-2 rtl:space-x-reverse">
                          {team.slice(0, 4).map((m) => (
                            <span key={m.user_id} title={m.profile?.full_name} className="rounded-full ring-2 ring-white">
                              <Avatar name={m.profile?.full_name ?? "?"} size={28} color={m.is_lead ? "#E31B22" : "#111111"} />
                            </span>
                          ))}
                          {team.length === 0 && <span className="text-xs text-subtle">—</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-muted tabular-nums">{loginsOf(c).length}</td>
                      <td className="px-5 py-3 text-end font-medium tabular-nums">
                        {formatMoney(c.monthly_budget, c.currency, locale) || <span className="text-subtle">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
