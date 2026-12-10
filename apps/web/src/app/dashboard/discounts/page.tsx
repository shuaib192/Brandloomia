"use client";

import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, Panel, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { ngn } from "@/lib/mock";
import { cn } from "@/lib/utils";

type Coupon = {
  id: string;
  code: string;
  type: "percent" | "fixed";
  value: number;
  uses: number;
  limit: number;
  active: boolean;
};

const seed: Coupon[] = [
  { id: "c1", code: "WELCOME10", type: "percent", value: 10, uses: 128, limit: 500, active: true },
  { id: "c2", code: "FREESHIP", type: "fixed", value: 2500, uses: 64, limit: 200, active: true },
  { id: "c3", code: "EID2026", type: "percent", value: 15, uses: 41, limit: 100, active: false },
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export default function DiscountsPage() {
  const [list, setList] = useState<Coupon[]>(seed);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ code: "", type: "percent" as Coupon["type"], value: "", limit: "" });
  const [saving, setSaving] = useState(false);

  const active = list.filter((c) => c.active).length;
  const redemptions = list.reduce((s, c) => s + c.uses, 0);

  function toggle(id: string) {
    setList((prev) => prev.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
    toast("Discount updated", "success");
  }

  function create() {
    if (!draft.code.trim()) {
      toast("Enter a discount code", "error");
      return;
    }
    if (list.some((c) => c.code.toLowerCase() === draft.code.trim().toLowerCase())) {
      toast("That code already exists", "error");
      return;
    }
    const value = Number(draft.value);
    if (!Number.isFinite(value) || value <= 0) {
      toast("Enter a valid value", "error");
      return;
    }
    setSaving(true);
    window.setTimeout(() => {
      setList((prev) => [
        {
          id: `c${Date.now()}`,
          code: draft.code.trim().toUpperCase(),
          type: draft.type,
          value,
          uses: 0,
          limit: Number(draft.limit) || 100,
          active: true,
        },
        ...prev,
      ]);
      setDraft({ code: "", type: "percent", value: "", limit: "" });
      setSaving(false);
      setOpen(false);
      toast("Discount created", "success");
    }, 400);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Discounts" description="Create codes that bring customers back.">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New discount
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active codes" value={String(active)} hint={`${list.length} total`} />
        <StatCard label="Redemptions" value={String(redemptions)} delta="+22.4%" up />
        <StatCard label="Discount value" value={ngn(256400)} hint="Given this month" />
        <StatCard label="Revenue from codes" value={ngn(1840000)} delta="+18.0%" up />
      </div>

      <Panel title="All discounts" description={`${list.length} codes`}>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-faint">
                <th className="pb-3 font-medium">Code</th>
                <th className="pb-3 font-medium">Value</th>
                <th className="pb-3 font-medium">Used</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3" />
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} className="border-t border-white/[0.06] hover:bg-white/[0.02]">
                  <td className="py-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md border border-dashed border-white/20 bg-white/[0.03] px-2 py-1 font-mono text-xs font-medium text-fg">
                        {c.code}
                      </span>
                      <button
                        aria-label="Copy code"
                        onClick={() => {
                          navigator.clipboard?.writeText(c.code).catch(() => {});
                          toast("Code copied", "info");
                        }}
                        className="text-faint transition-colors hover:text-fg"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="py-3 text-muted">
                    {c.type === "percent" ? `${c.value}% off` : `${ngn(c.value)} off`}
                  </td>
                  <td className="py-3 text-muted">
                    {c.uses} <span className="text-faint">/ {c.limit}</span>
                  </td>
                  <td className="py-3">
                    <StatusPill status={c.active ? "active" : "draft"} />
                  </td>
                  <td className="py-3 text-right">
                    <Button variant="secondary" size="sm" onClick={() => toggle(c.id)}>
                      {c.active ? "Disable" : "Enable"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New discount"
        description="Give customers a reason to check out."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={create} disabled={saving}>
              {saving ? "Creating…" : "Create discount"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Code</label>
            <input
              className={cn(input, "font-mono uppercase")}
              placeholder="WELCOME10"
              value={draft.code}
              onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Type</label>
              <select
                className={input}
                value={draft.type}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as Coupon["type"] })}
              >
                <option value="percent">Percentage</option>
                <option value="fixed">Fixed amount</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">
                Value {draft.type === "percent" ? "(%)" : "(₦)"}
              </label>
              <input
                className={input}
                type="number"
                min="0"
                placeholder={draft.type === "percent" ? "10" : "2500"}
                value={draft.value}
                onChange={(e) => setDraft({ ...draft, value: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Usage limit</label>
            <input
              className={input}
              type="number"
              min="1"
              placeholder="100"
              value={draft.limit}
              onChange={(e) => setDraft({ ...draft, limit: e.target.value })}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
