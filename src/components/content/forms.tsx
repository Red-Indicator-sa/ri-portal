"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Check, MessageSquareWarning, Send } from "lucide-react";
import { Button, ButtonLink, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { FormMessage, SubmitButton } from "@/components/ui/client";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/client";
import { PLATFORMS, POST_FORMATS, type FormState, type Platform, type Post } from "@/lib/types";
import { addCommentAction, reviewPostAction } from "@/lib/actions/content";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function PostForm({
  action,
  clientId,
  post,
  scheduledLocal,
  cancelHref,
}: {
  action: Action;
  clientId?: string;
  post?: Post;
  scheduledLocal?: string;
  cancelHref: string;
}) {
  const { t } = useI18n();
  const [state, formAction] = useActionState(action, null);
  const v = state?.values;
  const [platforms, setPlatforms] = useState<Platform[]>(
    v?.platforms !== undefined ? (v.platforms.split(",").filter(Boolean) as Platform[]) : (post?.platforms ?? ["instagram"]),
  );
  const err = (k: string) => state?.fieldErrors?.[k];

  return (
    <form action={formAction} className="space-y-6">
      {post && <input type="hidden" name="id" value={post.id} />}
      {clientId && <input type="hidden" name="client_id" value={clientId} />}

      <Card>
        <div className="grid gap-5 p-5 sm:grid-cols-2">
          <Field label={t.content.postTitle} htmlFor="title" hint={t.content.postTitleHint} error={err("title")} className="sm:col-span-2">
            <Input id="title" name="title" required maxLength={200} defaultValue={v?.title ?? post?.title} dir="auto" />
          </Field>

          <Field label={t.content.caption} htmlFor="caption" optional={t.common.optional} className="sm:col-span-2">
            <Textarea
              id="caption"
              name="caption"
              rows={7}
              maxLength={5000}
              defaultValue={v?.caption ?? post?.caption}
              placeholder={t.content.captionPlaceholder}
            />
          </Field>

          <Field label={t.content.platformsLabel} className="sm:col-span-2">
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => {
                const on = platforms.includes(p);
                return (
                  <label
                    key={p}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                      on ? "border-ink bg-ink text-white" : "border-line bg-panel hover:bg-canvas",
                    )}
                  >
                    <input
                      type="checkbox"
                      name="platforms"
                      value={p}
                      checked={on}
                      onChange={() => setPlatforms((list) => (on ? list.filter((x) => x !== p) : [...list, p]))}
                      className="sr-only"
                    />
                    {on && <Check size={14} />}
                    {t.platforms[p]}
                  </label>
                );
              })}
            </div>
          </Field>

          <Field label={t.content.format} htmlFor="format">
            <Select id="format" name="format" defaultValue={v?.format ?? post?.format ?? "post"}>
              {POST_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {t.formats[f]}
                </option>
              ))}
            </Select>
          </Field>

          <Field label={t.content.scheduledAt} htmlFor="scheduled_at" hint={t.content.scheduledHint} error={err("scheduled_at")} optional={t.common.optional}>
            <Input id="scheduled_at" name="scheduled_at" type="datetime-local" defaultValue={v?.scheduled_at ?? scheduledLocal} dir="ltr" />
          </Field>

          {post && (
            <Field label={t.content.publishedUrl} htmlFor="published_url" error={err("published_url")} optional={t.common.optional} className="sm:col-span-2">
              <Input
                id="published_url"
                name="published_url"
                type="url"
                placeholder="https://"
                defaultValue={v?.published_url ?? post.published_url ?? ""}
                dir="ltr"
              />
            </Field>
          )}
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <FormMessage state={state} />
        </div>
        <div className="flex gap-2">
          <ButtonLink href={cancelHref} variant="secondary">
            {t.common.cancel}
          </ButtonLink>
          <SubmitButton pendingLabel={t.common.saving}>{post ? t.common.save : t.content.saveAndContinue}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function CommentForm({ postId }: { postId: string }) {
  const { t } = useI18n();
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState(addCommentAction, null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={formAction} className="space-y-2 border-t border-line p-4">
      <input type="hidden" name="post_id" value={postId} />
      <Textarea name="body" rows={3} maxLength={4000} required placeholder={t.content.commentPlaceholder} defaultValue={state?.values?.body} />
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">{state?.error && <FormMessage state={{ error: state.error }} />}</div>
        <SubmitButton size="sm" variant="dark" pendingLabel={t.content.send}>
          <Send size={14} className="rtl:-scale-x-100" />
          {t.content.send}
        </SubmitButton>
      </div>
    </form>
  );
}

export function ReviewPanel({ postId }: { postId: string }) {
  const { t } = useI18n();
  const [state, formAction] = useActionState(reviewPostAction, null);
  const [mode, setMode] = useState<"idle" | "changes">("idle");

  return (
    <Card className="border-amber-200 ring-2 ring-amber-100">
      <CardHeader title={t.content.reviewTitle} description={t.content.reviewHint} />
      <div className="space-y-3 p-5">
        {mode === "idle" ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <form action={formAction}>
              <input type="hidden" name="post_id" value={postId} />
              <input type="hidden" name="decision" value="approved" />
              <SubmitButton className="h-11 w-full bg-emerald-600 hover:bg-emerald-700" pendingLabel={t.common.saving}>
                <Check size={16} />
                {t.content.approve}
              </SubmitButton>
            </form>
            <Button type="button" variant="secondary" className="h-11" onClick={() => setMode("changes")}>
              <MessageSquareWarning size={16} />
              {t.content.requestChanges}
            </Button>
          </div>
        ) : (
          <form action={formAction} className="space-y-3">
            <input type="hidden" name="post_id" value={postId} />
            <input type="hidden" name="decision" value="changes_requested" />
            <Textarea
              name="comment"
              rows={4}
              required
              autoFocus
              placeholder={t.content.changesPlaceholder}
              defaultValue={state?.values?.comment}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setMode("idle")}>
                {t.common.cancel}
              </Button>
              <SubmitButton pendingLabel={t.common.saving}>{t.content.requestChanges}</SubmitButton>
            </div>
          </form>
        )}
        {state?.error && <FormMessage state={{ error: state.error }} />}
      </div>
    </Card>
  );
}
