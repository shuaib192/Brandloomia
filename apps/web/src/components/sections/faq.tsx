"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Container, SectionHeading } from "@/components/ui";
import { Reveal } from "@/components/reveal";
import { cn } from "@/lib/utils";

const faqs = [
  {
    q: "Do I need any technical skills?",
    a: "None at all. If you can use Instagram, you can build a site with Brandloomia. Pick a template, change the text and photos, and hit publish.",
  },
  {
    q: "Can I use my own domain?",
    a: "Yes. Connect a domain you already own, or register one through us. We handle DNS verification and issue your SSL certificate automatically.",
  },
  {
    q: "How do payments work?",
    a: "Connect Paystack, Flutterwave or Stripe in a few clicks. For tenant storefronts, money goes straight to your account — Brandloomia earns from subscriptions, not a cut of your sales.",
  },
  {
    q: "What can I sell?",
    a: "Physical and digital products, bookings and reservations, online courses with lessons and quizzes, and donation campaigns — all from one dashboard.",
  },
  {
    q: "Is there a free trial?",
    a: "Every plan starts with a 14-day free trial. No credit card required. You can build and preview your whole site before paying a kobo.",
  },
  {
    q: "Can I move my existing site over?",
    a: "Absolutely. We'll help you migrate content, products and customers. For larger catalogs, our team can import your data for you.",
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className="relative scroll-mt-24 py-24 sm:py-28">
      <Container className="max-w-4xl">
        <Reveal>
          <SectionHeading
            eyebrow="FAQ"
            title={
              <>
                Questions?{" "}
                <span className="font-serif italic text-fg/90">Answered.</span>
              </>
            }
            className="mx-auto"
          />
        </Reveal>

        <div className="mt-12 divide-y divide-white/[0.08] overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/50">
          {faqs.map((item, i) => {
            const isOpen = open === i;
            return (
              <div key={item.q}>
                <button
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left transition-colors hover:bg-white/[0.03] sm:px-6"
                  aria-expanded={isOpen}
                >
                  <span className="text-[0.95rem] font-medium text-fg">{item.q}</span>
                  <span
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-colors",
                      isOpen
                        ? "border-white/20 bg-white text-black"
                        : "border-white/10 text-muted",
                    )}
                  >
                    {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  </span>
                </button>
                <div
                  className={cn(
                    "grid overflow-hidden transition-all duration-300 ease-out",
                    isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                  )}
                >
                  <div className="overflow-hidden">
                    <p className="px-5 pb-5 text-sm leading-relaxed text-muted sm:px-6">
                      {item.a}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
