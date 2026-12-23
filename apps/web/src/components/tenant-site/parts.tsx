import type { ReactNode } from "react";
import type { Link as SiteLink, LiveSnapshot, RichText } from "@brandloomia/shared";

export function hrefFor(link: SiteLink, site: LiveSnapshot): string | null {
  if (link.kind === "url") return link.url;
  if (link.kind !== "page") return null; // no shop pages yet
  const page = site.pages.find((item) => item.id === link.pageId);
  return page ? `/${page.slug}` : null;
}

export function Picture({ id, alt, site, className, eager, sizes = "(min-width: 1024px) 50vw, 100vw" }: { id: string | null | undefined; alt?: string; site: LiveSnapshot; className: string; eager?: boolean; sizes?: string }) {
  const media = id ? site.media[id] : undefined;
  if (!media) return null;
  const srcSet = media.variants.map((v) => `${v.url} ${v.width}w`).join(", ");
  return (
    // eslint-disable-next-line @next/next/no-img-element -- media is served from tenant storage, already resized
    <img src={media.url} srcSet={srcSet || undefined} sizes={sizes} alt={alt ?? media.alt ?? ""}
      width={media.width ?? undefined} height={media.height ?? undefined} loading={eager ? "eager" : "lazy"} className={className} />
  );
}

export function CtaLink({ label, href, variant = "solid" }: { label: string; href: string | null; variant?: "solid" | "light" }) {
  if (!href) return null;
  return (
    <a href={href} className={`group inline-flex min-h-12 items-center gap-2 rounded-full px-7 text-[15px] font-semibold shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${variant === "light" ? "bg-white text-neutral-950" : "bg-(--p) text-(--on-p)"}`}>
      {label}
      <span aria-hidden className="transition group-hover:translate-x-1">→</span>
    </a>
  );
}

// Rich text is allow-listed JSON; it is rendered as elements, never as HTML.
type Node = { type: string; text?: string; content?: Node[]; attrs?: { level?: number; href?: string }; marks?: Node[] };

function node(item: Node, key: number): ReactNode {
  const children = item.content?.map(node);
  switch (item.type) {
    case "text":
      return (item.marks ?? []).reduce<ReactNode>((out, mark) => {
        if (mark.type === "bold") return <strong key={key}>{out}</strong>;
        if (mark.type === "italic") return <em key={key}>{out}</em>;
        if (mark.type === "underline") return <u key={key}>{out}</u>;
        return <a key={key} href={mark.attrs?.href} className="underline decoration-(--p) underline-offset-4">{out}</a>;
      }, item.text);
    case "hardBreak": return <br key={key} />;
    case "heading": return item.attrs?.level === 2 ? <h2 key={key} className="text-2xl font-semibold">{children}</h2> : <h3 key={key} className="text-xl font-semibold">{children}</h3>;
    case "blockquote": return <blockquote key={key} className="border-l-4 border-(--p) pl-5 italic">{children}</blockquote>;
    case "bulletList": return <ul key={key} className="list-disc space-y-1 pl-5">{children}</ul>;
    case "orderedList": return <ol key={key} className="list-decimal space-y-1 pl-5">{children}</ol>;
    case "listItem": return <li key={key}>{children}</li>;
    default: return <p key={key}>{children}</p>;
  }
}

export function Prose({ doc, className = "" }: { doc: RichText; className?: string }) {
  return <div className={`space-y-4 leading-relaxed ${className}`}>{(doc.content as Node[]).map(node)}</div>;
}
