import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock, Film, ImageIcon, Images } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmt, formatMonth, formatTime, formatLongDate, weekdayNames, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import { monthGrid, shiftMonth, zonedDayKey } from "@/lib/time";
import type { Platform, PostMedia, PostStatus } from "@/lib/types";
import type { PostWithMedia } from "@/lib/content";
import { clientName } from "@/components/app/bits";

export const STATUS_TONE: Record<PostStatus, "neutral" | "amber" | "red" | "green" | "blue"> = {
  draft: "neutral",
  pending_review: "amber",
  changes_requested: "red",
  approved: "green",
  published: "blue",
};

const DOT: Record<PostStatus, string> = {
  draft: "bg-subtle",
  pending_review: "bg-amber-500",
  changes_requested: "bg-brand",
  approved: "bg-emerald-500",
  published: "bg-sky-500",
};

export function PostStatusBadge({ status, t }: { status: PostStatus; t: Dictionary }) {
  return (
    <Badge tone={STATUS_TONE[status]}>
      <span className={cn("size-1.5 rounded-full", DOT[status])} />
      {t.postStatus[status]}
    </Badge>
  );
}

const PLATFORM_COLORS: Record<Platform, string> = {
  instagram: "#E1306C",
  facebook: "#1877F2",
  tiktok: "#111111",
  snapchat: "#E6C800",
  x: "#111111",
  linkedin: "#0A66C2",
  youtube: "#FF0000",
  other: "#6b6b6b",
};

export function PlatformChips({ platforms, t, size = "md" }: { platforms: Platform[]; t: Dictionary; size?: "sm" | "md" }) {
  if (platforms.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {platforms.map((p) => (
        <span
          key={p}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border border-line bg-panel font-semibold text-ink-2",
            size === "sm" ? "px-1.5 py-px text-[10px]" : "px-2 py-0.5 text-[11px]",
          )}
        >
          <span className="size-1.5 rounded-full" style={{ background: PLATFORM_COLORS[p] }} />
          {t.platforms[p]}
        </span>
      ))}
    </span>
  );
}

export function isVideo(m: Pick<PostMedia, "mime_type">) {
  return m.mime_type.startsWith("video/");
}

/** Square thumbnail of a post's first media item. */
export function PostCover({ post, size = 56 }: { post: PostWithMedia; size?: number }) {
  const m = post.content_media[0];
  const many = post.content_media.length > 1;
  return (
    <span
      className="relative grid shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-canvas text-subtle"
      style={{ width: size, height: size }}
    >
      {m?.url && !isVideo(m) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.url} alt="" className="size-full object-cover" loading="lazy" />
      ) : m?.url && isVideo(m) ? (
        <video src={`${m.url}#t=0.1`} muted preload="metadata" className="size-full object-cover" />
      ) : (
        <ImageIcon size={size * 0.36} />
      )}
      {m && (many || isVideo(m)) && (
        <span className="absolute end-1 top-1 grid size-5 place-items-center rounded bg-ink/70 text-white">
          {many ? <Images size={12} /> : <Film size={12} />}
        </span>
      )}
    </span>
  );
}

/** A row in a post list. */
export function PostRow({
  post,
  href,
  t,
  locale,
  showClient,
}: {
  post: PostWithMedia;
  href: string;
  t: Dictionary;
  locale: Locale;
  showClient?: boolean;
}) {
  return (
    <Link href={href} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-canvas">
      <PostCover post={post} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold">{post.title}</p>
          <PostStatusBadge status={post.status} t={t} />
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {showClient && post.client && <span className="font-semibold text-ink-2">{clientName(post.client, locale)}</span>}
          <span className="inline-flex items-center gap-1">
            <Clock size={12} />
            {post.scheduled_at ? formatLongDate(post.scheduled_at, locale) : t.content.unscheduled}
          </span>
          <span>{t.formats[post.format]}</span>
          <PlatformChips platforms={post.platforms} t={t} size="sm" />
        </p>
      </div>
    </Link>
  );
}

