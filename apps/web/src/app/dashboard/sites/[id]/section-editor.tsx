"use client";

import { useState, type ReactNode } from "react";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import type { Link, RichText } from "@brandloomia/shared";
import { Button } from "@/components/ui";
import type { EditorSection } from "./types";

const inputClass =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";
const areaClass =
  "min-h-[80px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-fg/90">{label}</span>
      {children}
      {hint ? <span className="block text-[11px] text-faint">{hint}</span> : null}
    </label>
  );
}

function SaveRow({ saving, onSave }: { saving: boolean; onSave: () => void }) {
  return (
    <div className="flex justify-end pt-1">
      <Button type="button" size="sm" onClick={onSave} disabled={saving}>
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
        Save section
      </Button>
    </div>
  );
}

function richTextToText(doc: RichText): string {
  function walk(node: unknown): string {
    if (typeof node !== "object" || node === null) return "";
    const { type, text, content } = node as { type?: string; text?: string; content?: unknown[] };
    if (type === "text") return text ?? "";
    if (type === "hardBreak") return "\n";
    const inner = (content ?? []).map(walk).join("");
    return ["paragraph", "heading", "listItem"].includes(type ?? "") ? `${inner}\n` : inner;
  }
  return walk(doc).trim();
}

const richText = (...paragraphs: string[]): RichText => ({
  type: "doc",
  content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

type HeroSection = Extract<EditorSection, { type: "hero" }>;

function HeroForm({ section, saving, onSave }: { section: HeroSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const [variant, setVariant] = useState(section.data.variant);
  const [slides, setSlides] = useState(section.data.slides);

  function patchSlide(index: number, patch: Partial<HeroSection["data"]["slides"][number]>) {
    setSlides((prev) => prev.map((slide, i) => (i === index ? { ...slide, ...patch } : slide)));
  }

  return (
    <div className="space-y-3">
      <Field label="Hero style">
        <select className={inputClass} value={variant} onChange={(e) => setVariant(e.target.value as "static" | "slider")}>
          <option value="static">Static</option>
          <option value="slider">Slider</option>
        </select>
      </Field>
      {slides.map((slide, index) => (
        <div key={index} className="space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted">Slide {index + 1}</p>
            {slides.length > 1 ? (
              <button
                type="button"
                aria-label={`Remove slide ${index + 1}`}
                onClick={() => setSlides((prev) => prev.filter((_, i) => i !== index))}
                className="text-faint hover:text-brand"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <Field label="Heading">
            <input
              className={inputClass}
              value={slide.heading}
              onChange={(e) => patchSlide(index, { heading: e.target.value })}
              maxLength={120}
            />
          </Field>
          <Field label="Subheading">
            <textarea
              className={areaClass}
              value={slide.subheading ?? ""}
              onChange={(e) => patchSlide(index, { subheading: e.target.value || undefined })}
              maxLength={280}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Button label">
              <input
                className={inputClass}
                value={slide.cta?.label ?? ""}
                maxLength={40}
                onChange={(e) =>
                  patchSlide(index, {
                    cta: e.target.value.trim()
                      ? { label: e.target.value, href: slide.cta?.href ?? { kind: "url", url: "https://example.com", newTab: false } }
                      : undefined,
                  })
                }
              />
            </Field>
            <Field label="Button URL">
              <input
                className={inputClass}
                value={slide.cta?.href.kind === "url" ? slide.cta.href.url : ""}
                placeholder="https://…"
                disabled={!slide.cta}
                onChange={(e) =>
                  patchSlide(index, {
                    cta: slide.cta
                      ? { ...slide.cta, href: { kind: "url", url: e.target.value, newTab: false } }
                      : undefined,
                  })
                }
              />
            </Field>
          </div>
          {slide.cta && slide.cta.href.kind !== "url" ? (
            <p className="text-[11px] text-amber">Saving this slide will replace its internal button link with a URL.</p>
          ) : null}
        </div>
      ))}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={slides.length >= 5}
        onClick={() => setSlides((prev) => [...prev, { heading: "New slide" }])}
      >
        <Plus className="h-3.5 w-3.5" /> Add slide
      </Button>
      <SaveRow
        saving={saving}
        onSave={() => void onSave({ variant, slides })}
      />
    </div>
  );
}

type AboutSection = Extract<EditorSection, { type: "about" }>;

function AboutForm({ section, saving, onSave }: { section: AboutSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const originalText = richTextToText(section.data.body);
  const [heading, setHeading] = useState(section.data.heading ?? "");
  const [body, setBody] = useState(originalText);
  const [imagePosition, setImagePosition] = useState(section.data.imagePosition);
  const [ctaLabel, setCtaLabel] = useState(section.data.cta?.label ?? "");
  const [ctaUrl, setCtaUrl] = useState(section.data.cta?.href.kind === "url" ? section.data.cta.href.url : "");

  function save() {
    const transformed = body.trim() !== originalText;
    const next: AboutSection["data"] = {
      ...section.data,
      heading,
      body: transformed ? richText(...body.split("\n").filter((line) => line.trim())) : section.data.body,
      imagePosition,
      ...(ctaLabel.trim()
        ? { cta: { label: ctaLabel, href: { kind: "url" as const, url: ctaUrl, newTab: false } } }
        : { cta: undefined }),
    };
    void onSave(next);
  }

  return (
    <div className="space-y-3">
      <Field label="Heading">
        <input className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} />
      </Field>
      <Field label="Body" hint="Formatting is simplified to paragraphs when edited.">
        <textarea className={areaClass} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <Field label="Image position">
        <select className={inputClass} value={imagePosition} onChange={(e) => setImagePosition(e.target.value as "left" | "right")}>
          <option value="right">Right</option>
          <option value="left">Left</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Button label">
          <input className={inputClass} value={ctaLabel} maxLength={40} onChange={(e) => setCtaLabel(e.target.value)} />
        </Field>
        <Field label="Button URL">
          <input className={inputClass} placeholder="https://…" value={ctaUrl} disabled={!ctaLabel.trim()} onChange={(e) => setCtaUrl(e.target.value)} />
        </Field>
      </div>
      <SaveRow saving={saving} onSave={save} />
    </div>
  );
}

type ServicesSection = Extract<EditorSection, { type: "services" }>;
function ServicesForm({ section, saving, onSave }: { section: ServicesSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const [heading, setHeading] = useState(section.data.heading ?? "");
  const [intro, setIntro] = useState(section.data.intro ?? "");
  const [source, setSource] = useState(section.data.source);
  const [items, setItems] = useState(section.data.items);

  return (
    <div className="space-y-3">
      <Field label="Heading">
        <input className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} />
      </Field>
      <Field label="Intro">
        <textarea className={areaClass} value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={500} />
      </Field>
      <Field label="Source">
        <select className={inputClass} value={source} onChange={(e) => setSource(e.target.value as "records" | "inline")}>
          <option value="records">From service records</option>
          <option value="inline">Write services here</option>
        </select>
      </Field>
      {source === "inline" ? (
        <div className="space-y-2">
          {items.map((item, index) => (
            <div key={index} className="space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted">Service {index + 1}</span>
                <button type="button" aria-label="Remove service" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))} className="text-faint hover:text-brand">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <input className={inputClass} placeholder="Title" value={item.title} onChange={(e) => setItems((prev) => prev.map((x, i) => (i === index ? { ...x, title: e.target.value } : x)))} />
              <textarea className={areaClass} placeholder="Description" value={item.description ?? ""} onChange={(e) => setItems((prev) => prev.map((x, i) => (i === index ? { ...x, description: e.target.value || undefined } : x)))} />
            </div>
          ))}
          {items.length < 24 ? (
            <Button type="button" variant="secondary" size="sm" onClick={() => setItems((prev) => [...prev, { title: "" }])}>
              <Plus className="h-3.5 w-3.5" /> Add service
            </Button>
          ) : null}
        </div>
      ) : null}
      <SaveRow saving={saving} onSave={() => void onSave({ ...section.data, heading, intro: intro || undefined, source, items })} />
    </div>
  );
}

type RecordsSection = Extract<EditorSection, { type: "portfolio" | "team" | "testimonials" | "faq" }>;
function RecordsForm({ section, saving, onSave }: { section: RecordsSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const [heading, setHeading] = useState(section.data.heading ?? "");
  const [intro, setIntro] = useState("intro" in section.data ? (section.data.intro ?? "") : "");
  const [layout, setLayout] = useState(section.type === "testimonials" ? section.data.layout : "grid");
  const [limit, setLimit] = useState(section.data.limit);
  return (
    <div className="space-y-3">
      <Field label="Heading"><input className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} /></Field>
      {section.type === "testimonials" ? (
        <Field label="Layout">
          <select className={inputClass} value={layout} onChange={(e) => setLayout(e.target.value as "grid" | "carousel")}>
            <option value="grid">Grid</option>
            <option value="carousel">Carousel</option>
          </select>
        </Field>
      ) : (
        <Field label="Intro"><textarea className={areaClass} value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={500} /></Field>
      )}
      <Field label="How many to show" hint="Content comes from your saved records."><input className={inputClass} type="number" min={1} max={section.type === "faq" ? 50 : 24} value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></Field>
      <SaveRow saving={saving} onSave={() => void onSave({ ...section.data, heading, limit, ...(section.type === "testimonials" ? { layout } : { intro: intro || undefined }) })} />
    </div>
  );
}

type ContactSection = Extract<EditorSection, { type: "contact" }>;
function ContactForm({ section, saving, onSave }: { section: ContactSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const [heading, setHeading] = useState(section.data.heading ?? "");
  const [intro, setIntro] = useState(section.data.intro ?? "");
  const [showForm, setShowForm] = useState(section.data.showForm);
  const [showDetails, setShowDetails] = useState(section.data.showDetails);
  const [mapQuery, setMapQuery] = useState(section.data.mapQuery ?? "");

  return (
    <div className="space-y-3">
      <Field label="Heading"><input className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} /></Field>
      <Field label="Intro"><textarea className={areaClass} value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={500} /></Field>
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={showForm} onChange={(e) => setShowForm(e.target.checked)} className="h-4 w-4 accent-[#d95a30]" />
        Show contact form
      </label>
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={showDetails} onChange={(e) => setShowDetails(e.target.checked)} className="h-4 w-4 accent-[#d95a30]" />
        Show contact details from site settings
      </label>
      <Field label="Map location" hint="Optional address or place name."><input className={inputClass} value={mapQuery} onChange={(e) => setMapQuery(e.target.value)} maxLength={200} /></Field>
      <SaveRow saving={saving} onSave={() => void onSave({ heading, intro: intro || undefined, showForm, showDetails, mapQuery: mapQuery || undefined })} />
    </div>
  );
}

type CtaSection = Extract<EditorSection, { type: "cta" }>;
interface LinkDraft {
  label: string;
  kind: Link["kind"];
  value: string;
}
function linkToDraft(link: { label: string; href: Link }): LinkDraft {
  return {
    label: link.label,
    kind: link.href.kind,
    value: link.href.kind === "url" ? link.href.url : link.href.kind === "page" ? link.href.pageId : link.href.productId,
  };
}
function draftToLink(draft: LinkDraft): { label: string; href: Link } {
  const value = draft.value.trim();
  const href: Link =
    draft.kind === "url"
      ? { kind: "url", url: value, newTab: false }
      : draft.kind === "page"
        ? { kind: "page", pageId: value }
        : { kind: "product", productId: value };
  return { label: draft.label, href };
}
function LinkFields({ value, onChange, prefix }: { value: LinkDraft; onChange: (next: LinkDraft) => void; prefix: string }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <Field label={`${prefix} label`}><input className={inputClass} value={value.label} maxLength={40} onChange={(e) => onChange({ ...value, label: e.target.value })} /></Field>
      <Field label="Link kind">
        <select className={inputClass} value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value as Link["kind"] })}>
          <option value="url">URL</option>
          <option value="page">Page</option>
          <option value="product">Product</option>
        </select>
      </Field>
      <Field label={value.kind === "url" ? "URL" : value.kind === "page" ? "Page ID" : "Product ID"}>
        <input className={inputClass} value={value.value} placeholder={value.kind === "url" ? "https://…" : "UUID"} onChange={(e) => onChange({ ...value, value: e.target.value })} />
      </Field>
    </div>
  );
}
function CtaForm({ section, saving, onSave }: { section: CtaSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const [heading, setHeading] = useState(section.data.heading);
  const [text, setText] = useState(section.data.text ?? "");
  const [button, setButton] = useState<LinkDraft>(linkToDraft(section.data.button));
  return (
    <div className="space-y-3">
      <Field label="Heading"><input className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} /></Field>
      <Field label="Text"><textarea className={areaClass} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} /></Field>
      <LinkFields prefix="Button" value={button} onChange={setButton} />
      <SaveRow saving={saving} onSave={() => void onSave({ heading, text: text || undefined, button: draftToLink(button) })} />
    </div>
  );
}

