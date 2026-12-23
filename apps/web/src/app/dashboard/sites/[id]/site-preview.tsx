"use client";

import type { PageSummary, RichText, SiteResponse } from "@brandloomia/shared";
import type { EditorSection } from "./types";

const fontStack = (name: string) => `'${name}', ui-sans-serif, system-ui, sans-serif`;

function richText(doc: RichText): string {
  function walk(node: unknown): string {
    if (typeof node !== "object" || node === null) return "";
    const { type, text, content } = node as { type?: string; text?: string; content?: unknown[] };
    if (type === "text") return text ?? "";
    const inner = (content ?? []).map(walk).join("");
    return type === "paragraph" || type === "heading" ? `${inner}\n` : inner;
  }
  return walk(doc).trim();
}

function SectionBlock({ section, primary, secondary }: { section: EditorSection; primary: string; secondary: string }) {
  const soft = "color-mix(in srgb, currentColor 12%, transparent)";
  switch (section.type) {
    case "hero": {
      const data = section.data;
      const slide = data.slides[0];
      return (
        <section className="px-6 py-12 text-center" style={{ background: `linear-gradient(135deg, ${primary}38, ${secondary}12)` }}>
          {slide ? (
            <>
              <h1 className="text-2xl font-semibold leading-tight">{slide.heading}</h1>
              {slide.subheading ? <p className="mx-auto mt-2 max-w-md text-sm opacity-75">{slide.subheading}</p> : null}
              {slide.cta ? (
                <span className="mt-4 inline-block rounded-full px-4 py-1.5 text-xs font-medium text-white" style={{ background: primary }}>
                  {slide.cta.label}
                </span>
              ) : null}
              {data.slides.length > 1 ? <p className="mt-3 text-[10px] opacity-55">{data.slides.length} slides · showing first</p> : null}
            </>
          ) : null}
        </section>
      );
    }
    case "about": {
      const data = section.data;
      return (
        <section className="px-6 py-7">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: primary }}>About</p>
          <h2 className="mt-1 text-lg font-semibold">{data.heading}</h2>
          <p className="mt-2 whitespace-pre-line text-xs leading-relaxed opacity-75">{richText(data.body)}</p>
          {data.cta ? <span className="mt-3 inline-block text-xs font-medium" style={{ color: primary }}>{data.cta.label} →</span> : null}
        </section>
      );
    }
    case "services": {
      const data = section.data;
      return <SectionListBlock heading={data.heading} items={data.source === "inline" ? data.items.map((item) => item.title) : []} soft={soft} />;
    }
    case "portfolio":
    case "team":
    case "testimonials":
    case "faq":
      return <SectionListBlock heading={section.data.heading} items={[]} soft={soft} />;
    case "contact": {
      const data = section.data;
      return (
        <section className="px-6 py-7">
          <h2 className="text-lg font-semibold">{data.heading}</h2>
          {data.intro ? <p className="mt-1 text-xs opacity-75">{data.intro}</p> : null}
          {data.showForm ? (
            <div className="mt-3 flex gap-2">
              <span className="h-8 flex-1 rounded-md border px-2 py-1.5 text-[10px] opacity-55" style={{ borderColor: soft }}>Your email</span>
              <span className="rounded-md px-3 py-1.5 text-[10px] font-medium text-white" style={{ background: primary }}>Send</span>
            </div>
          ) : null}
        </section>
      );
    }
    case "cta": {
      const data = section.data;
      return (
        <section className="px-6 py-8 text-center" style={{ background: `linear-gradient(135deg, ${primary}, ${secondary})`, color: "#fff" }}>
          <h2 className="text-xl font-semibold">{data.heading}</h2>
          {data.text ? <p className="mt-1 text-xs opacity-85">{data.text}</p> : null}
          <span className="mt-3 inline-block rounded-full bg-white px-4 py-1.5 text-xs font-medium text-black">
            {data.button.label}
          </span>
        </section>
      );
    }
    case "blog-list": {
      const data = section.data;
      return (
        <section className="px-6 py-7">
          <h2 className="text-lg font-semibold">{data.heading}</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {Array.from({ length: Math.min(data.limit, 3) }, (_, index) => (
              <div key={index} className="rounded-lg border p-2" style={{ borderColor: soft }}>
                <div className="h-10 rounded-md" style={{ background: `linear-gradient(135deg, ${primary}55, ${secondary}44)` }} />
                <p className="mt-1.5 text-[10px] opacity-65">Latest post {index + 1}</p>
              </div>
            ))}
          </div>
        </section>
      );
    }
    case "product-grid": {
      const data = section.data;
      return (
        <section className="px-6 py-7">
          <h2 className="text-lg font-semibold">{data.heading}</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {Array.from({ length: Math.min(data.limit, 3) }, (_, index) => (
              <div key={index} className="overflow-hidden rounded-lg border" style={{ borderColor: soft }}>
                <div className="h-12" style={{ background: `linear-gradient(135deg, ${primary}66, ${secondary}44)` }} />
                <p className="p-1.5 text-[10px] opacity-70">Product {index + 1}</p>
              </div>
            ))}
          </div>
        </section>
      );
    }
  }
}

