"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, MapPin, Star } from "lucide-react";
import { toast } from "@/components/toast";
import { ngn, products, type Site } from "@/lib/mock";
import {
  defaultSettings,
  fontFamily,
  loadSettings,
  palette,
  radiusPx,
  slugOf,
  type SiteSettings,
} from "@/lib/site-settings";

const featured = products.filter((p) => p.status === "active").slice(0, 4);

export function Storefront({ site }: { site: Site }) {
  const slug = slugOf(site.domain);
  const [s, setS] = useState<SiteSettings>(() => defaultSettings(site));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setS(loadSettings(slug, defaultSettings(site)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const p = palette[s.background];
  const r = radiusPx[s.radius];

  return (
    <div className="min-h-svh" style={{ background: p.bg, color: p.text, fontFamily: fontFamily[s.font] }}>
      {s.announcement ? (
        <div className="px-4 py-2 text-center text-xs font-medium" style={{ background: s.accent, color: "#fff" }}>
          {s.announcement}
        </div>
      ) : null}

      <header
        className="sticky top-0 z-40 border-b backdrop-blur-xl"
        style={{ background: `${p.bg}e6`, borderColor: p.border }}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <span className="text-lg font-semibold tracking-tight">{s.brandName || site.name}</span>
          <nav className="hidden items-center gap-6 text-sm sm:flex" style={{ color: p.muted }}>
            {s.nav.map((n, i) => (
              <a key={i} href={n.href} className="transition-colors hover:opacity-100" style={{ opacity: 0.85 }}>
                {n.label}
              </a>
            ))}
          </nav>
          <a
            href="#products"
            className="inline-flex h-9 items-center gap-1.5 px-4 text-sm font-medium text-white"
            style={{ background: s.accent, borderRadius: r }}
          >
            {s.ctaLabel || "Order now"} <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {s.sections.hero ? (
        <section className={s.heroStyle === "split" ? "mx-auto grid max-w-6xl gap-6 px-5 py-12 lg:grid-cols-2 lg:items-center" : "relative overflow-hidden"}>
          <div
            className={s.heroStyle === "split" ? "" : "relative mx-auto max-w-6xl px-5 py-24 text-center sm:py-32"}
            style={
              s.heroStyle === "gradient"
                ? { background: `linear-gradient(135deg, ${s.accent}, ${p.bg})` }
                : s.heroStyle === "solid"
                  ? { background: s.accent, color: "#fff" }
                  : {}
            }
          >
            {s.heroStyle !== "split" ? (
              <div className="absolute inset-0 bg-black/10" />
            ) : null}
            <div className="relative">
              <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs backdrop-blur" style={{ borderColor: p.border, background: p.card }}>
                <Star className="h-3 w-3 fill-current" style={{ color: s.accent }} /> Loved by 1,200+ customers
              </span>
              <h1 className="mx-auto mt-5 max-w-2xl text-balance text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
                {s.tagline}
              </h1>
              <p className="mx-auto mt-4 max-w-lg text-pretty" style={{ color: s.heroStyle === "solid" ? "rgba(255,255,255,0.85)" : p.muted }}>
                Handmade sourdough, pastries and cakes — made in small batches and delivered across Lagos.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <a
                  href="#products"
                  className="inline-flex h-11 items-center gap-2 px-6 text-sm font-medium text-white"
                  style={{ background: s.accent, borderRadius: r }}
                >
                  Shop the menu <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#about"
                  className="inline-flex h-11 items-center px-6 text-sm font-medium"
                  style={{ border: `1px solid ${s.heroStyle === "solid" ? "rgba(255,255,255,0.35)" : p.border}`, borderRadius: r }}
                >
                  Our story
                </a>
              </div>
            </div>
          </div>
          {s.heroStyle === "split" ? (
            <div className="h-64 rounded-2xl lg:h-80" style={{ background: `linear-gradient(135deg, ${s.accent}, ${p.bg})`, borderRadius: r }} />
          ) : null}
        </section>
      ) : null}

      <section style={{ borderBottom: `1px solid ${p.border}` }}>
        <div className="mx-auto grid max-w-6xl gap-4 px-5 py-6 text-sm sm:grid-cols-3">
          {["Fresh baked daily", "Delivery across Lagos", "Secure online payments"].map((f) => (
            <div key={f} className="flex items-center gap-2" style={{ color: p.muted }}>
              <span className="grid h-5 w-5 place-items-center rounded-full" style={{ background: `${s.accent}22`, color: s.accent }}>
                <Check className="h-3 w-3" />
              </span>
              {f}
            </div>
          ))}
        </div>
      </section>

      {s.sections.products ? (
        <section id="products" className="mx-auto max-w-6xl px-5 py-16">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em]" style={{ color: s.accent }}>The menu</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">Fresh from the oven</h2>
            </div>
            <a href="#products" className="text-sm" style={{ color: p.muted }}>View all</a>
          </div>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((pr) => (
              <div key={pr.id} className="overflow-hidden" style={{ border: `1px solid ${p.border}`, borderRadius: r, background: p.card }}>
                <div className="h-36" style={{ background: pr.color }} />
                <div className="p-4">
                  <p className="text-sm font-semibold">{pr.name}</p>
                  <p className="text-xs" style={{ color: p.muted }}>{pr.category}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-sm font-medium">{ngn(pr.price)}</span>
                    <button
                      onClick={() => toast(`${pr.name} added to cart`, "success")}
                      className="px-3 py-1 text-[11px] font-medium text-white"
                      style={{ background: s.accent, borderRadius: r }}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {s.sections.about ? (
        <section id="about" style={{ borderTop: `1px solid ${p.border}`, background: p.card }}>
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-2">
            <div>
              <p className="text-xs uppercase tracking-[0.2em]" style={{ color: s.accent }}>Our story</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">Small batches. Real ingredients. No shortcuts.</h2>
              <p className="mt-4 leading-relaxed" style={{ color: p.muted }}>
                We started with one oven and a simple promise: bread that tastes like it was made by someone who
                cares. Today we bake for homes, offices and celebrations across Lagos — still by hand, still every
                morning.
              </p>
              <p className="mt-4 flex items-center gap-2 text-sm" style={{ color: p.muted }}>
                <MapPin className="h-4 w-4" /> Lekki, Lagos · Open 7am–7pm
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                { value: "12k+", label: "orders baked" },
                { value: "4.9★", label: "average rating" },
                { value: "100%", label: "fresh daily" },
                { value: "24h", label: "Lagos delivery" },
              ].map((st) => (
                <div key={st.label} className="p-5" style={{ border: `1px solid ${p.border}`, borderRadius: r, background: p.bg }}>
                  <p className="text-2xl font-semibold">{st.value}</p>
                  <p className="mt-1 text-xs" style={{ color: p.muted }}>{st.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {s.sections.testimonials ? (
        <section className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">Loved by our customers</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              { q: "Best bread in Lagos — reminds me of home.", who: "Ayo T." },
              { q: "Ordered for an office event, everyone asked where it was from.", who: "Ngozi K." },
              { q: "Fresh, warm and delivered right on time.", who: "Tunde B." },
            ].map((t) => (
              <div key={t.who} className="p-5" style={{ border: `1px solid ${p.border}`, borderRadius: r, background: p.card }}>
                <div className="flex gap-0.5" style={{ color: s.accent }}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="h-3.5 w-3.5 fill-current" />
                  ))}
                </div>
                <p className="mt-3 text-sm" style={{ color: p.muted }}>“{t.q}”</p>
                <p className="mt-3 text-xs font-medium">— {t.who}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {s.sections.faq ? (
        <section style={{ borderTop: `1px solid ${p.border}` }}>
          <div className="mx-auto max-w-3xl px-5 py-16">
            <h2 className="text-2xl font-semibold tracking-tight">Frequently asked</h2>
            <div className="mt-6 space-y-2">
              {[
                { q: "Do you deliver outside Lagos?", a: "Right now we deliver across Lagos. Nationwide shipping is coming soon." },
                { q: "How fresh is the bread?", a: "Everything is baked the same morning it ships, in small batches." },
                { q: "Can I order for an event?", a: "Yes — email hello@bakery.com and we'll put together a custom order." },
              ].map((f) => (
                <details key={f.q} className="group p-4" style={{ border: `1px solid ${p.border}`, borderRadius: r, background: p.card }}>
                  <summary className="cursor-pointer list-none text-sm font-medium">{f.q}</summary>
                  <p className="mt-2 text-sm" style={{ color: p.muted }}>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {s.sections.newsletter ? (
        <section className="mx-auto max-w-3xl px-5 py-12">
          <div className="p-6 text-center" style={{ border: `1px solid ${p.border}`, borderRadius: r, background: p.card }}>
            <h2 className="text-xl font-semibold">Fresh drops, straight to your inbox</h2>
            <p className="mt-1 text-sm" style={{ color: p.muted }}>No spam — just new bakes and offers.</p>
            <form
              className="mx-auto mt-4 flex max-w-sm gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                toast("Subscribed — welcome!", "success");
              }}
            >
              <input
                type="email"
                required
                placeholder="Your email"
                className="h-10 flex-1 border px-3 text-sm outline-none"
                style={{ borderColor: p.border, borderRadius: r, background: p.bg, color: p.text }}
              />
              <button type="submit" className="px-4 text-sm font-medium text-white" style={{ background: s.accent, borderRadius: r }}>
                Subscribe
              </button>
            </form>
          </div>
        </section>
      ) : null}

      <footer id="contact" style={{ borderTop: `1px solid ${p.border}` }}>
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-lg font-semibold">{s.brandName || site.name}</p>
            {s.sections.contact ? (
              <p className="text-sm" style={{ color: p.muted }}>hello@bakery.com · +234 800 000 0000</p>
            ) : null}
            <p className="mt-1 text-xs" style={{ color: p.muted }}>{s.footerTagline}</p>
            <div className="mt-2 flex gap-3 text-xs" style={{ color: p.muted }}>
              {s.socials.instagram ? <span>{s.socials.instagram}</span> : null}
              {s.socials.twitter ? <span>{s.socials.twitter}</span> : null}
              {s.socials.whatsapp ? <span>{s.socials.whatsapp}</span> : null}
            </div>
          </div>
          <div className="sm:text-right">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs"
              style={{ border: `1px solid ${p.border}`, borderRadius: r, color: p.muted }}
            >
              Made with Brandloomia
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.accent }} />
            </Link>
            <p className="mt-2 text-[11px]" style={{ color: p.muted }}>{s.footerCopyright}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
