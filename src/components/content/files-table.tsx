import { Download, Eye, EyeOff, FileArchive, FileImage, FileSpreadsheet, FileText, FileVideo, FolderOpen, Trash2 } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/client";
import { formatBytes, formatDate, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { ClientFile } from "@/lib/types";
import { deleteFileAction, setFileVisibilityAction } from "@/lib/actions/content";

function FileIcon({ mime, name }: { mime: string; name: string }) {
  const props = { size: 18, className: "text-muted" };
  if (mime.startsWith("image/")) return <FileImage {...props} />;
  if (mime.startsWith("video/")) return <FileVideo {...props} />;
  if (/sheet|excel|csv/.test(mime) || /\.(xlsx?|csv)$/i.test(name)) return <FileSpreadsheet {...props} />;
  if (/zip|rar|7z|tar/.test(mime)) return <FileArchive {...props} />;
  return <FileText {...props} />;
}

export function FilesTable({
  files,
  t,
  locale,
  manage,
  emptyText,
  emptyHint,
  myId,
}: {
  files: ClientFile[];
  t: Dictionary;
  locale: Locale;
  manage: boolean;
  /** Client view: lets the client delete files they uploaded. */
  myId?: string;
  emptyText: string;
  emptyHint?: string;
}) {
  if (files.length === 0) return <EmptyState icon={<FolderOpen size={20} />} title={emptyText} hint={emptyHint} />;
  return (
    <ul className="divide-y divide-line">
      {files.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-canvas">
            <FileIcon mime={f.mime_type} name={f.name} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold" dir="auto">
              {f.name}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>{t.files.categories[f.category]}</span>
              <span>·</span>
              <span>{formatBytes(f.size_bytes, locale)}</span>
              <span>·</span>
              <span>{formatDate(f.created_at, locale)}</span>
              {f.uploaded_by_client && (
                <Badge tone="blue" className="ms-1">
                  {myId ? t.files.byYou : t.files.byClient}
                </Badge>
              )}
              {manage && (
                <Badge tone={f.visible_to_client ? "green" : "neutral"} className="ms-1">
                  {f.visible_to_client ? t.files.visibleToClient : t.files.internal}
                </Badge>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {f.url && (
              <a
                href={f.url}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-xs font-semibold hover:bg-canvas"
              >
                <Download size={14} />
                {t.files.download}
              </a>
            )}
            {!manage && myId && f.uploaded_by_client && f.uploaded_by === myId && (
              <form action={deleteFileAction}>
                <input type="hidden" name="id" value={f.id} />
                <ConfirmSubmit message={t.files.deleteConfirm} variant="ghost" size="sm" aria-label={t.common.delete}>
                  <Trash2 size={14} />
                </ConfirmSubmit>
              </form>
            )}
            {manage && (
              <>
                <form action={setFileVisibilityAction}>
                  <input type="hidden" name="id" value={f.id} />
                  <input type="hidden" name="visible" value={String(!f.visible_to_client)} />
                  <SubmitButton variant="ghost" size="sm" title={f.visible_to_client ? t.files.makeInternal : t.files.makeVisible}>
                    {f.visible_to_client ? <EyeOff size={14} /> : <Eye size={14} />}
                    <span className="hidden sm:inline">{f.visible_to_client ? t.files.makeInternal : t.files.makeVisible}</span>
                  </SubmitButton>
                </form>
                <form action={deleteFileAction}>
                  <input type="hidden" name="id" value={f.id} />
                  <ConfirmSubmit message={t.files.deleteConfirm} variant="ghost" size="sm" aria-label={t.common.delete}>
                    <Trash2 size={14} />
                  </ConfirmSubmit>
                </form>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
