"use client";

import { useState } from "react";
import { Copy, ExternalLink, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

type Card = {
  id: string;
  name: string;
  role: string;
  slug: string;
  views: number;
  color: string;
};

const seed: Card[] = [
  { id: "cd1", name: "Ada Obi", role: "Founder, Ada's Bakery", slug: "ada-obi", views: 1284, color: "linear-gradient(135deg,#d95a30,#e9993f)" },
  { id: "cd2", name: "Tunde Bello", role: "Head Baker", slug: "tunde-bello", views: 612, color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export default function CardsPage() {
  const [list, setList] = useState<Card[]>(seed);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", role: "" });

  const views = list.reduce((s, c) => s + c.views, 0);

  function copy(slug: string) {
    navigator.clipboard?.writeText(`https://brandloomia.com/c/${slug}`).catch(() => {});
    toast("Card link copied", "success");
  }

  function create() {
    if (!draft.name.trim()) {
      toast("Enter a name", "error");
      return;
    }
    const slug = draft.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    setList((prev) => [
      {
        id: `cd${Date.now()}`,
        name: draft.name.trim(),
        role: draft.role.trim() || "Team member",
        slug,
        views: 0,
        color: "linear-gradient(135deg,#e9b45a,#b45309)",
      },
      ...prev,
    ]);
    setDraft({ name: "", role: "" });
    setOpen(false);
    toast("Digital card created", "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Digital cards" description="A shareable card for your link in bio.">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New card
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Cards" value={String(list.length)} />
        <StatCard label="Total views" value={views.toLocaleString()} delta="+11.8%" up />
        <StatCard label="Link taps" value="842" delta="+6.2%" up />
        <StatCard label="Saved contacts" value="117" hint="Added to phones" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((c) => (
          <div
            key={c.id}
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60"
          >
            <div className="relative h-24" style={{ background: c.color }}>
              <span className="absolute right-3 top-3">
                <StatusPill status="live" />
              </span>
            </div>
            <div className="p-4">
              <div className="-mt-9 mb-3 grid h-12 w-12 place-items-center rounded-full border-4 border-surface bg-white/10 text-sm font-semibold text-white backdrop-blur">
                {c.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
              </div>
              <h3 className="text-sm font-semibold text-fg">{c.name}</h3>
              <p className="text-xs text-faint">{c.role}</p>
              <p className="mt-2 flex items-center gap-1 text-[11px] text-muted">
                <ExternalLink className="h-3 w-3" />
                brandloomia.com/c/{c.slug}
              </p>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-faint">{c.views.toLocaleString()} views</span>
              </div>
              <div className="mt-3 flex gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => copy(c.slug)}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy link
                </Button>
                <Button size="sm" className="flex-1" href={`/c/${c.slug}`}>
                  View
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New digital card"
        description="Share your details with one tap."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={create}>
              Create card
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Name</label>
            <input
              className={input}
              placeholder="Ada Obi"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Role / title</label>
            <input
              className={cn(input)}
              placeholder="Founder, Ada's Bakery"
              value={draft.role}
              onChange={(e) => setDraft({ ...draft, role: e.target.value })}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
