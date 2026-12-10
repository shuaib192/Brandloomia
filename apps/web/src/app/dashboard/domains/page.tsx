"use client";

import { useState } from "react";
import { Copy, Globe, Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, Panel, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";

type Domain = { id: string; domain: string; status: "connected" | "pending"; primary: boolean };

const seed: Domain[] = [
  { id: "d1", domain: "ada-bakery.brandloomia.com", status: "connected", primary: true },
  { id: "d2", domain: "adabakery.com", status: "connected", primary: false },
  { id: "d3", domain: "shop.adabakery.com", status: "pending", primary: false },
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

const records = [
  { type: "A", name: "@", value: "76.76.21.21" },
  { type: "CNAME", name: "www", value: "cname.brandloomia.com" },
];

export default function DomainsPage() {
  const [list, setList] = useState<Domain[]>(seed);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");

  function add() {
    const domain = value.trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
      toast("Enter a valid domain like shop.com", "error");
      return;
    }
    if (list.some((d) => d.domain === domain)) {
      toast("That domain is already added", "error");
      return;
    }
    setList((prev) => [...prev, { id: `d${Date.now()}`, domain, status: "pending", primary: false }]);
    setValue("");
    setOpen(false);
    toast("Domain added — point your DNS to verify", "success");
  }

  function verify(id: string) {
    setList((prev) => prev.map((d) => (d.id === id ? { ...d, status: "connected" } : d)));
    toast("Domain verified", "success");
  }

  function makePrimary(id: string) {
    setList((prev) => prev.map((d) => ({ ...d, primary: d.id === id })));
    toast("Primary domain updated", "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Domains" description="Point your own address at your Brandloomia site.">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Connect domain
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Domains" value={String(list.length)} />
        <StatCard label="Connected" value={String(list.filter((d) => d.status === "connected").length)} />
        <StatCard label="SSL" value="Active" hint="Auto-renewing" />
        <StatCard label="Primary" value={list.find((d) => d.primary)?.domain.split(".")[0] ?? "—"} />
      </div>

      <Panel title="Your domains" description="Connect and verify custom domains.">
        <div className="space-y-2">
          {list.map((d) => (
            <div
              key={d.id}
              className="flex flex-col gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/5">
                  <Globe className="h-4 w-4 text-muted" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">
                    {d.domain}
                    {d.primary ? (
                      <span className="ml-2 rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-medium text-brand">
                        Primary
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-faint">
                    {d.status === "connected" ? "DNS verified" : "Waiting for DNS records"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill status={d.status === "connected" ? "active" : "pending"} />
                {d.status === "pending" ? (
                  <Button variant="secondary" size="sm" onClick={() => verify(d.id)}>
                    Verify
                  </Button>
                ) : null}
                {!d.primary && d.status === "connected" ? (
                  <Button variant="ghost" size="sm" onClick={() => makePrimary(d.id)}>
                    Make primary
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="DNS records" description="Add these at your domain registrar.">
          <div className="space-y-2">
            {records.map((r) => (
              <div
                key={r.type}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"
              >
                <div className="flex items-center gap-3">
                  <span className="rounded-md bg-white/5 px-2 py-1 font-mono text-[11px] text-brand-2">
                    {r.type}
                  </span>
                  <div>
                    <p className="font-mono text-xs text-fg">{r.name}</p>
                    <p className="font-mono text-[11px] text-faint">{r.value}</p>
                  </div>
                </div>
                <button
                  aria-label="Copy record"
                  onClick={() => {
                    navigator.clipboard?.writeText(r.value).catch(() => {});
                    toast("Record copied", "info");
                  }}
                  className="text-faint transition-colors hover:text-fg"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="SSL & security" description="Every domain is secured automatically.">
          <div className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
            <ShieldCheck className="h-5 w-5 text-lime" />
            <div>
              <p className="text-sm font-medium text-fg">Certificates active</p>
              <p className="text-xs text-faint">Issued and renewed by Brandloomia — no action needed.</p>
            </div>
          </div>
        </Panel>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Connect a domain"
        description="Use a domain you already own."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={add}>
              Add domain
            </Button>
          </>
        }
      >
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-fg/90">Domain</label>
          <input
            className={input}
            placeholder="shop.yourdomain.com"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <p className="text-xs text-faint">
            You’ll add two DNS records after this — we show you exactly which.
          </p>
        </div>
      </Modal>
    </div>
  );
}
