import { CalendarClock, CheckCircle2, ExternalLink, ImageIcon, LayoutGrid, MessageSquareWarning } from "lucide-react";
import { Avatar, Card, CardHeader, DefinitionList, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmt, formatDate, formatLongDate, formatRelative, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { PostComment, PostMedia } from "@/lib/types";
import type { PostWithMedia } from "@/lib/content";
import { PlatformChips, isVideo } from "./bits";
import { CommentForm } from "./forms";

/** Media gallery: one item full width, several in a swipeable strip. */
export function MediaGallery({ media, t, actions }: { media: PostMedia[]; t: Dictionary; actions?: (m: PostMedia) => React.ReactNode }) {
  if (media.length === 0) return <EmptyState icon={<ImageIcon size={20} />} title={t.content.noMedia} />;
  const single = media.length === 1;
  return (
    <div className={cn(single ? "p-4" : "flex snap-x snap-mandatory gap-3 overflow-x-auto p-4")}>
      {media.map((m, i) => (
        <figure key={m.id} className={cn("relative shrink-0 snap-center", single ? "w-full" : "w-[78%] sm:w-[62%]")}>
          <div className="overflow-hidden rounded-xl border border-line bg-ink/95">
            {!m.url ? (
              <div className="grid aspect-square place-items-center text-white/40">
                <ImageIcon size={28} />
              </div>
            ) : isVideo(m) ? (
              <video src={m.url} controls playsInline preload="metadata" className="mx-auto max-h-[70vh] w-full" />
            ) : (
              <a href={m.url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt={m.file_name} className="mx-auto max-h-[70vh] w-full object-contain" />
              </a>
            )}
          </div>
          <figcaption className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted">
            <span className="ltr-text truncate">
              {!single && `${i + 1}/${media.length} · `}
              {m.file_name}
            </span>
            {actions?.(m)}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

export function PostDetails({ post, t, locale }: { post: PostWithMedia; t: Dictionary; locale: Locale }) {
  return (
    <Card>
      <div className="space-y-4 p-5">
        <DefinitionList
          items={[
            {
              label: t.content.scheduledAt,
              value: (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock size={14} className="text-muted" />
                  {post.scheduled_at ? formatLongDate(post.scheduled_at, locale) : t.content.unscheduled}
                </span>
              ),
            },
            {
              label: t.content.format,
              value: (
                <span className="inline-flex items-center gap-1.5">
                  <LayoutGrid size={14} className="text-muted" />
                  {t.formats[post.format]}
                </span>
              ),
            },
          ]}
        />
        <div>
          <p className="text-xs text-muted">{t.content.platformsLabel}</p>
          <div className="mt-1.5">
            <PlatformChips platforms={post.platforms} t={t} />
          </div>
        </div>
        {post.published_url && (
          <a
            href={post.published_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
          >
            <ExternalLink size={14} />
            {t.content.viewLive}
          </a>
        )}
      </div>
      {post.caption && (
        <div className="border-t border-line p-5">
          <p className="mb-2 text-xs text-muted">{t.content.caption}</p>
          <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap">
            {post.caption}
          </p>
        </div>
      )}
    </Card>
  );
}

export function Comments({
  postId,
  comments,
  t,
  locale,
  canComment,
}: {
  postId: string;
  comments: PostComment[];
  t: Dictionary;
  locale: Locale;
  canComment: boolean;
}) {
  return (
    <Card>
      <CardHeader title={t.content.comments} />
      {comments.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-muted">{t.content.noComments}</p>
      ) : (
        <ol className="space-y-4 p-5">
          {comments.map((c) => {
            const isClient = c.author?.role === "client";
            return (
              <li key={c.id} className="flex gap-3">
                <Avatar name={c.author?.full_name ?? "?"} size={32} color={isClient ? "#E31B22" : "#111111"} src={c.author?.avatar_url} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                    <span className="font-semibold text-ink">{c.author?.full_name ?? "—"}</span>
                    <time className="text-muted" dateTime={c.created_at} title={formatDate(c.created_at, locale, true)}>
                      {formatRelative(c.created_at, locale, t.time.justNow)}
                    </time>
                  </p>
                  {c.decision && (
                    <p
                      className={cn(
                        "mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        c.decision === "approved" ? "bg-emerald-50 text-emerald-700" : "bg-brand-soft text-brand-dark",
                      )}
                    >
                      {c.decision === "approved" ? <CheckCircle2 size={12} /> : <MessageSquareWarning size={12} />}
                      {c.decision === "approved" ? t.content.decisionApproved : t.content.decisionChanges}
                    </p>
                  )}
                  {!(c.decision === "approved" && c.body === "✓") && (
                    <p dir="auto" className="mt-1 rounded-xl rounded-ss-sm bg-canvas px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap">
                      {c.body}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {canComment && <CommentForm postId={postId} />}
    </Card>
  );
}

export function ReviewSummary({ post, reviewer, t, locale }: { post: PostWithMedia; reviewer: string | null; t: Dictionary; locale: Locale }) {
  if (!post.reviewed_at || (post.status !== "approved" && post.status !== "changes_requested" && post.status !== "published")) return null;
  const approved = post.status !== "changes_requested";
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium",
        approved ? "bg-emerald-50 text-emerald-800" : "bg-brand-soft text-brand-dark",
      )}
    >
      {approved ? <CheckCircle2 size={16} /> : <MessageSquareWarning size={16} />}
      {fmt(approved ? t.content.approvedBy : t.content.changesBy, {
        name: reviewer ?? "—",
        date: formatDate(post.reviewed_at, locale, true),
      })}
    </div>
  );
}
