"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CloudUpload, Loader2, XCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/config";
import { CLIENT_FILE_CATEGORIES, MAX_UPLOAD_BYTES, FILE_CATEGORIES, type FileCategory } from "@/lib/types";
import { attachClientFileAction, attachFileAction, attachMediaAction, requestClientUploadAction, requestUploadAction } from "@/lib/actions/content";
import { Select } from "@/components/ui";
import { SUPABASE_PUBLISHABLE_KEY } from "@/lib/env";

type Item = { key: string; name: string; progress: number; state: "uploading" | "done" | "error"; error?: string };

export function putWithProgress(url: string, file: File, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "false");
    if (SUPABASE_PUBLISHABLE_KEY) xhr.setRequestHeader("apikey", SUPABASE_PUBLISHABLE_KEY);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(file);
  });
}

export function Uploader(props: { kind: "post"; postId: string } | { kind: "file" | "client-file"; clientId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [category, setCategory] = useState<FileCategory>(props.kind === "client-file" ? "brand" : "deliverable");
  const [visible, setVisible] = useState(true);
  const busy = items.some((i) => i.state === "uploading");

  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function uploadOne(file: File) {
    const key = `${file.name}-${file.size}-${Math.random()}`;
    setItems((list) => [...list, { key, name: file.name, progress: 0, state: "uploading" }]);
    if (file.size > MAX_UPLOAD_BYTES) {
      return update(key, { state: "error", error: fmt(t.content.tooLarge, { name: file.name }) });
    }
    try {
      const meta = { name: file.name, size: file.size, type: file.type };
      const ticket =
        props.kind === "client-file"
          ? await requestClientUploadAction(props.clientId, meta)
          : await requestUploadAction(props.kind === "post" ? { kind: "post", postId: props.postId } : { kind: "file", clientId: props.clientId }, meta);
      if (!ticket.ok) return update(key, { state: "error", error: ticket.error });
      await putWithProgress(ticket.url, file, (p) => update(key, { progress: p }));
      const res =
        props.kind === "post"
          ? await attachMediaAction(props.postId, { ...meta, path: ticket.path })
          : props.kind === "client-file"
            ? await attachClientFileAction(props.clientId, { ...meta, path: ticket.path }, { category })
            : await attachFileAction(props.clientId, { ...meta, path: ticket.path }, { category, visible });
      update(key, res.ok ? { state: "done", progress: 1 } : { state: "error", error: fmt(t.content.uploadFailed, { name: file.name }) });
    } catch {
      update(key, { state: "error", error: fmt(t.content.uploadFailed, { name: file.name }) });
    }
  }

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    // One at a time keeps the order of a carousel as chosen.
    for (const f of list) await uploadOne(f);
    router.refresh();
    setTimeout(() => setItems((l) => l.filter((i) => i.state === "error")), 2500);
  }

  return (
    <div className="space-y-3">
      {props.kind !== "post" && (
        <div className="flex flex-wrap items-center gap-3">
          <Select value={category} onChange={(e) => setCategory(e.target.value as FileCategory)} className="h-9 w-auto" aria-label={t.files.category}>
            {(props.kind === "client-file" ? CLIENT_FILE_CATEGORIES : FILE_CATEGORIES).map((c) => (
              <option key={c} value={c}>
                {t.files.categories[c]}
              </option>
            ))}
          </Select>
          {props.kind === "file" && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="size-4 accent-[#E31B22]" />
            {t.files.shareNew}
          </label>}
        </div>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handle(e.dataTransfer.files);
        }}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
          dragging ? "border-brand bg-brand-soft" : "border-line hover:border-ink/30 hover:bg-canvas",
          busy && "cursor-wait opacity-70",
        )}
      >
        {busy ? <Loader2 size={22} className="animate-spin text-brand" /> : <CloudUpload size={22} className="text-brand" />}
        <span className="text-sm font-semibold">{busy ? t.content.uploading : t.content.dropHere}</span>
        <span className="text-xs text-muted">{props.kind === "post" ? t.content.mediaHint : t.files.limitHint}</span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={props.kind === "post" ? "image/*,video/*" : undefined}
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = "";
        }}
      />
      {items.length > 0 && (
        <ul className="space-y-1.5">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-2 text-xs">
              {i.state === "done" ? (
                <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
              ) : i.state === "error" ? (
                <XCircle size={14} className="shrink-0 text-brand" />
              ) : (
                <Loader2 size={14} className="shrink-0 animate-spin text-muted" />
              )}
              <span className="ltr-text min-w-0 flex-1 truncate">{i.error ?? i.name}</span>
              {i.state === "uploading" && (
                <span className="h-1.5 w-24 overflow-hidden rounded-full bg-canvas">
                  <span className="block h-full bg-brand transition-all" style={{ width: `${Math.round(i.progress * 100)}%` }} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