/** Month grid with each post on its publish day. */
export function MonthCalendar({
  month,
  posts,
  t,
  locale,
  hrefForPost,
  hrefForMonth,
  showClient,
}: {
  month: string;
  posts: PostWithMedia[];
  t: Dictionary;
  locale: Locale;
  hrefForPost: (id: string) => string;
  hrefForMonth: (month: string) => string;
  showClient?: boolean;
}) {
  const days = monthGrid(month);
  const today = zonedDayKey(new Date());
  const byDay = new Map<string, PostWithMedia[]>();
  for (const p of posts) {
    if (!p.scheduled_at) continue;
    const key = zonedDayKey(p.scheduled_at);
    byDay.set(key, [...(byDay.get(key) ?? []), p]);
  }
  const names = weekdayNames(locale);
  const MAX = 3;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-[15px] font-bold">{formatMonth(month, locale)}</h2>
        <div className="flex items-center gap-1">
          <Link
            href={hrefForMonth(shiftMonth(month, -1))}
            scroll={false}
            aria-label={t.content.prevMonth}
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
          >
            <ChevronLeft size={16} className="rtl:rotate-180" />
          </Link>
          <Link
            href={hrefForMonth(today.slice(0, 7))}
            scroll={false}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-muted hover:bg-canvas hover:text-ink"
          >
            {t.content.today}
          </Link>
          <Link
            href={hrefForMonth(shiftMonth(month, 1))}
            scroll={false}
            aria-label={t.content.nextMonth}
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
          >
            <ChevronRight size={16} className="rtl:rotate-180" />
          </Link>
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[700px] grid-cols-7">
          {names.map((n) => (
            <div key={n} className="border-b border-line px-2 py-2 text-center text-[11px] font-semibold text-muted">
              {n}
            </div>
          ))}
          {days.map((day, i) => {
            const inMonth = day.startsWith(month);
            const items = byDay.get(day) ?? [];
            return (
              <div
                key={day}
                className={cn(
                  "min-h-28 border-line p-1.5",
                  i % 7 !== 6 && "border-e",
                  i < days.length - 7 && "border-b",
                  !inMonth && "bg-canvas/60",
                )}
              >
                <div className="mb-1 flex justify-end">
                  <span
                    className={cn(
                      "grid size-6 place-items-center rounded-full text-[11px] font-semibold tabular-nums",
                      day === today ? "bg-brand text-white" : inMonth ? "text-ink-2" : "text-subtle",
                    )}
                  >
                    {Number(day.slice(8))}
                  </span>
                </div>
                <div className="space-y-1">
                  {items.slice(0, MAX).map((p) => (
                    <Link
                      key={p.id}
                      href={hrefForPost(p.id)}
                      title={p.title}
                      className={cn(
                        "block rounded-md border-s-[3px] bg-panel px-1.5 py-1 text-[11px] leading-tight shadow-[var(--shadow-card)] ring-1 ring-line transition hover:ring-ink/30",
                        p.status === "draft" && "border-s-subtle",
                        p.status === "pending_review" && "border-s-amber-500",
                        p.status === "changes_requested" && "border-s-brand",
                        p.status === "approved" && "border-s-emerald-500",
                        p.status === "published" && "border-s-sky-500",
                      )}
                    >
                      <span className="block truncate font-semibold">{p.title}</span>
                      <span className="block truncate text-muted">
                        {formatTime(p.scheduled_at!, locale)}
                        {showClient && p.client ? ` · ${clientName(p.client, locale)}` : ""}
                      </span>
                    </Link>
                  ))}
                  {items.length > MAX && (
                    <p className="px-1 text-[10px] font-semibold text-muted">{fmt(t.content.more, { count: items.length - MAX })}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function StatusLegend({ t }: { t: Dictionary }) {
  return (
    <div className="flex flex-wrap gap-3 text-[11px] text-muted">
      {(Object.keys(DOT) as PostStatus[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", DOT[s])} />
          {t.postStatus[s]}
        </span>
      ))}
    </div>
  );
}
