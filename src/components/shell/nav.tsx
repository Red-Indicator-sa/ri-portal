"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { navStatusAction } from "@/lib/actions/notifications";
import type { Pending } from "@/lib/pending";
import {
  BarChart3,
  Bell,
  ClipboardList,
  Inbox,
  Building2,
  CalendarDays,
  FolderOpen,
  Home,
  LayoutDashboard,
  Menu,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/client";
import type { Role } from "@/lib/types";

const ICONS = {
  dashboard: LayoutDashboard,
  clients: Building2,
  team: Users,
  home: Home,
  content: CalendarDays,
  plan: ClipboardList,
  notifications: Bell,
  requests: Inbox,
  reports: BarChart3,
  files: FolderOpen,
  account: UserCircle2,
} as const;

type Item = { key: keyof typeof ICONS; href?: string; soon?: boolean };

function itemsFor(role: Role): Item[] {
  if (role === "client") {
    return [
      { key: "home", href: "/portal" },
      { key: "notifications", href: "/notifications" },
      { key: "requests", href: "/portal/requests" },
      { key: "plan", href: "/portal/plan" },
      { key: "content", href: "/portal/content" },
      { key: "reports", href: "/portal/reports" },
      { key: "files", href: "/portal/files" },
    ];
  }
  return [
    { key: "dashboard", href: "/dashboard" },
    { key: "notifications", href: "/notifications" },
    { key: "clients", href: "/clients" },
    ...(role === "admin" ? [{ key: "team", href: "/team" } as Item] : []),
    { key: "requests", href: "/requests" },
    { key: "content", href: "/content" },
    { key: "reports", href: "/reports" },
  ];
}

/** Unread notifications, refreshed every minute and when the page is opened. */
function useNavStatus(initial: { unread: number; pending: Pending }) {
  const [status, setStatus] = useState(initial);
  const pathname = usePathname();
  useEffect(() => {
    let alive = true;
    const refresh = () => navStatusAction().then((n) => alive && setStatus(n)).catch(() => {});
    const timer = setInterval(refresh, 60_000);
    const onRead = () => setStatus((s) => ({ ...s, unread: 0 }));
    window.addEventListener("ri:notifications-read", onRead);
    refresh();
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("ri:notifications-read", onRead);
    };
  }, [pathname]);
  return status;
}

export function NavLinks({
  role,
  onNavigate,
  unread = 0,
  pending = {},
}: {
  role: Role;
  onNavigate?: () => void;
  unread?: number;
  pending?: Pending;
}) {
  const { t } = useI18n();
  const pathname = usePathname();
  const items = itemsFor(role);
  const status = useNavStatus({ unread, pending });
  const unreadCount = status.unread;

  const label = (key: Item["key"]) => t.nav[key];

  return (
    <nav className="flex flex-col gap-0.5">
      {items.map((item) => {
        const Icon = ICONS[item.key];
        if (item.soon || !item.href) {
          return (
            <span
              key={item.key}
              className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/35"
            >
              <Icon size={18} strokeWidth={1.8} />
              <span className="flex-1">{label(item.key)}</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white/50">{t.nav.soon}</span>
            </span>
          );
        }
        // "/portal" is the parent of the other portal pages: match it exactly.
        const active = pathname === item.href || (item.href !== "/portal" && pathname.startsWith(`${item.href}/`));
        return (
          <Link
            key={item.key}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white",
            )}
          >
            {active && <span className="absolute inset-y-2 start-0 w-0.5 rounded-full bg-brand" />}
            <Icon size={18} strokeWidth={1.8} />
            <span className="flex-1">{label(item.key)}</span>
            {(status.pending[item.key as keyof Pending] ?? 0) > 0 && (
              <span className="size-2 rounded-full bg-brand ring-2 ring-brand/30" aria-label={t.nav.pendingAction} title={t.nav.pendingAction} />
            )}
            {item.key === "notifications" && unreadCount > 0 && (
              <span className="min-w-5 rounded-full bg-brand px-1.5 py-0.5 text-center text-[10px] font-bold text-white tabular-nums">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function AccountLink({ children, onNavigate }: { children: ReactNode; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <Link
      href="/account"
      onClick={onNavigate}
      className={cn(
        "flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 transition-colors",
        pathname === "/account" ? "bg-white/10" : "hover:bg-white/5",
      )}
    >
      {children}
    </Link>
  );
}

/** Slide-over navigation for small screens. */
export function MobileNav({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="grid size-9 place-items-center rounded-lg text-ink hover:bg-panel lg:hidden"
        aria-label="Menu"
      >
        <Menu size={20} />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-ink/40" aria-label="Close" onClick={() => setOpen(false)} />
          <div
            className="absolute inset-y-0 start-0 flex w-72 flex-col bg-ink shadow-[var(--shadow-pop)]"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) setOpen(false);
            }}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute end-3 top-4 grid size-8 place-items-center rounded-lg text-white/60 hover:text-white"
              aria-label="Close"
            >
              <X size={18} />
            </button>
            {children}
          </div>
        </div>
      )}
    </>
  );
}
