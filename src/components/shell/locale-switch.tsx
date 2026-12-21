import { Languages } from "lucide-react";
import { setLocale } from "@/lib/actions/session";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/cn";

export async function LocaleSwitch({ className, dark }: { className?: string; dark?: boolean }) {
  const { locale, t } = await getI18n();
  return (
    <form action={setLocale}>
      <input type="hidden" name="locale" value={locale === "ar" ? "en" : "ar"} />
      <button
        type="submit"
        className={cn(
          "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors",
          dark ? "text-white/70 hover:bg-white/10 hover:text-white" : "text-muted hover:bg-panel hover:text-ink",
          className,
        )}
      >
        <Languages size={16} />
        {t.nav.language}
      </button>
    </form>
  );
}
