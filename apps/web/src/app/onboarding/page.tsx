"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2, RefreshCw } from "lucide-react";
import type { OnboardingInput, SiteResponse, TemplateKey } from "@brandloomia/shared";
import { BrandMark, Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, errorMessage, isUnauthenticated } from "@/lib/api";
import { siteAddress } from "@/lib/config";
import { cn } from "@/lib/utils";

const templates: { key: TemplateKey; name: string; description: string; color: string }[] = [
  {
    key: "classic",
    name: "Classic",
    description: "Timeless layout for local businesses and professional services.",
    color: "linear-gradient(135deg,#e9993f,#7c2d12)",
  },
  {
    key: "storefront",
    name: "Storefront",
    description: "Product-first design built to sell online.",
    color: "linear-gradient(135deg,#d95a30,#7a2e18)",
  },
  {
    key: "creative",
    name: "Creative",
    description: "Editorial portfolio for makers, artists and studios.",
    color: "linear-gradient(135deg,#8faa68,#4d5f3a)",
  },
];

const accents = ["#d95a30", "#e9993f", "#8faa68", "#a9c07a", "#e9b45a", "#8a5a3c", "#e07a8a"];
export default function OnboardingPage() {
  const router = useRouter();
  const { me } = useAuth();
  const [step, setStep] = useState(0);
  const [site, setSite] = useState<SiteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [template, setTemplate] = useState<TemplateKey>("classic");
  const [color, setColor] = useState(accents[0] ?? "#d95a30");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const result = await apiFetch<SiteResponse>("/site", { signal: controller.signal });
        if (!active) return;
        // Onboarding runs once per workspace; the API answers 409 after that.
        if (result.onboardingCompleted) {
          router.replace("/dashboard/sites");
          return;
        }
        setSite(result);
        setTemplate(result.templateKey);
        setColor(result.theme.primaryColor);
        setLoadError(null);
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        if (isUnauthenticated(err)) {
          router.replace("/login");
          return;
        }
        setLoadError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, router]);

  const activeTenant = me.tenants.find((tenant) => tenant.id === me.activeTenantId) ?? me.tenants[0];
  const address = activeTenant ? siteAddress(activeTenant.slug) : "";

  async function finish() {
    if (!site || saving) return;
    setSaving(true);
    setError(null);
    const body: OnboardingInput = { templateKey: template, primaryColor: color };
    try {
      await apiFetch<SiteResponse>("/onboarding", { method: "POST", body });
      toast("Your site is ready — keep customizing in the dashboard", "success");
      router.push(`/dashboard/sites/${site.id}`);
    } catch (err) {
      if (isUnauthenticated(err)) {
        router.replace("/login");
        return;
      }
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function next() {
    setError(null);
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    void finish();
  }

  return (
    <div className="min-h-svh bg-bg text-fg">
      <header className="flex items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/dashboard" className="flex items-center gap-2.5">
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

        {loading ? (
          <div className="mt-10 flex items-center gap-2 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading your site…
          </div>
        ) : loadError ? (
          <div className="mt-8 rounded-2xl border border-white/10 bg-surface/60 p-5">
            <p className="text-sm font-medium">We couldn&apos;t load your site</p>
            <p className="mt-1 text-sm text-muted">{loadError}</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={() => {
                setLoading(true);
                setAttempt((n) => n + 1);
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Try again
            </Button>
          </div>
        ) : !site ? (
          <div className="mt-8 rounded-2xl border border-white/10 bg-surface/60 p-5 text-sm text-muted">
            No site is attached to this workspace yet.
          </div>
        ) : (
          <>
            {error ? (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-sm text-fg"
              >
                {error}
              </p>
            ) : null}

            {step === 0 ? (
              <>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight">Pick a starting design.</h1>
                <p className="mt-2 text-sm text-muted">
                  Choose how your site looks. You can switch templates at any time without losing
                  content.
                </p>
                <div className="mt-8 grid gap-3 sm:grid-cols-3">
                  {templates.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setTemplate(t.key)}
                      aria-pressed={template === t.key}
                      className={cn(
                        "overflow-hidden rounded-2xl border-2 text-left transition-all",
                        template === t.key ? "border-brand" : "border-white/10 hover:border-white/25",
                      )}
                    >
                      <span className="relative block h-24" style={{ background: t.color }}>
                        {template === t.key ? (
                          <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-black">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        ) : null}
                      </span>
                      <span className="block px-3 pb-1 pt-2 text-sm font-medium">{t.name}</span>
                      <span className="block px-3 pb-3 text-[11px] leading-snug text-faint">
                        {t.description}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {step === 1 ? (
              <>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight">Make it yours.</h1>
                <p className="mt-2 text-sm text-muted">
                  Your primary colour sets the tone across the site.
                </p>
                <div className="mt-8 space-y-5">
                  <div className="space-y-2">
                    <span className="text-sm font-medium text-fg/90">Primary colour</span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {accents.map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-label={`Use colour ${value}`}
                          aria-pressed={color.toLowerCase() === value.toLowerCase()}
                          onClick={() => setColor(value)}
                          className={cn(
                            "h-9 w-9 rounded-full transition-all",
                            color.toLowerCase() === value.toLowerCase()
                              ? "ring-2 ring-white/80 ring-offset-2 ring-offset-bg"
                              : "ring-1 ring-white/15",
                          )}
                          style={{ background: value }}
                        />
                      ))}
                      <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/10 px-3 text-xs text-muted hover:border-white/20 hover:text-fg">
                        Custom
                        <input
                          type="color"
                          value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#d95a30"}
                          onChange={(e) => setColor(e.target.value)}
                          className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight">Your site address is ready.</h1>
                <p className="mt-2 text-sm text-muted">
                  It was reserved when you signed up. Your site stays a private draft until you
                  publish it.
                </p>
                <div className="mt-8 space-y-5">
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-fg/90">Site address</p>
                    <div className="flex h-11 items-center rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg">
                      {address}
                    </div>
                    <p className="text-xs text-faint">
                      Custom domains can be connected later from the dashboard.
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-surface/50 p-4">
                    <p className="text-sm font-medium text-fg">What happens next</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      You&apos;ll go straight to your site editor to add pages and sections, preview
                      the draft and publish when you&apos;re happy. Publishing needs a verified
                      email.
                    </p>
                  </div>
                </div>
              </>
            ) : null}

            <div className="mt-8 flex items-center justify-between">
              {step > 0 ? (
                <Button variant="ghost" size="md" onClick={() => setStep(step - 1)} disabled={saving}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
              ) : (
                <span />
              )}
              <Button size="md" onClick={next} disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                  </>
                ) : (
                  <>
                    {step === 2 ? "Finish setup" : "Continue"}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
