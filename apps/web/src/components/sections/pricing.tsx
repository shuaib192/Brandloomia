"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { Button, Container, SectionHeading } from "@/components/ui";
import { Reveal } from "@/components/reveal";
import { cn } from "@/lib/utils";

type Period = "monthly" | "yearly";

const plans = [
  {
    name: "Starter",
    tagline: "For getting online, beautifully.",
    monthly: 7500,
    highlight: false,
    features: [
      "1 website · 10 pages",
      "5 products",
      "Free subdomain",
      "1 GB storage",
      "Basic analytics",
      "Email support",
    ],
  },
  {
    name: "Business",
    tagline: "For growing businesses that sell.",
    monthly: 19500,
    highlight: true,
    features: [
      "Everything in Starter",
      "50 products · 30 pages",
      "Custom domain + SSL",
      "Bookings or courses",
      "5 GB storage",
      "Remove Brandloomia badge",
      "Priority support",
    ],
  },
  {
    name: "Pro",
    tagline: "For teams scaling serious revenue.",
    monthly: 49000,
    highlight: false,
    features: [
      "Everything in Business",
      "5,000 products · unlimited pages",
      "All modules unlocked",
      "2 staff seats",
      "20 GB storage",
      "Advanced analytics",
      "Dedicated support",
    ],
  },
];

export function Pricing() {
  const [period, setPeriod] = useState<Period>("monthly");

  return (
    <section id="pricing" className="relative scroll-mt-24 py-24 sm:py-28">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-0 h-[400px] w-[700px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(233,153,63,0.14),transparent)] blur-3xl" />
      </div>
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow="Pricing"
            title={
              <>
                Simple pricing.{" "}
                <span className="font-serif italic text-fg/90">Serious value.</span>
              </>
            }
            subtitle="Start free for 14 days. No credit card. Change or cancel any time."
            className="mx-auto"
          />
        </Reveal>

        <Reveal delay={80}>
          <div className="mt-8 flex justify-center">
            <div className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.03] p-1">
              {(["monthly", "yearly"] as Period[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={cn(
                    "relative rounded-full px-5 py-2 text-sm font-medium capitalize transition-colors",
                    period === p ? "bg-white text-black" : "text-muted hover:text-fg",
                  )}
                >
                  {p}
                  {p === "yearly" && (
                    <span
                      className={cn(
                        "ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                        period === p ? "bg-black/10 text-black" : "bg-lime/15 text-lime",
                      )}
                    >
                      -20%
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {plans.map((plan, i) => {
            const price =
              period === "monthly" ? plan.monthly : Math.round(plan.monthly * 0.8);
            return (
              <Reveal key={plan.name} delay={i * 100}>
                <div
                  className={cn(
                    "relative flex h-full flex-col overflow-hidden rounded-3xl border p-6 transition-all duration-300",
                    plan.highlight
                      ? "border-white/15 bg-[linear-gradient(180deg,rgba(217,90,48,0.16),rgba(233,153,63,0.06))] shadow-[0_30px_80px_-30px_rgba(217,90,48,0.55)]"
                      : "border-white/[0.08] bg-surface/60 hover:border-white/20",
                  )}
                >
                  {plan.highlight && (
                    <div className="absolute right-5 top-5 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur">
                      <Sparkles className="h-3 w-3 text-brand-2" /> Most popular
                    </div>
                  )}
                  <h3 className="text-lg font-semibold tracking-tight text-fg">{plan.name}</h3>
                  <p className="mt-1 text-sm text-muted">{plan.tagline}</p>

                  <div className="mt-6 flex items-end gap-1.5">
                    <span className="text-4xl font-semibold tracking-tight text-fg">
                      ₦{price.toLocaleString()}
                    </span>
                    <span className="mb-1 text-sm text-faint">/mo</span>
                  </div>
                  <p className="mt-1 text-xs text-faint">
                    {period === "yearly"
                      ? `Billed ₦${(price * 12).toLocaleString()} yearly`
                      : "Billed monthly"}
                  </p>

                  <Button
                    href="/signup"
                    variant={plan.highlight ? "primary" : "secondary"}
                    className="mt-6 w-full"
                  >
                    Start free trial
                  </Button>

                  <ul className="mt-6 space-y-3">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2.5 text-sm text-muted">
                        <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-lime/15 text-lime">
                          <Check className="h-3 w-3" />
                        </span>
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            );
          })}
        </div>

        <p className="mt-8 text-center text-sm text-faint">
          Need something custom?{" "}
          <Link href="/contact" className="font-medium text-fg underline underline-offset-4">
            Talk to us
          </Link>{" "}
          about enterprise plans.
        </p>
      </Container>
    </section>
  );
}
