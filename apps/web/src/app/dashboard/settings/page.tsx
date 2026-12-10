"use client";

import { useState } from "react";
import {
  Check,
  CreditCard,
  Globe,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, Panel, Progress, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

const tabs = ["General", "Store", "Payments", "Team", "Billing", "Domains"] as const;
type Tab = (typeof tabs)[number];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "text-sm font-medium text-fg/90";

const STORE_DEFAULTS = {
  name: "Ada's Bakery",
  slug: "ada-bakery",
  email: "hello@bakery.com",
  description: "Fresh, handmade breads and pastries baked every morning in Lagos.",
  currency: "NGN",
  timezone: "lagos",
};

const accents = ["#d95a30", "#e9993f", "#8faa68", "#a9c07a", "#e9b45a", "#8a5a3c"];

function Toggle({
  checked,
  onChange,
  title,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={title}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-center justify-between gap-4 py-3 text-left"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-fg">{title}</span>
        {description ? <span className="block text-xs text-faint">{description}</span> : null}
      </span>
      <span
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full transition-colors",
          checked ? "bg-brand" : "bg-white/10",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("General");
  const [saving, setSaving] = useState(false);

  const [profile, setProfile] = useState({ name: "Ada Obi", email: "ada@bakery.com" });
  const [prefs, setPrefs] = useState({ email: true, updates: true, weekly: false });
  const [store, setStore] = useState(STORE_DEFAULTS);
  const [accent, setAccent] = useState(accents[0]);

  const [team, setTeam] = useState([
    { name: "Ada Obi", email: "ada@bakery.com", role: "Owner" },
    { name: "Tunde Bello", email: "tunde@bakery.com", role: "Admin" },
  ]);
  const [invite, setInvite] = useState("");

  const [domains, setDomains] = useState<string[]>([]);
  const [newDomain, setNewDomain] = useState("");

  const [confirmDelete, setConfirmDelete] = useState(false);

  function save(message = "Changes saved") {
    setSaving(true);
    window.setTimeout(() => {
      setSaving(false);
      toast(message, "success");
    }, 500);
  }

  function addMember() {
    const email = invite.trim();
    if (!email || !email.includes("@")) {
      toast("Enter a valid email address", "error");
      return;
    }
    if (team.some((m) => m.email === email)) {
      toast("That person is already on the team", "error");
      return;
    }
    const name = email.split("@")[0].replace(/[._-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    setTeam([...team, { name, email, role: "Member" }]);
    setInvite("");
    toast(`Invite sent to ${email}`, "success");
  }

  function addDomain() {
    const value = newDomain.trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(value)) {
      toast("Enter a valid domain like shop.com", "error");
      return;
    }
    if (domains.includes(value)) {
      toast("That domain is already added", "error");
      return;
    }
    setDomains([...domains, value]);
    setNewDomain("");
    toast("Domain added — add the DNS records to verify", "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Manage your store details and preferences.">
        <Button size="sm" onClick={() => save()} disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-[200px_1fr]">
        <nav className="flex gap-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-surface/60 p-2 lg:flex-col lg:overflow-visible">
          {tabs.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "whitespace-nowrap rounded-lg px-3 py-2 text-left text-[13px] transition-colors",
                tab === t
                  ? "bg-white/[0.07] font-medium text-fg"
                  : "text-muted hover:bg-white/[0.04] hover:text-fg",
              )}
            >
              {t}
            </button>
          ))}
        </nav>

        <div className="space-y-4">
          {tab === "General" ? (
            <>
              <Panel title="Profile" description="How you appear inside Brandloomia.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className={label}>Full name</label>
                    <input
                      className={input}
                      value={profile.name}
                      onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className={label}>Email</label>
                    <input
                      type="email"
                      className={input}
                      value={profile.email}
                      onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                    />
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="h-4 w-4 text-faint" />
                    <div>
                      <p className="text-sm font-medium text-fg">Password</p>
                      <p className="text-xs text-faint">Last changed 3 months ago</p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => toast("Password reset link sent to your email", "info")}
                  >
                    Change
                  </Button>
                </div>
              </Panel>

              <Panel title="Notifications" description="Choose what we email you about.">
                <div className="divide-y divide-white/[0.06]">
                  <Toggle
                    title="Order notifications"
                    description="Get an email whenever you receive an order."
                    checked={prefs.email}
                    onChange={(v) => setPrefs({ ...prefs, email: v })}
                  />
                  <Toggle
                    title="Product updates"
                    description="New features and improvements to Brandloomia."
                    checked={prefs.updates}
                    onChange={(v) => setPrefs({ ...prefs, updates: v })}
                  />
                  <Toggle
                    title="Weekly summary"
                    description="A Monday recap of sales, visits and top products."
                    checked={prefs.weekly}
                    onChange={(v) => setPrefs({ ...prefs, weekly: v })}
                  />
                </div>
              </Panel>
            </>
          ) : null}

          {tab === "Store" ? (
            <>
              <Panel title="Store details" description="Shown across your website and emails.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className={label}>Store name</label>
                    <input
                      className={input}
                      value={store.name}
                      onChange={(e) => setStore({ ...store, name: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className={label}>Site address</label>
                    <div className="flex items-center rounded-lg border border-white/[0.08] bg-white/[0.03]">
                      <input
                        className="h-10 flex-1 bg-transparent px-3 text-sm text-fg focus:outline-none"
                        value={store.slug}
                        onChange={(e) =>
                          setStore({ ...store, slug: e.target.value.replace(/\s+/g, "-").toLowerCase() })
                        }
                      />
                      <span className="border-l border-white/[0.08] px-3 text-xs text-faint">
                        .brandloomia.com
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className={label}>Support email</label>
                    <input
                      type="email"
                      className={input}
                      value={store.email}
                      onChange={(e) => setStore({ ...store, email: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className={label}>Description</label>
                    <textarea
                      className="min-h-[90px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
                      value={store.description}
                      onChange={(e) => setStore({ ...store, description: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className={label}>Currency</label>
                    <select
                      className={input}
                      value={store.currency}
                      onChange={(e) => setStore({ ...store, currency: e.target.value })}
                    >
                      <option value="NGN">Nigerian Naira (₦)</option>
                      <option value="USD">US Dollar ($)</option>
                      <option value="GBP">British Pound (£)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className={label}>Timezone</label>
                    <select
                      className={input}
                      value={store.timezone}
                      onChange={(e) => setStore({ ...store, timezone: e.target.value })}
                    >
                      <option value="lagos">Africa/Lagos (GMT+1)</option>
                      <option value="london">Europe/London</option>
                      <option value="ny">America/New_York</option>
                    </select>
                  </div>
                </div>

                <div className="mt-5 flex justify-end gap-2 border-t border-white/[0.06] pt-4">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setStore(STORE_DEFAULTS);
                      toast("Changes discarded", "info");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button size="sm" onClick={() => save("Store details saved")} disabled={saving}>
                    Save changes
                  </Button>
                </div>
              </Panel>

              <Panel title="Branding" description="Match the dashboard and emails to your brand.">
                <p className={label}>Accent colour</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {accents.map((c) => (
                    <button
                      key={c}
                      onClick={() => setAccent(c)}
                      aria-label={`Use ${c}`}
                      aria-pressed={accent === c}
                      className={cn(
                        "grid h-9 w-9 place-items-center rounded-full ring-offset-2 ring-offset-bg transition-all",
                        accent === c ? "ring-2 ring-white/70" : "ring-1 ring-white/10",
                      )}
                      style={{ background: c }}
                    >
                      {accent === c ? <Check className="h-4 w-4 text-white" /> : null}
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex items-center justify-between rounded-lg border border-dashed border-white/10 p-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5">
                      <Upload className="h-4 w-4 text-faint" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-fg">Logo</p>
                      <p className="text-xs text-faint">PNG or SVG, at least 256px</p>
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => toast("Logo upload coming soon", "info")}>
                    Upload
                  </Button>
                </div>
              </Panel>
            </>
          ) : null}

          {tab === "Payments" ? (
            <>
              <Panel title="Payment providers" description="Connect a provider to accept money.">
                <div className="space-y-2">
                  {[
                    { name: "Paystack", note: "Cards, bank transfer, USSD", connected: true },
                    { name: "Flutterwave", note: "Cards and mobile money", connected: false },
                    { name: "Stripe", note: "International cards", connected: false },
                  ].map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5">
                          <CreditCard className="h-4 w-4 text-muted" />
                        </span>
                        <div>
                          <p className="text-sm font-medium text-fg">{p.name}</p>
                          <p className="text-xs text-faint">{p.note}</p>
                        </div>
                      </div>
                      {p.connected ? (
                        <StatusPill status="active" />
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => toast(`Connect ${p.name} from the live dashboard`, "info")}
                        >
                          Connect
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Payouts" description="Where your money is settled.">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5">
                      <Wallet className="h-4 w-4 text-muted" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-fg">GTBank •••• 4821</p>
                      <p className="text-xs text-faint">Daily payouts, next at 6:00 PM</p>
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => toast("Payout settings coming soon", "info")}>
                    Manage
                  </Button>
                </div>
              </Panel>
            </>
          ) : null}

          {tab === "Team" ? (
            <Panel title="Team members" description="People who can manage this store." action={<StatusPill status="active" />}>
              <div className="space-y-2">
                {team.map((m) => (
                  <div
                    key={m.email}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-white/5 text-xs font-semibold text-fg">
                        {m.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-fg">{m.name}</p>
                        <p className="text-xs text-faint">{m.email}</p>
                      </div>
                    </div>
                    <span className="text-xs text-muted">{m.role}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-white/[0.06] pt-4 sm:flex-row">
                <div className="relative flex-1">
                  <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                  <input
                    className={cn(input, "pl-9")}
                    placeholder="teammate@business.com"
                    value={invite}
                    onChange={(e) => setInvite(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addMember()}
                  />
                </div>
                <Button size="sm" onClick={addMember}>
                  <Plus className="h-4 w-4" />
                  Invite
                </Button>
              </div>
            </Panel>
          ) : null}

          {tab === "Billing" ? (
            <>
              <Panel title="Current plan" description="You're on the Pro plan." action={<StatusPill status="active" />}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-2xl font-semibold tracking-tight text-fg">
                      ₦25,000<span className="text-sm font-normal text-muted">/month</span>
                    </p>
                    <p className="mt-1 text-xs text-faint">Renews on 9 January 2027</p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => toast("Opening billing portal…", "info")}>
                      Manage billing
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-brand/40 text-brand hover:bg-brand/10"
                      onClick={() => toast("Cancellation scheduled for period end", "info")}
                    >
                      Cancel plan
                    </Button>
                  </div>
                </div>
                <div className="mt-5 space-y-3 border-t border-white/[0.06] pt-4">
                  {[
                    { label: "Sites", value: 40, hint: "2 of 5" },
                    { label: "Products", value: 8, hint: "8 of 100" },
                    { label: "Storage", value: 22, hint: "1.1 GB of 5 GB" },
                  ].map((u) => (
                    <div key={u.label}>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-muted">{u.label}</span>
                        <span className="text-faint">{u.hint}</span>
                      </div>
                      <Progress value={u.value} />
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Invoices" description="Download receipts for your records.">
                <div className="space-y-2">
                  {[
                    { id: "INV-2026-012", amount: "₦25,000", date: "9 Dec 2026" },
                    { id: "INV-2026-011", amount: "₦25,000", date: "9 Nov 2026" },
                    { id: "INV-2026-010", amount: "₦25,000", date: "9 Oct 2026" },
                  ].map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"
                    >
                      <div>
                        <p className="font-mono text-xs text-fg">{inv.id}</p>
                        <p className="text-xs text-faint">{inv.date}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium text-fg">{inv.amount}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toast(`Downloading ${inv.id}`, "info")}
                        >
                          Download
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            </>
          ) : null}

          {tab === "Domains" ? (
            <>
              <Panel title="Domains" description="Connect the addresses that point to your site.">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                    <div className="flex items-center gap-3">
                      <Globe className="h-4 w-4 text-faint" />
                      <div>
                        <p className="text-sm font-medium text-fg">ada-bakery.brandloomia.com</p>
                        <p className="text-xs text-faint">Default subdomain</p>
                      </div>
                    </div>
                    <StatusPill status="active" />
                  </div>
                  {domains.map((d) => (
                    <div
                      key={d}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"
                    >
                      <div className="flex items-center gap-3">
                        <Globe className="h-4 w-4 text-faint" />
                        <div>
                          <p className="text-sm font-medium text-fg">{d}</p>
                          <p className="text-xs text-faint">Pending DNS verification</p>
                        </div>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => toast("Verification started", "info")}>
                        Verify
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-col gap-2 border-t border-white/[0.06] pt-4 sm:flex-row">
                  <input
                    className={input}
                    placeholder="shop.yourdomain.com"
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addDomain()}
                  />
                  <Button size="sm" onClick={addDomain}>
                    <Plus className="h-4 w-4" />
                    Add domain
                  </Button>
                </div>
              </Panel>

              <Panel title="SSL & security" description="We secure every connection automatically.">
                <div className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                  <ShieldCheck className="h-5 w-5 text-lime" />
                  <div>
                    <p className="text-sm font-medium text-fg">SSL certificates active</p>
                    <p className="text-xs text-faint">Auto-renewing. No action needed.</p>
                  </div>
                </div>
              </Panel>
            </>
          ) : null}

          {tab === "General" || tab === "Store" ? (
            <Panel title="Danger zone" description="Irreversible actions for this site.">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-medium text-fg">Delete this site</p>
                  <p className="text-xs text-faint">
                    Permanently remove the site, products and order history.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-brand/40 text-brand hover:bg-brand/10"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete site
                </Button>
              </div>
            </Panel>
          ) : null}
        </div>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this site?"
        description="This removes the site, its products and all order history. This cannot be undone."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-brand text-white hover:bg-brand"
              onClick={() => {
                setConfirmDelete(false);
                toast("Site scheduled for deletion", "info");
              }}
            >
              Yes, delete
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          Consider exporting your orders and customers first. You can download them from the Orders
          and Customers pages.
        </p>
      </Modal>
    </div>
  );
}
