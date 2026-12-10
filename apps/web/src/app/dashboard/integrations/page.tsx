"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

type Integration = {
  id: string;
  name: string;
  description: string;
  category: "Payments" | "Marketing" | "Analytics" | "Shipping" | "Communication";
  connected: boolean;
  color: string;
};

const seed: Integration[] = [
  { id: "i1", name: "Paystack", description: "Accept cards, transfers and USSD.", category: "Payments", connected: true, color: "#0ba4db" },
  { id: "i2", name: "Flutterwave", description: "Cards and mobile money across Africa.", category: "Payments", connected: false, color: "#f5a623" },
  { id: "i3", name: "Stripe", description: "International card payments.", category: "Payments", connected: false, color: "#635bff" },
  { id: "i4", name: "Mailchimp", description: "Sync customers to email lists.", category: "Marketing", connected: false, color: "#ffe01b" },
  { id: "i5", name: "Google Analytics", description: "Track traffic and conversions.", category: "Analytics", connected: true, color: "#f9ab00" },
  { id: "i6", name: "Meta Pixel", description: "Retarget visitors on Instagram and Facebook.", category: "Marketing", connected: false, color: "#0866ff" },
  { id: "i7", name: "GIG Logistics", description: "Local delivery and tracking.", category: "Shipping", connected: false, color: "#e4002b" },
  { id: "i8", name: "WhatsApp", description: "Order updates and support chat.", category: "Communication", connected: true, color: "#25d366" },
];

const categories = ["All", "Payments", "Marketing", "Analytics", "Shipping", "Communication"] as const;

export default function IntegrationsPage() {
  const [list, setList] = useState<Integration[]>(seed);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof categories)[number]>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter(
      (i) =>
        (category === "All" || i.category === category) &&
        (!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q)),
    );
  }, [list, query, category]);

  function toggle(id: string) {
    const app = list.find((i) => i.id === id);
    if (!app) return;
    setList((prev) => prev.map((i) => (i.id === id ? { ...i, connected: !i.connected } : i)));
    toast(app.connected ? `${app.name} disconnected` : `${app.name} connected`, "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Integrations" description="Connect the tools you already use." />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search integrations…"
            className="h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <Button
              key={c}
              variant={category === c ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setCategory(c)}
            >
              {c}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((i) => (
          <div
            key={i.id}
            className="flex flex-col rounded-2xl border border-white/[0.08] bg-surface/60 p-4 transition-colors hover:border-white/15"
          >
            <div className="flex items-start justify-between">
              <span
                className="grid h-10 w-10 place-items-center rounded-xl text-sm font-bold text-white"
                style={{ background: i.color }}
              >
                {i.name[0]}
              </span>
              <StatusPill status={i.connected ? "active" : "draft"} />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-fg">{i.name}</h3>
            <p className="mt-1 flex-1 text-xs leading-relaxed text-muted">{i.description}</p>
            <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-3">
              <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-faint">
                {i.category}
              </span>
              <Button
                variant={i.connected ? "ghost" : "secondary"}
                size="sm"
                className={cn(i.connected && "text-muted")}
                onClick={() => toggle(i.id)}
              >
                {i.connected ? "Disconnect" : "Connect"}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
