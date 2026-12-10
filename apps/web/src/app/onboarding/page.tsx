"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { BrandMark, Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

const templates = [
  { name: "Maison", color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  { name: "Bazaar", color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  { name: "Studio", color: "linear-gradient(135deg,#2b2b3d,#0a0705)" },
  { name: "Bloom", color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
];

const categories = ["Bakery & food", "Fashion", "Beauty", "Services", "Art & crafts", "Other"];
const fieldClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg placeholder:text-faint transition-colors focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-brand/40";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [business, setBusiness] = useState("");
  const [category, setCategory] = useState(categories[0]);
  const [template, setTemplate] = useState(0);
  const [domain, setDomain] = useState("");

  function next() {
    if (step === 0 && !business.trim()) {
      toast("Tell us your business name", "error");
      return;
    }
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    toast("You're all set — welcome to Brandloomia", "success");
    router.push("/dashboard");
  }

  const slug = (domain || business)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return (
    <div className="min-h-svh bg-bg text-fg">
      <header className="flex items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[1.05rem] font-semibold tracking-tight">Brandloomia</span>
        </Link>
        <Link href="/dashboard" className="text-sm text-muted transition-colors hover:text-fg">
          Skip for now
        </Link>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-xl px-5 pb-16 pt-6 sm:px-8">
        <div className="flex items-center gap-2">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                i <= step ? "bg-brand" : "bg-white/10",
              )}
            />
          ))}
        </div>
        <p className="mt-4 text-xs font-medium uppercase tracking-wider text-faint">
          Step {step + 1} of 3
        </p>

        {step === 0 ? (
          <>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">Let’s set up your business.</h1>
            <p className="mt-2 text-sm text-muted">
              This becomes your store name and appears across your website.
            </p>
            <div className="mt-8 space-y-5">
              <div className="space-y-1.5">
                <label htmlFor="business" className="text-sm font-medium text-fg/90">Business name</label>
                <input
                  id="business"
                  autoFocus
                  value={business}
                  onChange={(e) => setBusiness(e.target.value)}
                  placeholder="Ada's Bakery"
                  className={fieldClass}
                  onKeyDown={(e) => e.key === "Enter" && next()}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="category" className="text-sm font-medium text-fg/90">What do you sell?</label>
                <select
                  id="category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={fieldClass}
                >
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">Pick a starting design.</h1>
            <p className="mt-2 text-sm text-muted">
              You can change the template anytime — nothing is locked in.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-3">
              {templates.map((t, i) => (
                <button
                  key={t.name}
                  onClick={() => setTemplate(i)}
                  aria-pressed={template === i}
                  className={cn(
                    "overflow-hidden rounded-2xl border-2 text-left transition-all",
                    template === i ? "border-brand" : "border-white/10 hover:border-white/25",
                  )}
                >
                  <span className="relative block h-24" style={{ background: t.color }}>
                    {template === i ? (
                      <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-black">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    ) : null}
                  </span>
                  <span className="block px-3 py-2 text-sm font-medium">{t.name}</span>
                </button>
              ))}
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">Claim your address.</h1>
            <p className="mt-2 text-sm text-muted">
              Every site gets a free Brandloomia subdomain. Connect a custom domain later.
            </p>
            <div className="mt-8 space-y-5">
              <div className="space-y-1.5">
                <label htmlFor="domain" className="text-sm font-medium text-fg/90">Site address</label>
                <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.03]">
                  <input
                    id="domain"
                    value={domain || slug}
                    onChange={(e) => setDomain(e.target.value.replace(/\s+/g, "-").toLowerCase())}
                    className="h-11 flex-1 bg-transparent px-3.5 text-sm text-fg focus:outline-none"
                  />
                  <span className="border-l border-white/10 px-3 text-xs text-faint">
                    .brandloomia.com
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-surface/50 p-4">
                <p className="text-sm font-medium text-fg">Free plan included</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  14-day trial of Pro features. No card required. Upgrade only when you’re ready.
                </p>
              </div>
            </div>
          </>
        ) : null}

        <div className="mt-8 flex items-center justify-between">
          {step > 0 ? (
            <Button variant="ghost" size="md" onClick={() => setStep(step - 1)}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button size="md" onClick={next}>
            {step === 2 ? "Finish setup" : "Continue"}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </main>
    </div>
  );
}
