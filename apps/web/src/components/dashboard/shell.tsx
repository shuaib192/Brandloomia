"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  ChevronsUpDown,
  Contact,
  Globe,
  GraduationCap,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Plug,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Tag,
  Users,
  X,
  ArrowUpRight,
} from "lucide-react";
import { BrandMark } from "@/components/ui";
import { Avatar } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

const nav = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, group: "Workspace" },
  { label: "Sites", href: "/dashboard/sites", icon: Globe, group: "Workspace" },
  { label: "Orders", href: "/dashboard/orders", icon: ShoppingBag, group: "Workspace" },
  { label: "Products", href: "/dashboard/products", icon: Package, group: "Workspace" },
  { label: "Customers", href: "/dashboard/customers", icon: Users, group: "Workspace" },
  { label: "Analytics", href: "/dashboard/analytics", icon: BarChart3, group: "Workspace" },
  { label: "Marketing", href: "/dashboard/marketing", icon: Megaphone, group: "Grow" },
  { label: "Discounts", href: "/dashboard/discounts", icon: Tag, group: "Grow" },
  { label: "Bookings", href: "/dashboard/bookings", icon: CalendarDays, group: "Grow" },
  { label: "Courses", href: "/dashboard/courses", icon: GraduationCap, group: "Grow" },
  { label: "Cards", href: "/dashboard/cards", icon: Contact, group: "Grow" },
  { label: "Domains", href: "/dashboard/domains", icon: Globe, group: "Manage" },
  { label: "Integrations", href: "/dashboard/integrations", icon: Plug, group: "Manage" },
  { label: "Templates", href: "/dashboard/templates", icon: LayoutTemplate, group: "Manage" },
  { label: "Notifications", href: "/dashboard/notifications", icon: Bell, group: "Manage" },
  { label: "Settings", href: "/dashboard/settings", icon: Settings, group: "Manage" },
];

const groups = ["Workspace", "Grow", "Manage"];

function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);
}

