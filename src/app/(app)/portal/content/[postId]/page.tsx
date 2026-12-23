import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { getComments, getPost, getProfileName } from "@/lib/content";
import { portalHref } from "@/lib/portal";
import { Card, CardHeader } from "@/components/ui";
import { PostStatusBadge } from "@/components/content/bits";
import { Comments, MediaGallery, PostDetails, ReviewSummary } from "@/components/content/post-view";
import { ReviewPanel } from "@/components/content/forms";
import { PreviewBanner } from "@/components/portal/preview-banner";

export async function generateMetadata({ params }: PageProps<"/portal/content/[postId]">): Promise<Metadata> {
  const { postId } = await params;
  const post = await getPost(postId);
  return { title: post?.title ?? "—" };
}

export default async function PortalPostPage({ params, searchParams }: PageProps<"/portal/content/[postId]">) {
  const user = await requireUser();
  const { postId } = await params;
  const sp = await searchParams;
  const post = await getPost(postId);
  // Staff previews show only what the client would see.
  if (!post || post.status === "draft") notFound();
  const isPreview = user.role !== "client";
  const keep = isPreview || typeof sp.client === "string";
  const { locale, t } = await getI18n();
  const [comments, reviewer] = await Promise.all([getComments(post.id), getProfileName(post.reviewed_by)]);
  const canReview = !isPreview && (post.status === "pending_review" || post.status === "changes_requested");

  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/content/${post.id}`} />}
      <Link
        href={portalHref("/portal/content", post.client_id, keep)}
        className="mb-4 inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
      >
        <ChevronLeft size={14} className="rtl:rotate-180" />
        {t.content.title}
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-extrabold tracking-tight" dir="auto">
          {post.title}
        </h1>
        <div className="mt-1.5">
          <PostStatusBadge status={post.status} t={t} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={t.content.media} />
            <MediaGallery media={post.content_media} t={t} />
          </Card>
          <PostDetails post={post} t={t} locale={locale} />
        </div>
        <div className="space-y-6">
          {canReview && <ReviewPanel postId={post.id} />}
          <ReviewSummary post={post} reviewer={reviewer} t={t} locale={locale} />
          <Comments postId={post.id} comments={comments} t={t} locale={locale} canComment={!isPreview} />
        </div>
      </div>
    </>
  );
}
