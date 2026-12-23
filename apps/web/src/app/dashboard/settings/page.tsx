"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BillingPanel } from "@/components/dashboard/billing-panel";
import { TeamPanel } from "@/components/dashboard/team-panel";
import { PageHeader, Panel } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";

const tabs = ["Account", "Team", "Billing"] as const;

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-60";
const label = "flex flex-col gap-1.5 text-sm font-medium text-fg/90";

function AccountPanel() {
  const { me, refresh } = useAuth();
  const [name, setName] = useState(me.user.name ?? "");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState<"name" | "password" | null>(null);

  async function run(which: "name" | "password", action: () => Promise<unknown>, done: string) {
    setBusy(which);
    try {
      await action();
      toast(done);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  }

  function saveName(event: FormEvent) {
    event.preventDefault();
    void run("name", async () => {
      await apiFetch("/auth/me", { method: "PATCH", body: { name: name.trim() || null } });
      await refresh();
    }, "Name saved");
  }

  function savePassword(event: FormEvent) {
    event.preventDefault();
    void run("password", async () => {
      await apiFetch("/auth/password/change", { method: "POST", body: { currentPassword: current, newPassword: next } });
      setCurrent("");
      setNext("");
    }, "Password changed");
  }

  const spinner = <Loader2 className="h-3.5 w-3.5 animate-spin" />;

  return (
    <>
      <Panel title="Profile">
        <form onSubmit={saveName} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              Full name
              <input className={input} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className={label}>
              Email
              <input className={input} value={me.user.email} disabled />
            </label>
          </div>
          <Button type="submit" size="sm" disabled={busy !== null}>
            {busy === "name" ? spinner : null} Save name
          </Button>
        </form>
      </Panel>
      <Panel title="Password" description="At least 10 characters is a good idea.">
        <form onSubmit={savePassword} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              Current password
              <input type="password" required autoComplete="current-password" className={input} value={current} onChange={(e) => setCurrent(e.target.value)} />
            </label>
            <label className={label}>
              New password
              <input type="password" required autoComplete="new-password" className={input} value={next} onChange={(e) => setNext(e.target.value)} />
            </label>
          </div>
          <Button type="submit" size="sm" disabled={busy !== null}>
            {busy === "password" ? spinner : null} Change password
          </Button>
        </form>
      </Panel>
    </>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState<(typeof tabs)[number]>("Account");

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your account, your team and your plan." />
      <div className="flex gap-1" role="group" aria-label="Settings section">
        {tabs.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={tab === item}
            onClick={() => setTab(item)}
            className={cn("rounded-full px-4 py-2 text-sm transition-colors", tab === item ? "bg-white/10 text-fg" : "text-muted hover:text-fg")}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="space-y-4">{tab === "Account" ? <AccountPanel /> : tab === "Team" ? <TeamPanel /> : <BillingPanel />}</div>
    </div>
  );
}
