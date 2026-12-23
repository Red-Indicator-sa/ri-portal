import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmt, formatDate, formatRelative } from "@/lib/i18n/config";
import { describeActivity } from "@/lib/activity";
import { listNotifications, notificationHref } from "@/lib/notifications";
import { cn } from "@/lib/cn";
import { Avatar, Card, EmptyState, PageHeader } from "@/components/ui";
import { clientName } from "@/components/app/bits";
import { MarkRead } from "./mark-read";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.notifications.title };
}

export default async function NotificationsPage() {
  const user = await requireUser();
  const { locale, t } = await getI18n();
  const items = await listNotifications();
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHeader title={t.notifications.title} description={t.notifications.subtitle} />
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={<Bell size={20} />} title={t.notifications.empty} />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((n) => {
              const a = n.activity;
              if (!a) return null;
              const href = notificationHref(a, user.role);
              const body = (
                <div className={cn("flex gap-3 px-5 py-3.5 transition-colors", href && "hover:bg-canvas", !n.read_at && "bg-brand-soft/40")}>
                  <Avatar name={a.actor?.full_name || t.activity.system} size={34} color={a.actor ? "#111111" : "#9a9a9a"} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">
                      {describeActivity(a, t)}
                      {user.role !== "client" && a.client && <span className="font-semibold"> · {clientName(a.client, locale)}</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {a.actor?.full_name ? fmt(t.activity.by, { name: a.actor.full_name }) + " · " : ""}
                      <time dateTime={a.created_at} title={formatDate(a.created_at, locale, true)}>
                        {formatRelative(a.created_at, locale, t.time.justNow)}
                      </time>
                    </p>
                  </div>
                  {!n.read_at && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-label={t.notifications.unread} />}
                </div>
              );
              return <li key={n.id}>{href ? <Link href={href}>{body}</Link> : body}</li>;
            })}
          </ul>
        )}
      </Card>
      {unread > 0 && <MarkRead />}
    </>
  );
}
