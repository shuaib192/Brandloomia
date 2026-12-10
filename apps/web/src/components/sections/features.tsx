import type { ReactNode } from "react";
import {
  BarChart3,
  CalendarDays,
  CreditCard,
  GraduationCap,
  IdCard,
  LayoutTemplate,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { Container, SectionHeading } from "@/components/ui";
import { Reveal } from "@/components/reveal";
import { cn } from "@/lib/utils";

function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 p-5 transition-all duration-300 hover:border-white/20 hover:bg-surface",
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-0 card-sheen opacity-60" />
      <div className="relative">{children}</div>
    </div>
  );
}

function IconTile({
  icon: Icon,
  tint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tint: string;
}) {
  return (
    <span
      className={cn(
        "inline-grid h-10 w-10 place-items-center rounded-xl border border-white/10",
        tint,
      )}
    >
      <Icon className="h-5 w-5" />
    </span>
  );
}

export function Features() {
  return (
    <section id="features" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="One platform"
            title={
              <>
                Everything your business needs{" "}
                <span className="font-serif italic text-fg/90">to grow online.</span>
              </>
            }
            subtitle="Stop stitching together ten tools. Brandloomia brings your website, store, bookings, courses and payments into one beautiful place."
            className="mx-auto"
          />
        </Reveal>

        <div className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-6">
          {/* Website builder — large */}
          <Reveal className="md:col-span-4" delay={0}>
            <Card className="h-full">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <IconTile icon={LayoutTemplate} tint="bg-brand/15 text-brand" />
                  <h3 className="mt-4 text-lg font-semibold tracking-tight text-fg">
                    Visual website builder
                  </h3>
                  <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
                    Drag, drop and publish. Structured sections keep every page fast,
                    responsive and on-brand — no broken layouts, ever.
                  </p>
                </div>
                <Sparkles className="h-5 w-5 shrink-0 text-brand-2/70" />
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2">
                {[
                  { label: "Hero", h: "h-10", g: "linear-gradient(135deg,#d95a30,#e9993f)" },
                  { label: "About", h: "h-8", g: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
                  { label: "Shop", h: "h-12", g: "linear-gradient(135deg,#e9b45a,#b45309)" },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-lg border border-white/[0.06] bg-black/20 p-1.5"
                  >
                    <div className={cn("mb-1.5 rounded-md", s.h)} style={{ background: s.g }} />
                    <p className="text-[10px] font-medium text-white/70">{s.label}</p>
                  </div>
                ))}
              </div>
            </Card>
          </Reveal>

          {/* Shop */}
          <Reveal className="md:col-span-2" delay={60}>
            <Card className="h-full">
              <IconTile icon={ShoppingBag} tint="bg-amber/15 text-amber" />
              <h3 className="mt-4 text-lg font-semibold tracking-tight text-fg">
                Online shop
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Products, variants, carts and checkout — with real inventory.
              </p>
              <div className="mt-4 space-y-1.5">
                {["Sourdough · ₦2,500", "Croissant · ₦1,800"].map((p) => (
                  <div
                    key={p}
                    className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-black/20 px-2.5 py-1.5 text-[11px] text-white/70"
                  >
                    {p}
                    <span className="text-lime">+</span>
                  </div>
                ))}
              </div>
            </Card>
          </Reveal>

          {/* Bookings */}
          <Reveal className="md:col-span-2" delay={80}>
            <Card className="h-full">
              <IconTile icon={CalendarDays} tint="bg-brand-3/15 text-brand-3" />
              <h3 className="mt-4 text-lg font-semibold tracking-tight text-fg">
                Bookings
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Rooms, tables, sessions or appointments — with availability and payments.
              </p>
              <div className="mt-4 flex gap-1">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={i}
                    className={cn(
                      "flex h-9 flex-1 items-center justify-center rounded-md border border-white/[0.06] text-[9px] text-white/40",
                      i === 3 && "border-brand-3/40 bg-brand-3/15 text-brand-3",
                    )}
                  >
                    {12 + i}
                  </div>
                ))}
              </div>
            </Card>
          </Reveal>

          {/* Courses */}
          <Reveal className="md:col-span-2" delay={100}>
            <Card className="h-full">
              <IconTile icon={GraduationCap} tint="bg-lime/15 text-lime" />
              <h3 className="mt-4 text-lg font-semibold tracking-tight text-fg">
                Courses &amp; learning
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Sell video lessons, quizzes and certificates with progress tracking.
              </p>
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-[10px] text-white/50">
                  <span>Module 2 of 5</span>
                  <span>64%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full w-[64%] rounded-full bg-[linear-gradient(90deg,#a9c07a,#8faa68)]" />
                </div>
              </div>
            </Card>
          </Reveal>

          {/* Payments */}
          <Reveal className="md:col-span-2" delay={120}>
            <Card className="h-full">
              <IconTile icon={CreditCard} tint="bg-brand-2/15 text-brand-2" />
              <h3 className="mt-4 text-lg font-semibold tracking-tight text-fg">
                Payments built in
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Accept Paystack, Flutterwave and cards. Payouts straight to you.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {["Paystack", "Flutterwave", "Stripe", "PayPal"].map((p) => (
                  <span
                    key={p}
                    className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] text-white/60"
                  >
                    {p}
                  </span>
                ))}
              </div>
            </Card>
          </Reveal>

          {/* vCard */}
          <Reveal className="md:col-span-3" delay={140}>
            <Card className="h-full">
              <div className="flex items-start gap-4">
                <IconTile icon={IdCard} tint="bg-brand/15 text-brand" />
                <div>
                  <h3 className="text-lg font-semibold tracking-tight text-fg">
                    Digital business cards
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    A tap-to-share page and QR code with your links, contact and socials.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[linear-gradient(135deg,rgba(217,90,48,0.18),rgba(233,153,63,0.10))] p-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-sm font-semibold text-white">
                  AO
                </span>
                <div className="flex-1">
                  <p className="text-[12px] font-semibold text-white">Ada Obi</p>
                  <p className="text-[10px] text-white/50">Founder · Ada&apos;s Bakery</p>
                </div>
                <div className="grid grid-cols-3 gap-0.5">
                  {Array.from({ length: 9 }).map((_, i) => (
                    <span
                      key={i}
                      className={cn("h-1.5 w-1.5 rounded-[2px]", i % 3 === 0 ? "bg-white/70" : "bg-white/25")}
                    />
                  ))}
                </div>
              </div>
            </Card>
          </Reveal>

          {/* Analytics */}
          <Reveal className="md:col-span-3" delay={160}>
            <Card className="h-full">
              <div className="flex items-start justify-between">
                <div>
                  <IconTile icon={BarChart3} tint="bg-brand-3/15 text-brand-3" />
                  <h3 className="mt-4 text-lg font-semibold tracking-tight text-fg">
                    Real insights, not guesswork
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    See traffic, orders and revenue in one clean dashboard.
                  </p>
                </div>
                <span className="rounded-full bg-lime/10 px-2 py-1 text-[10px] font-semibold text-lime">
                  +38%
                </span>
              </div>
              <div className="mt-5 flex h-20 items-end gap-1.5">
                {[30, 48, 40, 62, 55, 78, 70, 92, 84, 100].map((h, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t-sm bg-[linear-gradient(180deg,#d95a30,#8faa68)] opacity-80"
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </Card>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
