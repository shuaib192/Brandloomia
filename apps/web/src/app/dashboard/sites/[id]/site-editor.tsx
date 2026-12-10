"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Plus,
  Rocket,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, Panel, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import type { Site } from "@/lib/mock";
import { cn } from "@/lib/utils";
import {
  ACCENTS,
  SECTION_LABELS,
  THEMES,
  defaultSettings,
  fontFamily,
  loadSettings,
  palette,
  radiusPx,
  saveSettings,
  slugOf,
  type BackgroundKey,
  type FontKey,
  type HeroKey,
  type RadiusKey,
  type SectionKey,
  type SiteSettings,
} from "@/lib/site-settings";

const tabs = ["Design", "Header", "Footer", "Pages", "Settings", "Assistant"] as const;
type Tab = (typeof tabs)[number];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium text-fg/90">{label}</label>
      {children}
      {hint ? <p className="text-[11px] text-faint">{hint}</p> : null}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border border-white/[0.08] bg-white/[0.02] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[12px] font-medium transition-colors",
            value === o.value ? "bg-white/[0.08] text-fg" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ToggleRow({
  title,
  checked,
  onChange,
}: {
  title: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-left"
    >
      <span className="text-sm text-fg">{title}</span>
      <span
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors",
          checked ? "bg-brand" : "bg-white/10",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

function afterTo(text: string) {
  const m = text.match(/\b(?:to|as|say|says|:)\s+(.+)$/i);
  return m ? m[1].trim().replace(/^["'“]|["'”]$/g, "") : null;
}

function interpret(
  text: string,
  s: SiteSettings,
  site: Site,
): { patch: Partial<SiteSettings>; reply: string } {
  const t = text.toLowerCase();
  const patch: Partial<SiteSettings> = {};
  const notes: string[] = [];

  if (/\b(reset|start over|defaults?|undo everything)\b/.test(t)) {
    return { patch: defaultSettings(site), reply: "Reset everything to the original look." };
  }

  const theme = THEMES.find((th) => t.includes(th.name.toLowerCase()));
  if (theme) {
    Object.assign(patch, theme.patch);
    notes.push(`${theme.name} theme`);
  }

  const hex = text.match(/#[0-9a-fA-F]{6}/);
  if (hex) {
    patch.accent = hex[0];
    notes.push(`accent ${hex[0]}`);
  } else {
    const colors: Record<string, string> = {
      green: "#8faa68",
      sage: "#8faa68",
      orange: "#d95a30",
      terracotta: "#d95a30",
      honey: "#e9993f",
      gold: "#e9b45a",
      amber: "#e9b45a",
      lime: "#a9c07a",
      cocoa: "#8a5a3c",
      brown: "#8a5a3c",
      rose: "#e07a8a",
      pink: "#e07a8a",
      red: "#d9534f",
    };
    for (const [k, v] of Object.entries(colors)) {
      if (t.includes(k)) {
        patch.accent = v;
        notes.push(`${k} accent`);
        break;
      }
    }
  }

  if (/\b(dark|midnight|black)\b/.test(t)) {
    patch.background = "midnight";
    notes.push("dark theme");
  } else if (/\b(cream|light|white)\b/.test(t)) {
    patch.background = "cream";
    notes.push("light theme");
  } else if (/\b(forest|greenery)\b/.test(t)) {
    patch.background = "forest";
    notes.push("forest theme");
  } else if (/\bwarm\b/.test(t)) {
    patch.background = "warm";
    notes.push("warm theme");
  }

  if (/\b(serif|elegant|classic)\b/.test(t)) {
    patch.font = "serif";
    notes.push("serif font");
  } else if (/\b(rounded|friendly|playful)\b/.test(t)) {
    patch.font = "rounded";
    notes.push("rounded font");
  } else if (/\b(sans|modern|clean)\b/.test(t)) {
    patch.font = "sans";
    notes.push("sans-serif font");
  }

  if (/\b(sharp|square|straight)\b/.test(t)) {
    patch.radius = "sharp";
    notes.push("sharp corners");
  } else if (/\bpill\b/.test(t)) {
    patch.radius = "pill";
    notes.push("pill corners");
  } else if (/\b(soft|rounded corners)\b/.test(t)) {
    patch.radius = "soft";
    notes.push("soft corners");
  }

  if (/\b(split hero|split layout|two column hero)\b/.test(t)) {
    patch.heroStyle = "split";
    notes.push("split hero");
  } else if (/\b(solid hero|flat hero)\b/.test(t)) {
    patch.heroStyle = "solid";
    notes.push("solid hero");
  } else if (/\bgradient\b/.test(t)) {
    patch.heroStyle = "gradient";
    notes.push("gradient hero");
  }

  const wantsHide = /\b(hide|remove|turn off|disable|without|drop)\b/.test(t);
  const wantsShow = /\b(show|add|enable|turn on|include|bring back|put)\b/.test(t);
  if (wantsHide !== wantsShow) {
    const words: [RegExp, SectionKey][] = [
      [/product/, "products"],
      [/about|story/, "about"],
      [/testimonial|review/, "testimonials"],
      [/faq|question/, "faq"],
      [/newsletter|subscribe/, "newsletter"],
      [/contact/, "contact"],
      [/hero|banner/, "hero"],
    ];
    const sections = { ...s.sections };
    let touched = false;
    for (const [re, key] of words) {
      if (re.test(t)) {
        sections[key] = wantsShow;
        notes.push(`${wantsShow ? "added" : "hid"} ${SECTION_LABELS[key].toLowerCase()}`);
        touched = true;
      }
    }
    if (touched) patch.sections = sections;
  }

  const value = afterTo(text);

  if (/\b(announcement|banner message|top bar)\b/.test(t) && value) {
    patch.announcement = value;
    notes.push("announcement bar");
  } else if (/\b(tagline|hero text|headline|hero headline)\b/.test(t) && value) {
    patch.tagline = value;
    notes.push("tagline");
  } else if (/\b(footer copyright|copyright)\b/.test(t) && value) {
    patch.footerCopyright = value;
    notes.push("footer copyright");
  } else if (/\bfooter\b/.test(t) && value) {
    patch.footerTagline = value;
    notes.push("footer text");
  } else if (/\b(cta|button)\b/.test(t) && value) {
    patch.ctaLabel = value;
    notes.push("button label");
  }

  let headerHandled = false;
  if (/\b(rename|call it|call the site|brand name)\b/.test(t) || (/\b(header|brand|store name|site name)\b/.test(t) && value)) {
    const name =
      text.match(/\bcall it\s+(.+)$/i)?.[1]?.trim() ??
      (/\b(header|brand|store name|site name|rename)\b/.test(t) ? value : null);
    if (name && name.length <= 40 && !/\b(section|product|footer|button|colour|color|font)\b/.test(name.toLowerCase())) {
      patch.brandName = name.replace(/^["'“]|["'”]$/g, "");
      notes.push(`header “${patch.brandName}”`);
      headerHandled = true;
    }
  }
  if (!headerHandled && /\bheader\b/.test(t) && !notes.some((n) => n.startsWith("header"))) {
    notes.push("I can rename the header — say “change header to …”");
  }

  const navAdd = text.match(/\badd\s+(?:a\s+)?(?:nav|menu|link)\s+(?:called|named|for)?\s*["'“]?(.+?)["'”]?$/i);
  if (navAdd) {
    const label = navAdd[1].trim();
    patch.nav = [...s.nav, { label, href: `#${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` }];
    notes.push(`nav link “${label}”`);
  }
  const navRemove = text.match(/\b(?:remove|delete)\s+(?:the\s+)?(?:nav|menu|link)\s+["'“]?(.+?)["'”]?$/i);
  if (navRemove) {
    const label = navRemove[1].trim().toLowerCase();
    patch.nav = s.nav.filter((n) => !n.label.toLowerCase().includes(label));
    notes.push(`removed nav “${navRemove[1].trim()}”`);
  }

  if (notes.length === 0) {
    return {
      patch: {},
      reply:
        "I can edit the header, footer, colours, fonts, corners, background and sections. Try: “make the accent green”, “change header to Ada’s Kitchen”, “hide products”, “add an FAQ section”, “serif font”, or “footer: baked with love in Lagos”.",
    };
  }

  return { patch, reply: `Done — ${notes.join(", ")}. Open Preview to see it live.` };
}

function SitePreview({ s, productNames }: { s: SiteSettings; productNames: string[] }) {
  const p = palette[s.background];
  const r = radiusPx[s.radius];
  return (
    <div
      className="overflow-hidden rounded-xl border border-black/10"
      style={{ background: p.bg, color: p.text, fontFamily: fontFamily[s.font] }}
    >
      {s.announcement ? (
        <div className="px-3 py-1.5 text-center text-[10px] font-medium" style={{ background: s.accent, color: "#fff" }}>
          {s.announcement}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${p.border}` }}>
        <span className="text-[13px] font-semibold">{s.brandName || "Your store"}</span>
        <div className="hidden items-center gap-3 text-[10px] sm:flex" style={{ color: p.muted }}>
          {s.nav.slice(0, 4).map((n, i) => (
            <span key={i}>{n.label}</span>
          ))}
        </div>
        <span className="px-3 py-1.5 text-[10px] font-medium" style={{ background: s.accent, color: "#fff", borderRadius: r }}>
          {s.ctaLabel || "Order"}
        </span>
      </div>

      {s.sections.hero ? (
        <div className={cn(s.heroStyle === "split" && "grid grid-cols-2")}>
          <div
            className="px-4 py-8"
            style={
              s.heroStyle === "gradient"
                ? { background: `linear-gradient(135deg, ${s.accent}, ${p.bg})` }
                : s.heroStyle === "solid"
                  ? { background: s.accent, color: "#fff" }
                  : {}
            }
          >
            <h1 className="text-xl font-semibold leading-tight">{s.tagline}</h1>
            <p className="mt-1 text-[10px]" style={{ color: s.heroStyle === "solid" ? "rgba(255,255,255,0.85)" : p.muted }}>
              Handmade sourdough, pastries and cakes — delivered across Lagos.
            </p>
            <span
              className="mt-3 inline-block px-3 py-1 text-[10px] font-medium"
              style={{
                background: s.heroStyle === "solid" ? "#fff" : s.accent,
                color: s.heroStyle === "solid" ? "#000" : "#fff",
                borderRadius: r,
              }}
            >
              {s.ctaLabel || "Order now"}
            </span>
          </div>
          {s.heroStyle === "split" ? (
            <div style={{ background: `linear-gradient(135deg, ${s.accent}, ${p.bg})` }} />
          ) : null}
        </div>
      ) : null}

      {s.sections.products ? (
        <div className="grid grid-cols-3 gap-2 px-4 py-4">
          {productNames.slice(0, 3).map((name, i) => (
            <div key={name} className="overflow-hidden" style={{ border: `1px solid ${p.border}`, borderRadius: r }}>
              <div
                className="h-10"
                style={{ background: `linear-gradient(135deg, ${s.accent}, ${p.bg})`, opacity: 0.9 - i * 0.12 }}
              />
              <div className="p-1.5">
                <p className="text-[9px] font-medium">{name}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {s.sections.about ? (
        <div className="px-4 py-4" style={{ borderTop: `1px solid ${p.border}` }}>
          <p className="text-[9px] uppercase tracking-widest" style={{ color: s.accent === p.bg ? p.text : s.accent }}>
            Our story
          </p>
          <p className="mt-1 text-[11px]" style={{ color: p.muted }}>
            Small batches, real ingredients, baked by hand every morning in Lagos.
          </p>
        </div>
      ) : null}

      {s.sections.testimonials ? (
        <div className="grid grid-cols-2 gap-2 px-4 pb-4">
          {["Ayo T.", "Ngozi K."].map((who) => (
            <div key={who} className="p-2.5" style={{ background: p.card, border: `1px solid ${p.border}`, borderRadius: r }}>
              <p className="text-[9px]" style={{ color: p.muted }}>“Best bread in Lagos.”</p>
              <p className="mt-1 text-[8px]" style={{ color: p.muted }}>— {who}</p>
            </div>
          ))}
        </div>
      ) : null}

      {s.sections.faq ? (
        <div className="space-y-1.5 px-4 pb-4">
          {["Do you deliver?", "How fresh is it?"].map((q) => (
            <div key={q} className="flex items-center justify-between px-2.5 py-2 text-[9px]" style={{ background: p.card, borderRadius: r }}>
              <span>{q}</span>
              <span style={{ color: p.muted }}>+</span>
            </div>
          ))}
        </div>
      ) : null}

      {s.sections.newsletter ? (
        <div className="flex items-center gap-2 px-4 pb-4">
          <span className="flex-1 rounded-md px-2 py-1.5 text-[9px]" style={{ background: p.card, color: p.muted, borderRadius: r }}>
            Your email
          </span>
          <span className="px-3 py-1.5 text-[9px] font-medium" style={{ background: s.accent, color: "#fff", borderRadius: r }}>
            Subscribe
          </span>
        </div>
      ) : null}

      <div className="px-4 py-3" style={{ borderTop: `1px solid ${p.border}` }}>
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold">{s.brandName || "Your store"}</span>
          <span className="text-[8px]" style={{ color: p.muted }}>
            Made with Brandloomia
          </span>
        </div>
        {s.sections.contact ? (
          <p className="mt-1 text-[9px]" style={{ color: p.muted }}>
            {s.contactEmail} · {s.contactPhone}
          </p>
        ) : null}
        <p className="mt-1 text-[9px]" style={{ color: p.muted }}>{s.footerTagline}</p>
        <div className="mt-2 flex items-center justify-between">
          <p className="text-[8px]" style={{ color: p.muted }}>{s.footerCopyright}</p>
          <div className="flex gap-1.5 text-[8px]" style={{ color: p.muted }}>
            {s.socials.instagram ? <span>IG</span> : null}
            {s.socials.twitter ? <span>X</span> : null}
            {s.socials.whatsapp ? <span>WA</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

type Msg = { role: "user" | "assistant"; text: string };

const SUGGESTIONS = [
  "Make the accent green",
  "Change header to Ada's Kitchen",
  "Hide products",
  "Add an FAQ section",
  "Use a serif font",
  "Use the Organic theme",
  "Footer: baked with love in Lagos",
];

export function SiteEditor({ site }: { site: Site }) {
  const slug = slugOf(site.domain);
  const [tab, setTab] = useState<Tab>("Design");
  const [settings, setSettings] = useState<SiteSettings>(() => defaultSettings(site));
  const [loaded, setLoaded] = useState(false);
  const [published, setPublished] = useState(site.status === "live");
  const [pages, setPages] = useState([
    { id: "pg1", name: "Home", live: true },
    { id: "pg2", name: "Shop", live: true },
    { id: "pg3", name: "About", live: false },
  ]);
  const [newPage, setNewPage] = useState("");
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      text: "Hi! I'm your site assistant. Tell me what to change — header, footer, colours, fonts, sections — and I'll do it.",
    },
  ]);
  const [prompt, setPrompt] = useState("");
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(loadSettings(slug, defaultSettings(site)));
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    if (loaded) saveSettings(slug, settings);
  }, [loaded, slug, settings]);

  function update(patch: Partial<SiteSettings>) {
    setSettings((prev) => ({ ...prev, ...patch }));
  }

  function addPage() {
    if (!newPage.trim()) return;
    setPages((prev) => [...prev, { id: `pg${Date.now()}`, name: newPage.trim(), live: false }]);
    setNewPage("");
    toast("Page added", "success");
  }

  function sendPrompt(raw?: string) {
    const text = (raw ?? prompt).trim();
    if (!text || thinking) return;
    setMessages((m) => [...m, { role: "user", text }]);
    setPrompt("");
    setThinking(true);
    window.setTimeout(() => {
      const { patch, reply } = interpret(text, settings, site);
      setSettings((prev) => ({ ...prev, ...patch }));
      setMessages((m) => [...m, { role: "assistant", text: reply }]);
      setThinking(false);
    }, 550);
  }

  const { sections } = settings;

  return (
    <div className="space-y-5">
      <Link
        href="/dashboard/sites"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-fg"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to sites
      </Link>

      <PageHeader title={site.name} description="Customize everything, or just ask the assistant.">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            toast("Opening live preview…", "info");
            window.open(`/s/${slug}`, "_blank", "noopener,noreferrer");
          }}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Preview
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setPublished(true);
            toast("Site published", "success");
          }}
        >
          <Rocket className="h-4 w-4" />
          {published ? "Republish" : "Publish"}
        </Button>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="rounded-2xl border border-white/[0.08] bg-surface/60">
          <div className="flex overflow-x-auto border-b border-white/[0.06] p-2">
            {tabs.map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cn(
                  "flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                  tab === t ? "bg-white/[0.07] text-fg" : "text-muted hover:text-fg",
                )}
              >
                {t === "Assistant" ? <Sparkles className="h-3 w-3 text-brand-2" /> : null}
                {t}
              </button>
            ))}
          </div>

          <div className="space-y-4 p-4">
            {tab === "Design" ? (
              <>
                <div>
                  <p className="mb-2 text-sm font-medium text-fg/90">Theme presets</p>
                  <div className="grid grid-cols-2 gap-2">
                    {THEMES.map((th) => (
                      <button
                        key={th.name}
                        onClick={() => {
                          update(th.patch);
                          toast(`${th.name} theme applied`, "success");
                        }}
                        className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-2 text-left transition-colors hover:border-white/20"
                      >
                        <span className="flex gap-1">
                          {[th.patch.accent, palette[th.patch.background ?? "midnight"].bg].map((c, i) => (
                            <span
                              key={i}
                              className="h-4 w-4 rounded-full ring-1 ring-white/15"
                              style={{ background: c }}
                            />
                          ))}
                        </span>
                        <span className="mt-1.5 block text-[12px] font-medium text-fg">{th.name}</span>
                        <span className="block text-[10px] leading-tight text-faint">{th.description}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <Field label="Brand name">
                  <input className={input} value={settings.brandName} onChange={(e) => update({ brandName: e.target.value })} />
                </Field>
                <Field label="Tagline / headline">
                  <input className={input} value={settings.tagline} onChange={(e) => update({ tagline: e.target.value })} />
                </Field>
                <Field label="Announcement bar" hint="Leave empty to hide it.">
                  <input className={input} value={settings.announcement} onChange={(e) => update({ announcement: e.target.value })} />
                </Field>
                <Field label="Accent colour">
                  <div className="flex flex-wrap gap-2">
                    {ACCENTS.map((c) => (
                      <button
                        key={c.value}
                        onClick={() => update({ accent: c.value })}
                        aria-label={c.name}
                        title={c.name}
                        className={cn(
                          "h-8 w-8 rounded-full ring-offset-2 ring-offset-surface transition-all",
                          settings.accent.toLowerCase() === c.value.toLowerCase()
                            ? "ring-2 ring-white/70"
                            : "ring-1 ring-white/10",
                        )}
                        style={{ background: c.value }}
                      />
                    ))}
                  </div>
                </Field>
                <Field label="Background">
                  <Segmented<BackgroundKey>
                    value={settings.background}
                    onChange={(v) => update({ background: v })}
                    options={[
                      { value: "midnight", label: "Midnight" },
                      { value: "warm", label: "Warm" },
                      { value: "cream", label: "Cream" },
                      { value: "forest", label: "Forest" },
                    ]}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Font">
                    <Segmented<FontKey>
                      value={settings.font}
                      onChange={(v) => update({ font: v })}
                      options={[
                        { value: "sans", label: "Sans" },
                        { value: "serif", label: "Serif" },
                        { value: "rounded", label: "Round" },
                      ]}
                    />
                  </Field>
                  <Field label="Corners">
                    <Segmented<RadiusKey>
                      value={settings.radius}
                      onChange={(v) => update({ radius: v })}
                      options={[
                        { value: "sharp", label: "Sharp" },
                        { value: "soft", label: "Soft" },
                        { value: "pill", label: "Pill" },
                      ]}
                    />
                  </Field>
                </div>
                <Field label="Hero style">
                  <Segmented<HeroKey>
                    value={settings.heroStyle}
                    onChange={(v) => update({ heroStyle: v })}
                    options={[
                      { value: "gradient", label: "Gradient" },
                      { value: "solid", label: "Solid" },
                      { value: "split", label: "Split" },
                    ]}
                  />
                </Field>
                <Field label="Button label">
                  <input className={input} value={settings.ctaLabel} onChange={(e) => update({ ctaLabel: e.target.value })} />
                </Field>
                <div>
                  <p className="mb-2 text-sm font-medium text-fg/90">Sections</p>
                  <div className="space-y-1.5">
                    {(Object.keys(SECTION_LABELS) as SectionKey[]).map((k) => (
                      <ToggleRow
                        key={k}
                        title={SECTION_LABELS[k]}
                        checked={sections[k]}
                        onChange={(v) => update({ sections: { ...sections, [k]: v } })}
                      />
                    ))}
                  </div>
                </div>
              </>
            ) : null}

            {tab === "Header" ? (
              <>
                <Field label="Brand name">
                  <input className={input} value={settings.brandName} onChange={(e) => update({ brandName: e.target.value })} />
                </Field>
                <Field label="Announcement bar">
                  <input className={input} value={settings.announcement} onChange={(e) => update({ announcement: e.target.value })} />
                </Field>
                <Field label="Button label">
                  <input className={input} value={settings.ctaLabel} onChange={(e) => update({ ctaLabel: e.target.value })} />
                </Field>
                <div>
                  <p className="mb-2 text-sm font-medium text-fg/90">Menu links</p>
                  <div className="space-y-2">
                    {settings.nav.map((n, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          className="h-9 w-28 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 text-sm text-fg focus:outline-none"
                          value={n.label}
                          onChange={(e) =>
                            update({ nav: settings.nav.map((x, idx) => (idx === i ? { ...x, label: e.target.value } : x)) })
                          }
                        />
                        <input
                          className="h-9 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 text-sm text-muted focus:outline-none"
                          value={n.href}
                          onChange={(e) =>
                            update({ nav: settings.nav.map((x, idx) => (idx === i ? { ...x, href: e.target.value } : x)) })
                          }
                        />
                        <button
                          onClick={() => update({ nav: settings.nav.filter((_, idx) => idx !== i) })}
                          aria-label={`Remove ${n.label}`}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/[0.08] text-faint hover:text-brand"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-2"
                    onClick={() => update({ nav: [...settings.nav, { label: "New link", href: "#new" }] })}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add link
                  </Button>
                </div>
              </>
            ) : null}

            {tab === "Footer" ? (
              <>
                <Field label="Footer tagline">
                  <textarea
                    className="min-h-[80px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-fg placeholder:text-faint focus:outline-none"
                    value={settings.footerTagline}
                    onChange={(e) => update({ footerTagline: e.target.value })}
                  />
                </Field>
                <Field label="Copyright line">
                  <input className={input} value={settings.footerCopyright} onChange={(e) => update({ footerCopyright: e.target.value })} />
                </Field>
                <Field label="Contact email">
                  <input
                    type="email"
                    className={input}
                    placeholder="hello@yourbusiness.com"
                    value={settings.contactEmail}
                    onChange={(e) => update({ contactEmail: e.target.value })}
                  />
                </Field>
                <Field label="Contact phone">
                  <input
                    type="tel"
                    className={input}
                    placeholder="+234…"
                    value={settings.contactPhone}
                    onChange={(e) => update({ contactPhone: e.target.value })}
                  />
                </Field>
                <div className="grid grid-cols-1 gap-3">
                  <Field label="Instagram">
                    <input
                      className={input}
                      placeholder="@yourhandle"
                      value={settings.socials.instagram}
                      onChange={(e) => update({ socials: { ...settings.socials, instagram: e.target.value } })}
                    />
                  </Field>
                  <Field label="X / Twitter">
                    <input
                      className={input}
                      placeholder="@yourhandle"
                      value={settings.socials.twitter}
                      onChange={(e) => update({ socials: { ...settings.socials, twitter: e.target.value } })}
                    />
                  </Field>
                  <Field label="WhatsApp">
                    <input
                      className={input}
                      placeholder="+234…"
                      value={settings.socials.whatsapp}
                      onChange={(e) => update({ socials: { ...settings.socials, whatsapp: e.target.value } })}
                    />
                  </Field>
                </div>
              </>
            ) : null}

            {tab === "Pages" ? (
              <>
                <div className="space-y-2">
                  {pages.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                    >
                      <span className="text-sm text-fg">{p.name}</span>
                      <div className="flex items-center gap-2">
                        <StatusPill status={p.live ? "live" : "draft"} />
                        <button
                          onClick={() =>
                            setPages((prev) => prev.map((x) => (x.id === p.id ? { ...x, live: !x.live } : x)))
                          }
                          className="text-[11px] text-brand-2 hover:underline"
                        >
                          {p.live ? "Hide" : "Show"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newPage}
                    onChange={(e) => setNewPage(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addPage()}
                    placeholder="New page name"
                    className="h-9 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:outline-none"
                  />
                  <Button size="sm" onClick={addPage}>
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </>
            ) : null}

            {tab === "Settings" ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                  <p className="text-xs text-faint">Site address</p>
                  <p className="mt-0.5 truncate text-sm text-fg">{site.domain}</p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                  <p className="text-xs text-faint">Status</p>
                  <div className="mt-1">
                    <StatusPill status={published ? "live" : "draft"} />
                  </div>
                </div>
                <Link
                  href="/dashboard/domains"
                  className="block rounded-lg border border-white/[0.08] px-3 py-2 text-center text-sm text-muted transition-colors hover:text-fg"
                >
                  Manage domains
                </Link>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setSettings(defaultSettings(site));
                    toast("Design reset to defaults", "info");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset design
                </Button>
              </div>
            ) : null}

            {tab === "Assistant" ? (
              <div className="flex h-[420px] flex-col">
                <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                  {messages.map((m, i) => (
                    <div
                      key={i}
                      className={cn(
                        "max-w-[92%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed",
                        m.role === "assistant"
                          ? "bg-white/[0.05] text-fg"
                          : "ml-auto bg-brand text-white",
                      )}
                    >
                      {m.text}
                    </div>
                  ))}
                  {thinking ? (
                    <div className="w-fit rounded-2xl bg-white/[0.05] px-3 py-2 text-[13px] text-muted">
                      Thinking…
                    </div>
                  ) : null}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => sendPrompt(s)}
                      disabled={thinking}
                      className="rounded-full border border-white/[0.1] px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-white/25 hover:text-fg disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") sendPrompt();
                    }}
                    placeholder="Tell me what to change…"
                    className="h-10 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
                  />
                  <Button size="sm" onClick={() => sendPrompt()} disabled={thinking || !prompt.trim()}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <Panel
          title="Live preview"
          description="Updates as you edit or ask"
          action={<StatusPill status={published ? "live" : "draft"} />}
        >
          <div className="overflow-hidden rounded-xl border border-black/10 bg-white">
            <div className="flex items-center gap-1.5 border-b border-neutral-200 bg-neutral-100 px-3 py-2">
              <span className="h-2 w-2 rounded-full bg-red-400" />
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="h-2 w-2 rounded-full bg-green-400" />
              <span className="ml-2 truncate rounded bg-white px-2 py-0.5 text-[10px] text-neutral-500">
                {site.domain}
              </span>
            </div>
            <div className="max-h-[620px] overflow-y-auto">
              <SitePreview s={settings} productNames={["Sourdough", "Croissant", "Tart"]} />
            </div>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-faint">
            <Check className="h-3 w-3 text-lime" /> Saved in this browser automatically.
          </p>
        </Panel>
      </div>
    </div>
  );
}
