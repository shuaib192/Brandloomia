"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3,
  CalendarDays,
  Check,
  ChevronsUpDown,
  Contact,
  FileText,
  Globe,
  GraduationCap,
  LayoutDashboard,
  LayoutTemplate,
  List,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Package,
  Plug,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Tag,
  Users,
  X,
} from "lucide-react";
import { BrandMark, Button } from "@/components/ui";
import { Avatar } from "@/components/dashboard/ui";
import { useAuth } from "@/components/auth-provider";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage, isUnauthenticated } from "@/lib/api";
import { cn } from "@/lib/utils";

const nav = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, group: "Workspace" },
  { label: "AI builder", href: "/dashboard/builder", icon: Sparkles, group: "Workspace" },
  { label: "Sites", href: "/dashboard/sites", icon: Globe, group: "Workspace" },
  { label: "Content", href: "/dashboard/content", icon: FileText, group: "Workspace" },
  { label: "Menus", href: "/dashboard/menus", icon: List, group: "Workspace" },
  { label: "Messages", href: "/dashboard/messages", icon: Mail, group: "Workspace" },
  { label: "Orders", href: "/dashboard/orders", icon: ShoppingBag, group: "Workspace", soon: true },
  { label: "Products", href: "/dashboard/products", icon: Package, group: "Workspace", soon: true },
  { label: "Customers", href: "/dashboard/customers", icon: Users, group: "Workspace", soon: true },
  { label: "Analytics", href: "/dashboard/analytics", icon: BarChart3, group: "Workspace", soon: true },
  { label: "Marketing", href: "/dashboard/marketing", icon: Megaphone, group: "Grow", soon: true },
  { label: "Discounts", href: "/dashboard/discounts", icon: Tag, group: "Grow", soon: true },
  { label: "Bookings", href: "/dashboard/bookings", icon: CalendarDays, group: "Grow", soon: true },
  { label: "Courses", href: "/dashboard/courses", icon: GraduationCap, group: "Grow", soon: true },
  { label: "Cards", href: "/dashboard/cards", icon: Contact, group: "Grow", soon: true },
  { label: "Domains", href: "/dashboard/domains", icon: Globe, group: "Manage", soon: true },
  { label: "Integrations", href: "/dashboard/integrations", icon: Plug, group: "Manage", soon: true },
  { label: "Templates", href: "/dashboard/templates", icon: LayoutTemplate, group: "Manage", soon: true },
  { label: "Settings", href: "/dashboard/settings", icon: Settings, group: "Manage" },
];

const groups = ["Workspace", "Grow", "Manage"];

function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);
}

