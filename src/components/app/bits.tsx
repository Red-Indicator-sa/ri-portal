import Link from "next/link";
import { Activity } from "lucide-react";
import { Avatar, Badge, EmptyState } from "@/components/ui";
import { describeActivity } from "@/lib/activity";
import { fmt, formatDate, formatRelative, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { ActivityEntry, Client, ClientStatus } from "@/lib/types";
import { cn } from "@/lib/cn";

export function StatusBadge({ status, t }: { status: ClientStatus; t: Dictionary }) {
  const tone = status === "active" ? "green" : status === "onboarding" ? "blue" : status === "paused" ? "amber" : "neutral";
  return (
    <Badge tone={tone}>
      <span
        className={cn(
          "size-1.5 rounded-full",
          tone === "green" && "bg-emerald-500",
          tone === "blue" && "bg-sky-500",
          tone === "amber" && "bg-amber-500",
          tone === "neutral" && "bg-subtle",
        )}
      />
      {t.status[status]}
    </Badge>
  );
}

export function clientName(client: Pick<Client, "name" | "name_ar">, locale: Locale) {
  return locale === "ar" && client.name_ar ? client.name_ar : client.name;
}

export function ClientLogo({ client, size = 40 }: { client: Pick<Client, "name" | "logo_url" | "brand_color">; size?: number }) {
  if (client.logo_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={client.logo_url}
        alt=""
        className="shrink-0 rounded-xl border border-line bg-white object-contain p-1"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-xl font-extrabold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, background: client.brand_color ?? "#111111" }}
    >
      {client.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function ActivityFeed({
  entries,
  t,
  locale,
  showClient = false,
  markInternal = false,
  emptyText,
}: {
  entries: ActivityEntry[];
  t: Dictionary;
  locale: Locale;
  showClient?: boolean;
  markInternal?: boolean;
  emptyText: string;
}) {
  if (entries.length === 0) return <EmptyState icon={<Activity size={20} />} title={emptyText} />;
  return (
    <ol className="relative">
      {entries.map((entry, i) => (
        <li key={entry.id} className="relative flex gap-3 px-5 py-3.5">
          {i < entries.length - 1 && <span aria-hidden className="absolute start-[37px] top-12 bottom-0 w-px bg-line" />}
          <Avatar name={entry.actor?.full_name || t.activity.system} size={34} color={entry.actor ? "#111111" : "#9a9a9a"} />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-ink">
              {describeActivity(entry, t)}
              {showClient && entry.client && (
                <>
                  {" · "}
                  <Link href={`/clients/${entry.client.id}`} className="font-semibold hover:text-brand">
                    {clientName(entry.client, locale)}
                  </Link>
                </>
              )}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {entry.actor?.full_name ? fmt(t.activity.by, { name: entry.actor.full_name }) + " · " : ""}
              <time dateTime={entry.created_at} title={formatDate(entry.created_at, locale, true)}>
                {formatRelative(entry.created_at, locale, t.time.justNow)}
              </time>
              {markInternal && !entry.visible_to_client && (
                <span className="ms-2 rounded bg-canvas px-1.5 py-px text-[10px] font-semibold text-muted">
                  {t.activity.internalOnly}
                </span>
              )}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