function SectionListBlock({ heading, items, soft }: { heading: string | undefined; items: string[]; soft: string }) {
  return (
    <section className="px-6 py-7">
      <h2 className="text-lg font-semibold">{heading}</h2>
      {items.length > 0 ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {items.slice(0, 6).map((item, index) => (
            <li key={index} className="rounded-lg border px-3 py-2 text-xs opacity-85" style={{ borderColor: soft }}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs opacity-60">Pull content from your saved records.</p>
      )}
    </section>
  );
}

export function SitePreview({
  site,
  brandName,
  pages,
  page,
}: {
  site: SiteResponse;
  brandName: string;
  pages: PageSummary[];
  page: (PageSummary & { sections: EditorSection[] }) | null;
}) {
  const { primaryColor, secondaryColor, headingFont, bodyFont } = site.theme;
  const colors = { primary: primaryColor, secondary: secondaryColor, background: "#FFFFFF", text: "#111111" };
  const visible = page?.sections.filter((section) => section.visible) ?? [];

  return (
    <div
      className="overflow-hidden rounded-xl border border-black/10 shadow-sm"
      style={{ background: colors.background, color: colors.text, fontFamily: fontStack(bodyFont) }}
    >
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3" style={{ borderColor: `${colors.text}20` }}>
        <span className="truncate text-sm font-semibold" style={{ fontFamily: fontStack(headingFont) }}>
          {brandName || "Your business"}
        </span>
        <div className="hidden items-center gap-3 text-[10px] opacity-65 sm:flex">
          {pages.slice(0, 4).map((item) => (
            <span key={item.id} className={item.id === page?.id ? "font-semibold opacity-100" : undefined}>
              {item.title}
            </span>
          ))}
        </div>
      </div>

      {page ? (
        <>
          {page.sections.some((section) => section.visible) ? (
            visible.map((section) => (
              <SectionBlock key={section.id} section={section} primary={colors.primary} secondary={colors.secondary} />
            ))
          ) : (
            <div className="px-6 py-10 text-center">
              <h1 className="text-xl font-semibold" style={{ fontFamily: fontStack(headingFont) }}>{page.title}</h1>
              <p className="mt-2 text-xs opacity-65">No visible sections on this page yet. Add one to see it here.</p>
            </div>
          )}
          <footer className="border-t px-5 py-3 text-[10px] opacity-60" style={{ borderColor: `${colors.text}20` }}>
            <span>Built with Brandloomia</span>
            {site.settings.contact.email ? <span> · {site.settings.contact.email}</span> : null}
          </footer>
        </>
      ) : (
        <div className="px-6 py-10 text-center text-xs opacity-65">Select a page to preview its draft.</div>
      )}
    </div>
  );
}
