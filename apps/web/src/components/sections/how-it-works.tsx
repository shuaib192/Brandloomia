import { MousePointerClick, Rocket, Wand2 } from "lucide-react";
import { Container, SectionHeading } from "@/components/ui";
import { Reveal } from "@/components/reveal";

const steps = [
  {
    icon: MousePointerClick,
    title: "Pick a template",
    desc: "Start from a beautiful, responsive layout built for your industry — restaurant, shop, studio, agency and more.",
  },
  {
    icon: Wand2,
    title: "Make it yours",
    desc: "Swap colors, fonts and photos. Add your products, services or booking slots. Everything updates live.",
  },
  {
    icon: Rocket,
    title: "Publish & sell",
    desc: "Go live on your own domain in one click. Take payments, track orders and grow — no developer needed.",
  },
];

export function HowItWorks() {
  return (
    <section className="relative py-24 sm:py-28">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-1/2 h-[320px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(217,90,48,0.14),transparent)] blur-3xl" />
      </div>
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="How it works"
            title={
              <>
                From idea to live site in{" "}
                <span className="font-serif italic text-fg/90">under 15 minutes.</span>
              </>
            }
            subtitle="Three simple steps. That's it. You'll be taking orders before your coffee gets cold."
            className="mx-auto"
          />
        </Reveal>

        <div className="relative mt-16 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div
            aria-hidden
            className="absolute left-0 right-0 top-12 hidden h-px bg-gradient-to-r from-transparent via-white/15 to-transparent md:block"
          />
          {steps.map((s, i) => (
            <Reveal key={s.title} delay={i * 120}>
              <div className="relative flex flex-col items-center text-center">
                <div className="relative grid h-24 w-24 place-items-center rounded-2xl border border-white/10 bg-surface">
                  <div className="absolute inset-0 animate-pulse-glow rounded-2xl bg-[radial-gradient(closest-side,rgba(217,90,48,0.22),transparent)]" />
                  <s.icon className="relative h-8 w-8 text-fg" />
                  <span className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full bg-[linear-gradient(135deg,#d95a30,#e9993f)] text-xs font-bold text-white shadow-lg">
                    {i + 1}
                  </span>
                </div>
                <h3 className="mt-6 text-lg font-semibold tracking-tight text-fg">{s.title}</h3>
                <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted">{s.desc}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
