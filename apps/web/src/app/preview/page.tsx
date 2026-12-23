"use client";

// The draft site, drawn with the same components visitors get (SITE-8). The builder shows it in
// a frame, so phone and desktop layouts behave as they would for real.
import { useEffect, useState, type MouseEvent } from "react";
import type { LiveSnapshot } from "@brandloomia/shared";
import { Section } from "@/components/tenant-site/sections";
import { SiteShell } from "@/components/tenant-site/shell";
import { apiFetch, errorMessage } from "@/lib/api";

interface Me {
  activeTenantId: string | null;
  tenants: { id: string; name: string }[];
}

export default function PreviewPage() {
  const [data, setData] = useState<{ site: LiveSnapshot; brand: string } | null>(null);
  const [slug, setSlug] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [preview, me] = await Promise.all([apiFetch<{ site: LiveSnapshot }>("/site/preview"), apiFetch<Me>("/auth/me")]);
        if (!active) return;
        const tenant = me.tenants.find((item) => item.id === me.activeTenantId) ?? me.tenants[0];
        setData({ site: preview.site, brand: preview.site.settings.name ?? tenant?.name ?? "" });
        setError(null);
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    };
    void load();
    // The builder asks for a redraw after each change; the page and scroll position stay.
    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin && event.data === "preview:reload") void load();
    };
    window.addEventListener("message", onMessage);
    return () => {
      active = false;
      window.removeEventListener("message", onMessage);
    };
  }, []);

  function follow(event: MouseEvent) {
    const link = (event.target as HTMLElement).closest("a");
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("href") ?? "";
    if (!href.startsWith("/")) return;
    const next = href.slice(1);
    setSlug(next);
    window.parent.postMessage({ previewPage: next }, window.location.origin);
    window.scrollTo(0, 0);
  }

  if (!data) return <p className="p-8 text-center text-sm text-muted">{error ?? "Loading preview…"}</p>;

  const { site, brand } = data;
  const page = site.pages.find((item) => item.slug === slug) ?? site.pages[0];
  return (
    <div onClickCapture={follow}>
      <SiteShell site={site} brand={brand} showBranding>
        {page && page.sections.length > 0 ? (
          page.sections.map((section, index) => (
            <Section key={section.id} type={section.type} data={section.data} first={index === 0} ctx={{ site, posts: [], brand, preview: true }} />
          ))
        ) : (
          <p className="px-5 py-32 text-center text-neutral-500">This page is empty. Ask the builder to add something.</p>
        )}
      </SiteShell>
    </div>
  );
}
