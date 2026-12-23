import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, ChevronLeft, Eye, Pencil, RotateCcw, Send, Trash2, Upload } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { getComments, getPost, getProfileName } from "@/lib/content";
import { Alert, ButtonLink, Card, CardHeader } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/client";
import { PostStatusBadge } from "@/components/content/bits";
import { Comments, MediaGallery, PostDetails, ReviewSummary } from "@/components/content/post-view";
import { Uploader } from "@/components/content/uploader";
import { ClientLogo, clientName } from "@/components/app/bits";
import { deletePostAction, removeMediaAction, setPostStatusAction } from "@/lib/actions/content";
import type { PostStatus } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/content/[postId]">): Promise<Metadata> {
  const { postId } = await params;
  const post = await getPost(postId);
  return { title: post?.title ?? "—" };
}

function StatusButton({ id, status, label, icon, variant = "secondary" }: {
  id: string;
  status: PostStatus;
  label: string;
  icon: React.ReactNode;
  variant?: "primary" | "secondary" | "dark";
}) {
  return (
    <form action={setPostStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton variant={variant} className="w-full">
        {icon}
        {label}
      </SubmitButton>
    </form>
  );
}

export default async function StaffPostPage({ params }: PageProps<"/content/[postId]">) {
  await requireStaff();
  const { postId } = await params;
  const post = await getPost(postId);
  if (!post) notFound();
  const { locale, t } = await getI18n();
  const [comments, reviewer] = await Promise.all([getComments(post.id), getProfileName(post.reviewed_by)]);
  const s = post.status;

  return (
    <>
      <Link
        href={`/clients/${post.client_id}?tab=content`}
        className="mb-4 inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
      >
        <ChevronLeft size={14} className="rtl:rotate-180" />
        {post.client ? clientName(post.client, locale) : t.content.title}
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {post.client && <ClientLogo client={post.client} size={44} />}
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight" dir="auto">
              {post.title}
            </h1>
            <div className="mt-1.5">
              <PostStatusBadge status={s} t={t} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {s !== "draft" && (
            <ButtonLink href={`/portal/content/${post.id}?client=${post.client_id}`} variant="secondary">
              <Eye size={16} />
              {t.clientPage.previewPortal}
            </ButtonLink>
          )}
          <ButtonLink href={`/content/${post.id}/edit`} variant="dark">
            <Pencil size={15} />
            {t.common.edit}
          </ButtonLink>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={t.content.media} description={t.content.mediaHint} />
            <MediaGallery
              media={post.content_media}
              t={t}
              actions={(m) => (
                <form action={removeMediaAction}>
                  <input type="hidden" name="id" value={m.id} />
                  <ConfirmSubmit message={t.content.removeMediaConfirm} variant="ghost" size="sm" className="h-6 px-2 text-[11px]">
                    <Trash2 size={12} />
                    {t.content.removeMedia}
                  </ConfirmSubmit>
                </form>
              )}
            />
            <div className="border-t border-line p-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted">
                <Upload size={13} />
                {t.content.upload}
              </p>
              <Uploader kind="post" postId={post.id} />
            </div>
          </Card>
          <PostDetails post={post} t={t} locale={locale} />
        </div>

        <div className="space-y-6">
          <Card>
            <div className="space-y-3 p-5">
              {s === "draft" && <Alert tone="neutral">{t.content.draftNotice}</Alert>}
              <ReviewSummary post={post} reviewer={reviewer} t={t} locale={locale} />
              {s === "draft" && (
                <StatusButton id={post.id} status="pending_review" variant="primary" label={t.content.sendForReview} icon={<Send size={15} className="rtl:-scale-x-100" />} />
              )}
              {s === "changes_requested" && (
                <StatusButton id={post.id} status="pending_review" variant="primary" label={t.content.resend} icon={<Send size={15} className="rtl:-scale-x-100" />} />
              )}
              {(s === "approved" || s === "pending_review") && (
                <StatusButton id={post.id} status="published" variant="dark" label={t.content.markPublished} icon={<CheckCircle2 size={15} />} />
              )}
              {s === "published" && (
                <StatusButton id={post.id} status="approved" label={t.content.markApproved} icon={<RotateCcw size={15} />} />
              )}
              {s !== "draft" && (
                <StatusButton id={post.id} status="draft" label={t.content.backToDraft} icon={<RotateCcw size={15} />} />
              )}
              <form action={deletePostAction} className="pt-2">
                <input type="hidden" name="id" value={post.id} />
                <ConfirmSubmit message={t.content.deleteConfirm} variant="danger" className="w-full">
                  <Trash2 size={15} />
                  {t.content.deletePost}
                </ConfirmSubmit>
              </form>
            </div>
          </Card>

          <Comments postId={post.id} comments={comments} t={t} locale={locale} canComment />
        </div>
      </div>
    </>
  );
}
