import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { Avatar } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { signOut } from "@/lib/actions/session";
import type { Profile } from "@/lib/types";
import { AccountLink, MobileNav, NavLinks } from "./nav";
import { LocaleSwitch } from "./locale-switch";
import { unreadNotificationCount } from "@/lib/notifications";
import { pendingFor } from "@/lib/pending";

async function SidebarContent({ user }: { user: Profile }) {
  const { locale, t } = await getI18n();
  const [unread, pending] = await Promise.all([unreadNotificationCount(), pendingFor(user.role)]);
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-6 pb-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={locale === "ar" ? "/brand/ri-horizontal-ar-white.svg" : "/brand/ri-horizontal-en-white.svg"}
          alt={t.brand.name}
          className="h-8 w-auto"
        />
        <p className="mt-3 text-[11px] font-semibold text-white/40 uppercase ltr:tracking-[0.18em]">{t.brand.portal}</p>
      </div>
      <div className="flex-1 overflow-y-auto px-3">
        <NavLinks role={user.role} unread={unread} pending={pending} />
      </div>
      <div className="space-y-2 border-t border-white/10 p-3">
        <LocaleSwitch dark className="w-full justify-start" />
        <div className="flex items-center gap-1">
          <AccountLink>
            <Avatar name={user.full_name || user.email || "?"} color="#E31B22" size={34} src={user.avatar_url} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-white">{user.full_name || user.username}</span>
              <span className="block truncate text-xs text-white/50">{t.roles[user.role]}</span>
            </span>
          </AccountLink>
          <form action={signOut}>
            <button
              type="submit"
              title={t.nav.signOut}
              aria-label={t.nav.signOut}
              className="grid size-9 place-items-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white"
            >
              <LogOut size={17} className="rtl:-scale-x-100" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export async function AppShell({ user, children }: { user: Profile; children: ReactNode }) {
  const { locale, t } = await getI18n();
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="sticky top-0 hidden h-screen bg-ink lg:block">
        <SidebarContent user={user} />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
          <MobileNav>
            <SidebarContent user={user} />
          </MobileNav>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={locale === "ar" ? "/brand/ri-horizontal-ar-light.svg" : "/brand/ri-horizontal-en-light.svg"}
            alt={t.brand.name}
            className="h-7 w-auto"
          />
          <span className="size-9" />
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
