import type { Metadata } from "next";
import { zonedDayKey } from "@/lib/time";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { listRequests, upcomingMeetings } from "@/lib/requests";
import { Card, CardHeader, PageHeader, Tabs } from "@/components/ui";
import { RequestList } from "@/components/requests/request-list";
import { MeetingsList } from "@/components/requests/meetings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.requests.title };
}

export default async function RequestsPage({ searchParams }: PageProps<"/requests">) {
  await requireStaff();
  const sp = await searchParams;
  const { locale, t } = await getI18n();
  const all = sp.view === "all";
  const [requests, meetings] = await Promise.all([
    listRequests(all ? {} : { statuses: ["open", "proposed"] }),
    upcomingMeetings(),
  ]);
  return (
    <>
      <PageHeader title={t.requests.title} description={t.requests.staffSubtitle} />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div>
          <Tabs
            items={[
              { href: "/requests", label: t.requests.openOnly, active: !all },
              { href: "/requests?view=all", label: t.requests.all, active: all },
            ]}
          />
          <Card>
            <RequestList
              requests={requests}
              mode="staff"
              t={t}
              locale={locale}
              showClient
              canManage={() => true}
              planHref={(r) => `/clients/${r.client_id}?tab=plan${r.preferred_at ? `&month=${zonedDayKey(r.preferred_at).slice(0, 7)}` : ""}`}
            />
          </Card>
        </div>
        <Card className="self-start">
          <CardHeader title={t.requests.upcoming} />
          <MeetingsList meetings={meetings} t={t} locale={locale} showClient />
        </Card>
      </div>
    </>
  );
}
