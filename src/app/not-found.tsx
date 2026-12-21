import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className="grid min-h-[60vh] place-items-center p-8 text-center">
      <div>
        <p className="text-6xl font-extrabold text-brand">404</p>
        <Link href="/" className="mt-6 inline-block text-sm font-semibold text-muted hover:text-ink">
          {t.common.back}
        </Link>
      </div>
    </main>
  );
}