type BlogListSection = Extract<EditorSection, { type: "blog-list" }>;
function BlogListForm({ section, saving, onSave }: { section: BlogListSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const [heading, setHeading] = useState(section.data.heading ?? "");
  const [limit, setLimit] = useState(section.data.limit);
  return (
    <div className="space-y-3">
      <Field label="Heading"><input className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} /></Field>
      <Field label="Number of posts"><input className={inputClass} type="number" min={1} max={12} value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></Field>
      <SaveRow saving={saving} onSave={() => void onSave({ ...section.data, heading, limit })} />
    </div>
  );
}

type ProductGridSection = Extract<EditorSection, { type: "product-grid" }>;
function ProductGridForm({ section, saving, onSave }: { section: ProductGridSection; saving: boolean; onSave: (data: unknown) => Promise<void> }) {
  const [heading, setHeading] = useState(section.data.heading ?? "");
  const [mode, setMode] = useState(section.data.source);
  const [categoryId, setCategoryId] = useState(section.data.categoryId ?? "");
  const [limit, setLimit] = useState(section.data.limit);
  return (
    <div className="space-y-3">
      <Field label="Heading"><input className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} /></Field>
      <Field label="Products">
        <select className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as "featured" | "latest" | "category")}>
          <option value="featured">Featured products</option>
          <option value="latest">Newest products</option>
          <option value="category">One category</option>
        </select>
      </Field>
      {mode === "category" ? (
        <Field label="Category ID"><input className={inputClass} placeholder="UUID" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} /></Field>
      ) : null}
      <Field label="Number of products"><input className={inputClass} type="number" min={1} max={24} value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></Field>
      <SaveRow saving={saving} onSave={() => void onSave({ heading, source: mode, limit, ...(mode === "category" ? { categoryId } : {}) })} />
    </div>
  );
}

export function SectionEditor({
  section,
  saving,
  onSave,
}: {
  section: EditorSection;
  saving: boolean;
  onSave: (data: unknown) => Promise<void>;
}) {
  switch (section.type) {
    case "hero":
      return <HeroForm section={section} saving={saving} onSave={onSave} />;
    case "about":
      return <AboutForm section={section} saving={saving} onSave={onSave} />;
    case "services":
      return <ServicesForm section={section} saving={saving} onSave={onSave} />;
    case "portfolio":
    case "team":
    case "testimonials":
    case "faq":
      return <RecordsForm section={section} saving={saving} onSave={onSave} />;
    case "contact":
      return <ContactForm section={section} saving={saving} onSave={onSave} />;
    case "cta":
      return <CtaForm section={section} saving={saving} onSave={onSave} />;
    case "blog-list":
      return <BlogListForm section={section} saving={saving} onSave={onSave} />;
    case "product-grid":
      return <ProductGridForm section={section} saving={saving} onSave={onSave} />;
  }
}
