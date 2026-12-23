"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  BarChart3,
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
      { key: "requests", href: "/portal/requests" },
      { key: "plan", href: "/portal/plan" },
      { key: "content", href: "/portal/content" },
      { key: "reports", href: "/portal/reports" },
      { key: "files", href: "/portal/files" },
    ];
  }
  return [
    { key: "dashboard", href: "/dashboard" },
    { key: "clients", href: "/clients" },
    ...(role === "admin" ? [{ key: "team", href: "/team" } as Item] : []),
    { key: "requests", href: "/requests" },
    { key: "content", href: "/content" },
    { key: "reports", href: "/reports" },
  ];
}

export function NavLinks({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const items = itemsFor(role);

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
            {label(item.key)}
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
