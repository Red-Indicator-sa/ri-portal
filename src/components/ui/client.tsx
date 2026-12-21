"use client";

import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Check, Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import { Button, Input, Alert } from "./index";
import { useI18n } from "@/lib/i18n/client";
import type { FormState } from "@/lib/types";

export function SubmitButton({
  children,
  pendingLabel,
  ...props
}: ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
      {pending ? (pendingLabel ?? children) : children}
    </Button>
  );
}

/** Shows the result of a server action. Success messages fade after a few seconds. */
export function FormMessage({ state }: { state: FormState }) {
  const [dismissed, setDismissed] = useState<FormState>(null);
  useEffect(() => {
    if (!state?.ok) return;
    const t = setTimeout(() => setDismissed(state), 4000);
    return () => clearTimeout(t);
  }, [state]);
  if (!state || state === dismissed) return null;
  // Field-level errors are already shown next to their field.
  if (state.error && !Object.values(state.fieldErrors ?? {}).some((v) => v.trim())) return <Alert tone="red">{state.error}</Alert>;
  if (state.ok && state.message) return <Alert tone="green">{state.message}</Alert>;
  return null;
}

export function PasswordInput({ withGenerator, ...props }: ComponentProps<"input"> & { withGenerator?: boolean }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  const [value, setValue] = useState("");
  const [copied, setCopied] = useState(false);

  function generate() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    const bytes = crypto.getRandomValues(new Uint32Array(12));
    setValue(Array.from(bytes, (b) => alphabet[b % alphabet.length]).join(""));
    setShow(true);
  }

  return (
    <div className="flex gap-2">
      <div className="relative flex-1" dir="ltr">
        <Input
          {...props}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="ltr-text pe-10"
          dir="ltr"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 end-0 grid w-10 place-items-center text-subtle hover:text-ink"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {withGenerator && (
        <>
          <Button type="button" variant="secondary" onClick={generate} title={t.common.generate}>
            <RefreshCw size={15} />
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!value}
            title={copied ? t.common.copied : t.common.copy}
            onClick={async () => {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </Button>
        </>
      )}
    </div>
  );
}

/** A submit button that asks for confirmation first (for destructive actions). */
export function ConfirmSubmit({ message, children, ...props }: ComponentProps<typeof Button> & { message: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
      {...props}
    >
      {children}
    </Button>
  );
}
