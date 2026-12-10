import { ArrowRight } from "lucide-react";
import { Button, Container } from "@/components/ui";
import { Reveal } from "@/components/reveal";

export function Cta() {
  return (
    <section className="relative py-20 sm:py-28">
      <Container>
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] border border-white/10 px-6 py-16 text-center sm:px-16">
            <div aria-hidden className="absolute inset-0 -z-10">
              <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(217,90,48,0.38),rgba(233,153,63,0.24)_55%,rgba(143,170,104,0.20))]" />
              <div className="absolute inset-0 bg-dots opacity-[0.15]" />
              <div className="absolute -left-20 -top-20 h-64 w-64 animate-float rounded-full bg-white/10 blur-3xl" />
              <div className="absolute -bottom-24 -right-10 h-72 w-72 animate-float-slow rounded-full bg-brand-2/25 blur-3xl" />
            </div>

            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-white/70">
              Ready when you are
            </p>
            <h2 className="mx-auto mt-4 max-w-2xl text-balance text-3xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
              Your next customer is{" "}
              <span className="font-serif italic">one click away.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-pretty text-base text-white/80">
              Join 2,000+ businesses building beautiful, high-converting sites with
              Brandloomia. Free for 14 days.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                href="/signup"
                size="lg"
                className="w-full bg-white text-black shadow-none hover:bg-white/90 sm:w-auto"
              >
                Start building free
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Button>
              <Button
                href="/contact"
                variant="secondary"
                size="lg"
                className="w-full border-white/30 bg-white/10 text-white hover:bg-white/20 sm:w-auto"
              >
                Talk to sales
              </Button>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
