import { ArrowRight, Play, Sparkles, Star } from "lucide-react";
import { Badge, Button, Container, Dot } from "@/components/ui";
import { Reveal } from "@/components/reveal";
import { AppPreview } from "@/components/app-preview";

export function Hero() {
  return (
    <section className="relative overflow-hidden pb-16 pt-32 sm:pt-40">
      {/* Background */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute left-1/2 top-[-12%] h-[560px] w-[880px] -translate-x-1/2 animate-aurora rounded-full bg-[radial-gradient(closest-side,rgba(217,90,48,0.36),transparent)] blur-3xl" />
        <div className="absolute right-[4%] top-[6%] h-[360px] w-[360px] animate-aurora-slow rounded-full bg-[radial-gradient(closest-side,rgba(233,153,63,0.26),transparent)] blur-3xl" />
        <div className="absolute left-[2%] top-[26%] h-[320px] w-[320px] animate-pulse-glow rounded-full bg-[radial-gradient(closest-side,rgba(143,170,104,0.16),transparent)] blur-3xl" />
        <div className="absolute inset-0 bg-grid mask-radial opacity-50" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-bg to-transparent" />
      </div>

      <Container className="relative">
        <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <Reveal>
            <Badge className="gap-2.5">
              <Dot />
              Private beta is live
              <span className="text-white/20">|</span>
              <span className="inline-flex items-center gap-1 text-brand-3">
                <Sparkles className="h-3 w-3" /> AI templates
              </span>
            </Badge>
          </Reveal>

          <Reveal delay={80}>
            <h1 className="mt-7 text-balance text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.03em] text-fg sm:text-6xl md:text-7xl">
              Beautiful websites that{" "}
              <span className="font-serif italic text-gradient">run your business.</span>
            </h1>
          </Reveal>

          <Reveal delay={160}>
            <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted sm:text-lg">
              Brandloomia gives every business a stunning website, online shop,
              bookings, courses and payments — on your own domain, live in minutes.
              No code. No designers. No headaches.
            </p>
          </Reveal>

          <Reveal delay={240}>
            <div className="mt-9 flex flex-col items-center gap-3 sm:flex-row">
              <Button href="/signup" size="lg" className="w-full sm:w-auto">
                Start building free
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Button>
              <Button href="#templates" variant="secondary" size="lg" className="w-full sm:w-auto">
                <Play className="h-4 w-4" />
                See it in action
              </Button>
            </div>
          </Reveal>

          <Reveal delay={320}>
            <div className="mt-7 flex flex-col items-center gap-3 text-xs text-faint sm:flex-row sm:gap-5">
              <span className="inline-flex items-center gap-1.5">
                <span className="flex -space-x-1.5">
                  {["#d95a30", "#e9993f", "#8faa68", "#e9b45a"].map((c) => (
                    <span
                      key={c}
                      className="h-5 w-5 rounded-full border border-bg"
                      style={{ background: c }}
                    />
                  ))}
                </span>
                Trusted by 2,000+ businesses
              </span>
              <span className="hidden h-3 w-px bg-white/15 sm:block" />
              <span className="inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-amber text-amber" />
                4.9/5 average rating
              </span>
              <span className="hidden h-3 w-px bg-white/15 sm:block" />
              <span>14-day free trial · No card</span>
            </div>
          </Reveal>
        </div>

        <Reveal delay={380} className="mt-16 sm:mt-20">
          <AppPreview />
        </Reveal>
      </Container>
    </section>
  );
}
