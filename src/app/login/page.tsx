import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";
import { LocaleSwitch } from "@/components/shell/locale-switch";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.login.submit };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const wanted = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") && !sp.next.startsWith("/\\") ? sp.next : null;
  if (user) redirect(wanted && (user.role !== "client" || /^\/(portal|account|notifications)/.test(wanted)) ? wanted : homeFor(user.role));

  const { locale, t } = await getI18n();
  const { next } = await searchParams;

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "44px 44px",
          }}
        />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -end-40 size-[520px] rounded-full bg-brand opacity-20 blur-3xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={locale === "ar" ? "/brand/ri-horizontal-ar-white.svg" : "/brand/ri-horizontal-en-white.svg"}
          alt={t.brand.name}
          className="relative h-12 w-auto self-start"
        />
        <div className="relative max-w-md">
          <p className="mb-4 text-xs font-semibold text-brand uppercase ltr:tracking-[0.2em]">{t.brand.portal}</p>
          <h2 className="text-4xl leading-tight font-extrabold">{t.portal.subtitle}</h2>
        </div>
        <p className="relative text-sm text-white/50">{t.login.tagline}</p>
      </aside>

      <section className="flex flex-col">
        <div className="flex items-center justify-between p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/ri-mark-light.svg" alt={t.brand.name} className="h-9 w-auto lg:invisible" />
          <LocaleSwitch />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-16">
          <div className="w-full max-w-sm">
            <h1 className="text-3xl font-extrabold tracking-tight">{t.login.title}</h1>
            <p className="mt-2 mb-8 text-sm text-muted">{t.login.subtitle}</p>
            <LoginForm next={typeof next === "string" ? next : ""} />
            <p className="mt-8 text-xs leading-relaxed text-subtle">{t.login.help}</p>
          </div>
        </div>
      </section>
    </main>
  );
}