function SidebarBody({ pathname }: { pathname: string }) {
  const router = useRouter();
  const [wsOpen, setWsOpen] = useState(false);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 border-b border-white/[0.06] px-5">
        <BrandMark />
        <span className="text-[1.05rem] font-semibold tracking-tight text-fg">Brandloomia</span>
      </div>

      <div className="px-3 py-4">
        <div className="relative">
          <button
            onClick={() => setWsOpen((v) => !v)}
            className="flex w-full items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2 text-left transition-colors hover:border-white/15"
          >
            <span className="grid h-7 w-7 place-items-center rounded-md bg-[linear-gradient(135deg,#d95a30,#e9993f)] text-[10px] font-bold text-white">
              A
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-fg">Ada&apos;s Bakery</span>
              <span className="block truncate text-[11px] text-faint">Business plan</span>
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 text-faint" />
          </button>

          {wsOpen ? (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-white/10 bg-bg-soft p-1 shadow-xl">
              {[{ name: "Ada's Bakery", plan: "Business plan" }].map((w) => (
                <button
                  key={w.name}
                  onClick={() => setWsOpen(false)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-white/5"
                >
                  <span className="grid h-6 w-6 place-items-center rounded-md bg-[linear-gradient(135deg,#d95a30,#e9993f)] text-[10px] font-bold text-white">
                    {w.name[0]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-fg">{w.name}</span>
                    <span className="block truncate text-[11px] text-faint">{w.plan}</span>
                  </span>
                  <Check className="h-3.5 w-3.5 text-brand-2" />
                </button>
              ))}
              <Link
                href="/dashboard/sites"
                onClick={() => setWsOpen(false)}
                className="mt-1 flex items-center gap-2 rounded-lg px-2 py-2 text-[13px] text-muted hover:bg-white/5 hover:text-fg"
              >
                <Plus className="h-3.5 w-3.5" />
                Create workspace
              </Link>
            </div>
          ) : null}
        </div>
      </div>

      <nav aria-label="Dashboard" className="flex-1 space-y-4 overflow-y-auto px-3 pb-2">
        {groups.map((group) => (
          <div key={group}>
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint/70">
              {group}
            </p>
            <div className="space-y-0.5">
              {nav
                .filter((item) => item.group === group)
                .map((item) => {
                  const active = isActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                        active
                          ? "bg-white/[0.07] text-fg"
                          : "text-muted hover:bg-white/[0.04] hover:text-fg",
                      )}
                    >
                      <item.icon className={cn("h-4 w-4", active ? "text-brand-2" : "text-faint")} />
                      {item.label}
                    </Link>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-2 px-3 py-4">
        <Link
          href="/s/ada-bakery"
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-muted transition-colors hover:bg-white/[0.04] hover:text-fg"
        >
          <ArrowUpRight className="h-4 w-4 text-faint" />
          Back to website
        </Link>
        <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2">
          <Avatar name="Ada Obi" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-fg">Ada Obi</p>
            <p className="truncate text-[11px] text-faint">ada@bakery.com</p>
          </div>
          <button
            aria-label="Log out"
            onClick={() => {
              toast("Signed out", "info");
              router.push("/login");
            }}
            className="text-faint transition-colors hover:text-fg"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [unread, setUnread] = useState(true);

  const results = q.trim()
    ? nav.filter((n) => n.label.toLowerCase().includes(q.trim().toLowerCase()))
    : [];

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-svh bg-bg text-fg lg:grid lg:grid-cols-[260px_1fr]">
      {open ? (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-[260px] border-r border-white/[0.08] bg-bg-soft transition-transform duration-300 lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button
          onClick={() => setOpen(false)}
          aria-label="Close menu"
          className="absolute right-3 top-4 grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-white/[0.06] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
        <SidebarBody pathname={pathname} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/[0.08] bg-bg/80 px-4 backdrop-blur-xl sm:px-6">
          <button
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            className="grid h-9 w-9 place-items-center rounded-lg border border-white/[0.08] text-muted hover:text-fg lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="relative hidden max-w-sm flex-1 sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && results[0]) {
                  router.push(results[0].href);
                  setQ("");
                }
              }}
              aria-label="Search dashboard"
              placeholder="Jump to…"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
            />
            {q.trim() && results.length > 0 ? (
              <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-white/10 bg-bg-soft p-1 shadow-xl">
                {results.map((r) => (
                  <button
                    key={r.href}
                    onClick={() => {
                      router.push(r.href);
                      setQ("");
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-muted hover:bg-white/5 hover:text-fg"
                  >
                    <r.icon className="h-4 w-4 text-faint" />
                    {r.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                className="relative grid h-9 w-9 place-items-center rounded-lg border border-white/[0.08] text-muted hover:text-fg"
              >
                <Bell className="h-4 w-4" />
                {unread ? (
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-brand-2" />
                ) : null}
              </button>
              {notifOpen ? (
                <div className="absolute right-0 top-full z-30 mt-2 w-72 overflow-hidden rounded-xl border border-white/10 bg-bg-soft shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
                    <span className="text-[13px] font-medium text-fg">Notifications</span>
                    <button
                      onClick={() => {
                        setNotifOpen(false);
                        setUnread(false);
                        toast("All caught up", "info");
                      }}
                      className="text-[11px] text-brand-2 hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <ul className="divide-y divide-white/[0.06]">
                    {[
                      { t: "New order #ORD-1042", d: "2m" },
                      { t: "Payout of ₦1.2M sent", d: "26m" },
                      { t: "Cinnamon Roll is low on stock", d: "1h" },
                    ].map((n) => (
                      <li key={n.t}>
                        <button
                          onClick={() => {
                            setNotifOpen(false);
                            toast(n.t, "info");
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-white/5"
                        >
                          <span className="text-[12px] text-muted">{n.t}</span>
                          <span className="text-[10px] text-faint">{n.d}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <Link
              href="/s/ada-bakery"
              className="hidden items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:border-white/20 hover:text-fg sm:inline-flex"
            >
              View site
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <button
              onClick={() => router.push("/dashboard/settings")}
              aria-label="Account settings"
              className="rounded-full"
            >
              <Avatar name="Ada Obi" />
            </button>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
