"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Trash2 } from "lucide-react";
import type { StaffInvitationSummary, StaffMember, StaffPermission } from "@brandloomia/shared";
import { Button } from "@/components/ui";
import { Avatar, Panel } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage } from "@/lib/api";

const permissions: { key: StaffPermission; label: string }[] = [
  { key: "site.edit", label: "Edit the website" },
  { key: "site.publish", label: "Publish the website" },
  { key: "content.manage", label: "Manage blog and content" },
  { key: "products.manage", label: "Manage products" },
  { key: "orders.view", label: "See orders" },
  { key: "orders.manage", label: "Manage orders" },
  { key: "analytics.view", label: "See analytics" },
];
const labelFor = (key: string) => permissions.find((item) => item.key === key)?.label ?? key;

function Checks({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {permissions.map((item) => (
        <label key={item.key} className="flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand"
            checked={value.includes(item.key)}
            onChange={(e) => onChange(e.target.checked ? [...value, item.key] : value.filter((key) => key !== item.key))}
          />
          {item.label}
        </label>
      ))}
    </div>
  );
}

export function TeamPanel() {
  const [data, setData] = useState<{ staff: StaffMember[]; invites: StaffInvitationSummary[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [email, setEmail] = useState("");
  const [chosen, setChosen] = useState<string[]>(["site.edit", "content.manage"]);
  const [editing, setEditing] = useState<{ userId: string; permissions: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const [staff, invites] = await Promise.all([
          apiFetch<{ items: StaffMember[] }>("/staff", { signal }),
          apiFetch<{ items: StaffInvitationSummary[] }>("/staff-invitations", { signal }),
        ]);
        if (!signal.aborted) setData({ staff: staff.items, invites: invites.items });
      } catch (err) {
        if (!signal.aborted) setError(errorMessage(err));
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      toast(done);
      setAttempt((n) => n + 1);
      return true;
    } catch (err) {
      toast(errorMessage(err), "error");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: FormEvent) {
    event.preventDefault();
    const sent = await run(
      () => apiFetch("/staff-invitations", { method: "POST", body: { email: email.trim(), permissions: chosen } }),
      `Invitation sent to ${email.trim()}`,
    );
    if (sent) setEmail("");
  }

  if (!data) {
    return (
      <Panel title="Team">
        <p className="text-sm text-muted">{error ?? "Loading your team…"}</p>
      </Panel>
    );
  }

  return (
    <>
      <Panel title="Team members" description="People who can sign in to this business.">
        <ul className="space-y-2">
          {data.staff.map((member) => (
            <li key={member.userId} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="flex flex-wrap items-center gap-3">
                <Avatar name={member.name ?? member.email} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium text-fg">{member.name ?? member.email}</p>
                  <p className="truncate text-xs text-faint">{member.role === "owner" ? "Owner · can do everything" : member.permissions.map(labelFor).join(", ") || "Can view only"}</p>
                </div>
                {member.role === "staff" ? (
                  <>
                    <Button type="button" size="sm" variant="secondary" onClick={() => setEditing({ userId: member.userId, permissions: member.permissions })}>
                      Change access
                    </Button>
                    <button
                      type="button"
                      aria-label={`Remove ${member.email}`}
                      className="p-2 text-faint hover:text-brand"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Remove ${member.email}? They lose access at once.`)) {
                          void run(() => apiFetch(`/staff/${member.userId}`, { method: "DELETE" }), "Removed");
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                ) : null}
              </div>
              {editing?.userId === member.userId ? (
                <div className="mt-3 space-y-3 border-t border-white/[0.06] pt-3">
                  <Checks value={editing.permissions} onChange={(next) => setEditing({ userId: member.userId, permissions: next })} />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run(() => apiFetch(`/staff/${member.userId}`, { method: "PATCH", body: { permissions: editing.permissions } }), "Access updated").then(
                          (ok) => ok && setEditing(null),
                        )
                      }
                    >
                      Save access
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
          {data.invites.map((invitation) => (
            <li key={invitation.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-white/10 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-fg">{invitation.email}</p>
                <p className="text-xs text-faint">Invitation not accepted yet</p>
              </div>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => apiFetch(`/staff-invitations/${invitation.id}`, { method: "DELETE" }), "Invitation cancelled")}>
                Cancel invite
              </Button>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Invite someone" description="They get an email link that lasts 7 days.">
        <form onSubmit={(e) => void invite(e)} className="space-y-3">
          <input
            type="email"
            required
            aria-label="Email address"
            placeholder="teammate@business.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
          <Checks value={chosen} onChange={setChosen} />
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Send invitation
          </Button>
        </form>
      </Panel>
    </>
  );
}
