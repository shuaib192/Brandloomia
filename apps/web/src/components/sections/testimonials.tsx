import { Quote } from "lucide-react";
import { Container, SectionHeading } from "@/components/ui";
import { Reveal } from "@/components/reveal";

const stats = [
  { value: "2,000+", label: "Businesses launched" },
  { value: "38", label: "Countries" },
  { value: "1.2M+", label: "Orders processed" },
  { value: "99.99%", label: "Uptime" },
];

const testimonials = [
  {
    quote:
      "I had a real, professional store taking orders by lunchtime. My old developer took three months to get half of this.",
    name: "Ada Obi",
    role: "Ada's Bakery",
    initials: "AO",
    tint: "linear-gradient(135deg,#d95a30,#e9993f)",
  },
  {
    quote:
      "The templates are unreasonably beautiful. Clients think I hired a design agency — it was just me and Brandloomia.",
    name: "Tunde Bello",
    role: "Northwind Studio",
    initials: "TB",
    tint: "linear-gradient(135deg,#8faa68,#4d5f3a)",
  },
  {
    quote:
      "Bookings used to mean endless WhatsApp back-and-forth. Now guests book, pay and get a confirmation while I sleep.",
    name: "Grace Adeyemi",
    role: "Palm & Co. Shortlets",
    initials: "GA",
    tint: "linear-gradient(135deg,#e9b45a,#b45309)",
  },
];

export function Testimonials() {
  return (
    <section className="relative py-24 sm:py-28">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Loved by builders"
            title={
              <>
                Businesses don&apos;t just launch.{" "}
                <span className="font-serif italic text-fg/90">They grow.</span>
              </>
            }
            className="mx-auto"
          />
        </Reveal>

        <div className="mt-14 grid grid-cols-2 gap-4 rounded-2xl border border-white/[0.08] bg-surface/50 p-6 sm:grid-cols-4">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i * 80}>
              <div className="text-center">
                <p className="bg-[linear-gradient(180deg,#fff,#cfc2b0)] bg-clip-text text-3xl font-semibold tracking-tight text-transparent sm:text-4xl">
                  {s.value}
                </p>
                <p className="mt-1 text-xs text-faint sm:text-sm">{s.label}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          {testimonials.map((t, i) => (
            <Reveal key={t.name} delay={i * 100}>
              <figure className="flex h-full flex-col rounded-2xl border border-white/[0.08] bg-surface/60 p-6 transition-colors hover:border-white/20">
                <Quote className="h-6 w-6 text-brand-2/60" />
                <blockquote className="mt-4 flex-1 text-[0.95rem] leading-relaxed text-fg/90">
                  &ldquo;{t.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-6 flex items-center gap-3">
                  <span
                    className="grid h-10 w-10 place-items-center rounded-full text-sm font-semibold text-white"
                    style={{ background: t.tint }}
                  >
                    {t.initials}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-fg">{t.name}</p>
                    <p className="text-xs text-faint">{t.role}</p>
                  </div>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
