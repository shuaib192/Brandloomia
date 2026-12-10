"use client";

import { useState } from "react";
import { Mail, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, Panel, Progress, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

type Campaign = {
  id: string;
  name: string;
  subject: string;
  audience: string;
  recipients: number;
  openRate: number;
  status: "sent" | "draft" | "scheduled";
};

const seed: Campaign[] = [
  { id: "m1", name: "Weekend restock", subject: "Fresh loaves are back 🥖", audience: "All customers", recipients: 3910, openRate: 42, status: "sent" },
  { id: "m2", name: "Black Friday", subject: "30% off everything, this weekend only", audience: "All customers", recipients: 0, openRate: 0, status: "draft" },
  { id: "m3", name: "New pastry launch", subject: "Meet the pistachio croissant", audience: "Repeat buyers", recipients: 1240, openRate: 0, status: "scheduled" },
];

const seedAutomations = [
  { id: "a1", name: "Welcome email", desc: "Sent when someone joins your list", enabled: true },
  { id: "a2", name: "Abandoned cart", desc: "Nudge shoppers who didn't check out", enabled: true },
  { id: "a3", name: "Order follow-up", desc: "Ask for a review 3 days after delivery", enabled: false },
  { id: "a4", name: "Win-back", desc: "Reach customers who haven't ordered in 60 days", enabled: false },
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export default function MarketingPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>(seed);
  const [automations, setAutomations] = useState(seedAutomations);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", subject: "", audience: "All customers" });

  function create() {
    if (!draft.name.trim() || !draft.subject.trim()) {
      toast("Add a name and subject", "error");
      return;
    }
    setCampaigns((prev) => [
      {
        id: `m${Date.now()}`,
        name: draft.name.trim(),
        subject: draft.subject.trim(),
        audience: draft.audience,
        recipients: 0,
        openRate: 0,
        status: "draft",
      },
      ...prev,
    ]);
    setDraft({ name: "", subject: "", audience: "All customers" });
    setOpen(false);
    toast("Campaign saved as draft", "success");
  }

  function send(id: string) {
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, status: "sent", recipients: 3910, openRate: 38 } : c,
      ),
    );
    toast("Campaign sent to 3,910 customers", "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Marketing" description="Email the people who already love what you make.">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New campaign
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Subscribers" value="3,910" delta="+7.2%" up />
        <StatCard label="Avg. open rate" value="42%" delta="+3.1%" up />
        <StatCard label="Campaigns" value={String(campaigns.length)} />
        <StatCard label="Revenue from email" value="₦820K" delta="+18.4%" up />
      </div>

      <Panel title="Campaigns" description="Create, schedule and send.">
        <div className="space-y-2">
          {campaigns.map((c) => (
            <div
              key={c.id}
              className="flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/5">
                  <Mail className="h-4 w-4 text-muted" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-fg">{c.name}</p>
                  <p className="truncate text-xs text-faint">{c.subject}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 sm:shrink-0">
                <StatusPill status={c.status} />
                {c.status === "sent" ? (
                  <div className="hidden w-28 sm:block">
                    <p className="mb-1 text-[10px] text-faint">{c.openRate}% opened</p>
                    <Progress value={c.openRate} />
                  </div>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => send(c.id)}>
                    <Send className="h-3.5 w-3.5" />
                    {c.status === "scheduled" ? "Send now" : "Send"}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Automations" description="Set it once, let it run forever.">
        <div className="divide-y divide-white/[0.06]">
          {automations.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium text-fg">{a.name}</p>
                <p className="text-xs text-faint">{a.desc}</p>
              </div>
              <button
                role="switch"
                aria-checked={a.enabled}
                aria-label={a.name}
                onClick={() => {
                  setAutomations((prev) =>
                    prev.map((x) => (x.id === a.id ? { ...x, enabled: !x.enabled } : x)),
                  );
                  toast(`${a.name} ${a.enabled ? "paused" : "enabled"}`, "success");
                }}
                className={cn(
                  "relative h-6 w-10 shrink-0 rounded-full transition-colors",
                  a.enabled ? "bg-brand" : "bg-white/10",
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
                    a.enabled ? "translate-x-[18px]" : "translate-x-0.5",
                  )}
                />
              </button>
            </div>
          ))}
        </div>
      </Panel>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New campaign"
        description="Write it now, send when you're ready."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={create}>
              Save draft
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Campaign name</label>
            <input
              className={input}
              placeholder="Weekend restock"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Subject</label>
            <input
              className={input}
              placeholder="Fresh loaves are back 🥖"
              value={draft.subject}
              onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Audience</label>
            <select
              className={input}
              value={draft.audience}
              onChange={(e) => setDraft({ ...draft, audience: e.target.value })}
            >
              <option>All customers</option>
              <option>Repeat buyers</option>
              <option>New subscribers</option>
            </select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