function initialsFor(name: string | null, email: string) {
  const source = name?.trim() || email.split("@")[0] || "You";
  return source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function SidebarBody({ pathname }: { pathname: string }) {
  const { me, logout, switchTenant } = useAuth();
  const [wsOpen, setWsOpen] = useState(false);
  const active = me.tenants.find((tenant) => tenant.id === me.activeTenantId) ?? me.tenants[0];
  const displayName = me.user.name ?? me.user.email;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 border-b border-white/[0.06] px-5">
        <BrandMark />
        <span className="text-[1.05rem] font-semibold tracking-tight text-fg">Brandloomia</span>
      </div>

      <div className="px-3 py-4">
        <div className="relative">
          <button
            type="button"
            onClick={() => setWsOpen((v) => !v)}
            aria-expanded={wsOpen}
            className="flex w-full items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2 text-left transition-colors hover:border-white/15"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[linear-gradient(135deg,#d95a30,#e9993f)] text-[10px] font-bold text-white">
              {(active?.name ?? "W")[0]?.toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-fg">
                {active?.name ?? "Workspace"}
              </span>
              <span className="block truncate text-[11px] text-faint">
                {active ? `${active.role} · ${active.slug}` : "No active workspace"}
              </span>
            </span>
            {me.tenants.length > 1 ? <ChevronsUpDown className="h-3.5 w-3.5 text-faint" /> : null}
          </button>

          {wsOpen && me.tenants.length > 1 ? (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-white/10 bg-bg-soft p-1 shadow-xl">
              {me.tenants.map((tenant) => (
                <button
                  key={tenant.id}
                  type="button"
                  disabled={me.impersonated}
                  onClick={() => {
                    setWsOpen(false);
                    if (tenant.id !== active?.id) void switchTenant(tenant.id);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[linear-gradient(135deg,#d95a30,#e9993f)] text-[10px] font-bold text-white">
                    {tenant.name[0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-fg">{tenant.name}</span>
                    <span className="block truncate text-[11px] text-faint">{tenant.slug}</span>
                  </span>
                  {tenant.id === active?.id ? <Check className="h-3.5 w-3.5 text-brand-2" /> : null}
                </button>
              ))}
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
                  const activeNav = isActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={activeNav ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                        activeNav
                          ? "bg-white/[0.07] text-fg"
                          : "text-muted hover:bg-white/[0.04] hover:text-fg",
                      )}
                    >
                      <item.icon className={cn("h-4 w-4", activeNav ? "text-brand-2" : "text-faint")} />
                      {item.label}
                      {"soon" in item ? <span className="ml-auto rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-faint">Soon</span> : null}
                    </Link>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-2 px-3 py-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2">
          <Avatar name={initialsFor(me.user.name, me.user.email)} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-fg">{displayName}</p>
            <p className="truncate text-[11px] text-faint">{me.user.email}</p>
          </div>
          <button
            type="button"
            aria-label="Log out"
            onClick={() => void logout()}
            className="text-faint transition-colors hover:text-fg"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function VerificationBanner() {
  const { me, refresh } = useAuth();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  if (me.user.emailVerified) return null;

  async function resend() {
    if (sending) return;
    setSending(true);
    try {
      const result = await apiFetch<{ message: string }>("/auth/email/resend", { method: "POST" });
      toast(result.message, "info");
      await refresh();
    } catch (error) {
      if (isUnauthenticated(error)) {
        router.replace("/login");
        return;
      }
      toast(errorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mb-5 flex flex-col gap-3 rounded-xl border border-amber/25 bg-amber/10 px-4 py-3 text-sm text-fg sm:flex-row sm:items-center sm:justify-between">
      <p>
        <span className="font-medium">Verify your email to publish.</span>{" "}
        <span className="text-muted">Check your inbox for the verification link.</span>
      </p>
      <Button variant="secondary" size="sm" disabled={sending} onClick={() => void resend()}>
        {sending ? "Sending…" : "Resend email"}
      </Button>
    </div>
  );
}

function ImpersonationBanner() {
  const { me } = useAuth();
  const router = useRouter();
  const [ending, setEnding] = useState(false);

  async function endImpersonation() {
    if (ending) return;
    setEnding(true);
    try {
      await apiFetch<{ message: string }>("/auth/impersonation/end", { method: "POST" });
    } catch (error) {
      if (!isUnauthenticated(error)) {
        toast(errorMessage(error), "error");
        setEnding(false);
        return;
      }
    }
    router.replace("/login");
  }

  if (!me.impersonated) return null;

  return (
    <div className="mb-5 flex flex-col gap-3 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm text-fg sm:flex-row sm:items-center sm:justify-between">
      <p>
        <span className="font-medium">You are viewing as {me.user.email}.</span>{" "}
        <span className="text-muted">Impersonation ends automatically after 30 minutes.</span>
      </p>
      <Button variant="secondary" size="sm" disabled={ending} onClick={() => void endImpersonation()}>
        {ending ? "Ending…" : "End impersonation"}
      </Button>
    </div>
  );
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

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
          type="button"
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
            type="button"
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
                    type="button"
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
            <Link
              href="/dashboard/settings"
              className="rounded-lg border border-white/[0.08] px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:border-white/20 hover:text-fg"
            >
              Account settings
            </Link>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <ImpersonationBanner />
          <VerificationBanner />
          {children}
        </main>
      </div>
    </div>
  );
}
