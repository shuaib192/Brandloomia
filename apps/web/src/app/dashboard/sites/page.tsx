"use client";

import { useState } from "react";
import { ExternalLink, Globe, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { sites as seed, type Site } from "@/lib/mock";

const templates = [
  { name: "Maison", color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  { name: "Bazaar", color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  { name: "Studio", color: "linear-gradient(135deg,#2b2b3d,#0a0705)" },
  { name: "Bloom", color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export default function SitesPage() {
  const [list, setList] = useState<Site[]>(seed);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState(0);
  const [saving, setSaving] = useState(false);

  const active = list.filter((s) => s.status === "live").length;
  const drafts = list.length - active;
  const visits = list.reduce((sum, s) => sum + s.visits, 0);

  function createSite() {
    if (!name.trim()) {
      toast("Give your site a name", "error");
      return;
    }
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    if (list.some((s) => s.domain === `${slug}.brandloomia.com`)) {
      toast("You already have a site with that name", "error");
      return;
    }
    setSaving(true);
    window.setTimeout(() => {
      setList((prev) => [
        ...prev,
        {
          id: `s${Date.now()}`,
          name: name.trim(),
          domain: `${slug}.brandloomia.com`,
          status: "draft",
          visits: 0,
          conversion: "—",
          color: templates[template].color,
        },
      ]);
      setSaving(false);
      setOpen(false);
      setName("");
      toast("Site created — start customizing it now", "success");
    }, 450);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Sites" description="Every website you run with Brandloomia.">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New site
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active sites" value={String(active)} hint={`${drafts} draft`} />
        <StatCard label="Total visits" value={visits.toLocaleString()} delta="+14.6%" up />
        <StatCard label="Avg. conversion" value="3.6%" delta="+0.3%" up />
        <StatCard label="Total sites" value={String(list.length)} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((s) => (
          <div
            key={s.id}
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 transition-colors hover:border-white/15"
          >
            <div className="relative h-28" style={{ background: s.color }}>
              <div className="absolute inset-0 bg-black/10" />
              <div className="absolute left-4 top-4 flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-black/30 text-xs font-bold text-white backdrop-blur">
                  {s.name[0]}
                </span>
                <span className="rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                  {s.status === "live" ? "Live" : "Draft"}
                </span>
              </div>
            </div>
            <div className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-fg">{s.name}</h3>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-faint">
                    <Globe className="h-3 w-3 shrink-0" />
                    {s.domain}
                  </p>
                </div>
                <StatusPill status={s.status} />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                  <p className="text-[10px] text-faint">Visits</p>
                  <p className="mt-0.5 text-sm font-semibold text-fg">
                    {s.visits.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                  <p className="text-[10px] text-faint">Conversion</p>
                  <p className="mt-0.5 text-sm font-semibold text-fg">{s.conversion}</p>
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    if (s.status === "draft") {
                      toast("Publish this site to view it live", "info");
                      return;
                    }
                    toast(`Opening ${s.domain}…`, "info");
                    window.open(`/s/${s.domain.split(".")[0]}`, "_blank", "noopener,noreferrer");
                  }}
                >
                  View <ExternalLink className="h-3 w-3" />
                </Button>
                <Button size="sm" className="flex-1" href={`/dashboard/sites/${s.id}`}>
                  Customize
                </Button>
              </div>
            </div>
          </div>
        ))}

        <button
          onClick={() => setOpen(true)}
          className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 text-muted transition-colors hover:border-white/30 hover:text-fg"
        >
          <span className="grid h-10 w-10 place-items-center rounded-full border border-white/15">
            <Plus className="h-5 w-5" />
          </span>
          <span className="text-sm font-medium">Create a new site</span>
          <span className="text-xs text-faint">Takes about 4 minutes</span>
        </button>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create a new site"
        description="Pick a name and a starting template. You can change everything later."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={createSite} disabled={saving}>
              {saving ? "Creating…" : "Create site"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Site name</label>
            <input
              className={input}
              placeholder="Ada's Bakery"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && createSite()}
            />
            <p className="text-xs text-faint">
              {name.trim()
                ? `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}.brandloomia.com`
                : "your-site.brandloomia.com"}
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Template</label>
            <div className="grid grid-cols-2 gap-2">
              {templates.map((t, i) => (
                <button
                  key={t.name}
                  onClick={() => setTemplate(i)}
                  aria-pressed={template === i}
                  className={
                    template === i
                      ? "overflow-hidden rounded-lg border-2 border-brand text-left"
                      : "overflow-hidden rounded-lg border border-white/10 text-left transition-colors hover:border-white/20"
                  }
                >
                  <span className="block h-12" style={{ background: t.color }} />
                  <span className="block px-2 py-1.5 text-xs font-medium text-fg">{t.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
