import { ArrowUpRight } from "lucide-react";
import { Button, Container, SectionHeading } from "@/components/ui";
import { Reveal } from "@/components/reveal";

const templates = [
  {
    name: "Maison",
    category: "Restaurant & Café",
    bg: "linear-gradient(135deg,#3b1d0f 0%,#7c2d12 55%,#0a0705 100%)",
    accent: "#e9b45a",
    label: "indulge.",
  },
  {
    name: "Studio",
    category: "Portfolio & Creative",
    bg: "linear-gradient(135deg,#1a1a24 0%,#2b2b3d 55%,#0a0705 100%)",
    accent: "#efe6d8",
    label: "make it.",
  },
  {
    name: "Boutique",
    category: "Shop & Retail",
    bg: "linear-gradient(135deg,#3a140c 0%,#7a2e18 55%,#0a0705 100%)",
    accent: "#f2b07a",
    label: "shop.",
  },
  {
    name: "Agency",
    category: "Agency & Services",
    bg: "linear-gradient(135deg,#12200f 0%,#2f4526 55%,#0a0705 100%)",
    accent: "#a9c07a",
    label: "build.",
  },
];

export function Templates() {
  return (
    <section id="templates" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container>
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
          <Reveal>
            <SectionHeading
              align="left"
              eyebrow="Templates"
              title={
                <>
                  Start beautiful.{" "}
                  <span className="font-serif italic text-fg/90">Stay beautiful.</span>
                </>
              }
              subtitle="Hand-crafted templates for every kind of business. Pick one, make it yours, and look world-class from day one."
            />
          </Reveal>
          <Reveal delay={80}>
            <Button href="/signup" variant="secondary">
              Browse all templates
              <ArrowUpRight className="h-4 w-4" />
            </Button>
          </Reveal>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {templates.map((t, i) => (
            <Reveal key={t.name} delay={i * 90}>
              <div className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 p-2 transition-all duration-300 hover:-translate-y-1 hover:border-white/20">
                <div
                  className="relative aspect-[4/3] overflow-hidden rounded-xl border border-white/[0.06]"
                  style={{ background: t.bg }}
                >
                  {/* mini browser */}
                  <div className="flex items-center gap-1 border-b border-white/10 px-2.5 py-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
                    <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
                    <span className="h-1.5 w-1.5 rounded-full bg-white/15" />
                  </div>
                  <div className="p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[8px] font-semibold uppercase tracking-widest text-white/70">
                        {t.name}
                      </span>
                      <div className="flex gap-1.5">
                        <span className="h-1 w-4 rounded bg-white/25" />
                        <span className="h-1 w-4 rounded bg-white/25" />
                      </div>
                    </div>
                    <p
                      className="mt-4 font-serif text-2xl italic leading-none"
                      style={{ color: t.accent }}
                    >
                      {t.label}
                    </p>
                    <div className="mt-2 space-y-1">
                      <div className="h-1.5 w-3/4 rounded bg-white/30" />
                      <div className="h-1.5 w-1/2 rounded bg-white/15" />
                    </div>
                    <div className="mt-3 flex gap-1.5">
                      <span
                        className="rounded-full px-2 py-0.5 text-[7px] font-semibold text-black"
                        style={{ background: t.accent }}
                      >
                        Explore
                      </span>
                      <span className="rounded-full border border-white/20 px-2 py-0.5 text-[7px] text-white/60">
                        Menu
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between px-2.5 py-3">
                  <div>
                    <p className="text-sm font-semibold tracking-tight text-fg">{t.name}</p>
                    <p className="text-xs text-faint">{t.category}</p>
                  </div>
                  <span className="grid h-8 w-8 place-items-center rounded-full border border-white/10 text-muted transition-colors group-hover:border-white/25 group-hover:text-fg">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
