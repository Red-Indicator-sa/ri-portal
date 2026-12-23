import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { listClients } from "@/lib/data";
import { listPosts, withCovers } from "@/lib/content";
import { monthKey, monthRange } from "@/lib/time";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { MonthCalendar, PostRow, StatusLegend } from "@/components/content/bits";
import { ClientLogo, clientName } from "@/components/app/bits";
import { cn } from "@/lib/cn";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.content.title };
}

export default async function ContentPage({ searchParams }: PageProps<"/content">) {
  await requireStaff();
  const { locale, t } = await getI18n();
  const sp = await searchParams;
  const month = monthKey(typeof sp.month === "string" ? sp.month : null);
  const clients = (await listClients()).filter((c) => c.status !== "archived");
  const clientId = typeof sp.client === "string" && clients.some((c) => c.id === sp.client) ? sp.client : undefined;

  const range = monthRange(month);
  const [posts, attention] = await Promise.all([
    listPosts({ clientId, ...range }),
    listPosts({ clientId, statuses: ["changes_requested", "pending_review"], limit: 20 }).then(withCovers),
  ]);
  const unscheduled = await withCovers(posts.filter((p) => !p.scheduled_at));

  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { month, client: clientId, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/content?${p.toString()}`;
  };
  const changes = attention.filter((p) => p.status === "changes_requested");
  const waiting = attention.filter((p) => p.status === "pending_review");

  return (
    <>
      <PageHeader
        title={t.content.title}
        description={t.content.subtitle}
        actions={
          clientId ? (
            <ButtonLink href={`/clients/${clientId}/content/new`}>
              <Plus size={16} />
              {t.content.newPost}
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="mb-5 flex flex-wrap gap-2">
        <Link
          href={qs({ client: undefined })}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm font-semibold",
            !clientId ? "border-ink bg-ink text-white" : "border-line bg-panel hover:bg-canvas",
          )}
        >
          {t.content.allClients}
        </Link>
        {clients.map((c) => (
          <Link
            key={c.id}
            href={qs({ client: c.id })}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold",
              c.id === clientId ? "border-ink bg-ink text-white" : "border-line bg-panel hover:bg-canvas",
            )}
          >
            <ClientLogo client={c} size={20} />
            {clientName(c, locale)}
          </Link>
        ))}
      </div>

      {clients.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarDays size={20} />} title={t.dashboard.noClients} />
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            <Card className="overflow-hidden">
              <MonthCalendar
                month={month}
                posts={posts}
                t={t}
                locale={locale}
                showClient={!clientId}
                hrefForPost={(id) => `/content/${id}`}
                hrefForMonth={(m) => qs({ month: m })}
              />
              <div className="border-t border-line px-5 py-3">
                <StatusLegend t={t} />
              </div>
            </Card>

            {unscheduled.length > 0 && (
              <Card>
                <CardHeader title={t.content.unscheduled} />
                <div className="divide-y divide-line">
                  {unscheduled.map((p) => (
                    <PostRow key={p.id} post={p} href={`/content/${p.id}`} t={t} locale={locale} showClient={!clientId} />
                  ))}
                </div>
              </Card>
            )}
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader title={t.content.changesRequested} />
              {changes.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-muted">{t.content.nothingPending}</p>
              ) : (
                <div className="divide-y divide-line">
                  {changes.map((p) => (
                    <PostRow key={p.id} post={p} href={`/content/${p.id}`} t={t} locale={locale} showClient />
                  ))}
                </div>
              )}
            </Card>
            <Card>
              <CardHeader title={t.content.awaitingClient} />
              {waiting.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-muted">{t.content.nothingPending}</p>
              ) : (
                <div className="divide-y divide-line">
                  {waiting.map((p) => (
                    <PostRow key={p.id} post={p} href={`/content/${p.id}`} t={t} locale={locale} showClient />
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
