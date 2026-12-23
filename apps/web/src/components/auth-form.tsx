"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import type { MeResponse, SignupInput, SlugAvailability } from "@brandloomia/shared";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { apiFetch, ApiError, errorMessage } from "@/lib/api";
import { rootDomain } from "@/lib/config";
import { cn } from "@/lib/utils";

const fieldClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg placeholder:text-faint transition-colors focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-brand/40";

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);
}

const unavailableMessage: Record<string, string> = {
  taken: "That address is already taken",
  reserved: "That address is reserved — choose another",
  invalid: "Use 3–40 lowercase letters, numbers or hyphens",
};

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const isSignup = mode === "signup";
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [siteSlug, setSiteSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function setFieldError(field: string, message: string | null) {
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    setFormError(null);
    setFieldErrors({});

    if (isSignup) {
      if (!businessName.trim()) {
        setFieldErrors({ businessName: "Tell us your business name" });
        return;
      }
      if (!siteSlug) {
        setFieldErrors({ siteSlug: "Choose a site address" });
        return;
      }
      if (password.length < 8) {
        setFieldErrors({ password: "Use at least 8 characters" });
        return;
      }
    }

    setLoading(true);
    try {
      if (isSignup) {
        const slug = siteSlug.trim().toLowerCase();
        const availability = await apiFetch<SlugAvailability>(
          `/tenants/slug-availability?slug=${encodeURIComponent(slug)}`,
        );
        if (!availability.available) {
          setFieldErrors({
            siteSlug: unavailableMessage[availability.reason ?? "invalid"] ?? "That address can't be used",
          });
          return;
        }
        const input: SignupInput = {
          email: email.trim(),
          password,
          ...(name.trim() ? { name: name.trim() } : {}),
          tenant: { name: businessName.trim(), slug },
        };
        await apiFetch<MeResponse>("/auth/signup", { method: "POST", body: input });
        toast("Account created — check your inbox to verify your email", "success");
        router.push("/onboarding");
        router.refresh();
      } else {
        await apiFetch<MeResponse>("/auth/login", {
          method: "POST",
          body: { email: email.trim(), password },
        });
        toast("Welcome back", "success");
        router.push("/dashboard");
        router.refresh();
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 400 && error.details) {
          const errors: Record<string, string> = {};
          for (const [field, key] of [
            ["email", "email"],
            ["password", "password"],
            ["name", "name"],
            ["tenant.name", "businessName"],
            ["tenant.slug", "siteSlug"],
          ] as const) {
            const message = error.fieldError(field);
            if (message) errors[key] = message;
          }
          setFieldErrors(errors);
        }
        setFormError(error.message);
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {formError ? (
        <p
          role="alert"
          className="rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-sm leading-relaxed text-fg"
        >
          {formError}
        </p>
      ) : null}

      {isSignup && (
        <div className="space-y-1.5">
          <label htmlFor="name" className="text-sm font-medium text-fg/90">
            Full name
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Ada Obi"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldError("name", null);
            }}
            aria-invalid={fieldErrors.name ? true : undefined}
            className={fieldClass}
          />
          {fieldErrors.name ? <p className="text-xs text-brand">{fieldErrors.name}</p> : null}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="email" className="text-sm font-medium text-fg/90">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@business.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setFieldError("email", null);
          }}
          required
          aria-invalid={fieldErrors.email ? true : undefined}
          className={fieldClass}
        />
        {fieldErrors.email ? <p className="text-xs text-brand">{fieldErrors.email}</p> : null}
      </div>

      {isSignup && (
        <>
          <div className="space-y-1.5">
            <label htmlFor="businessName" className="text-sm font-medium text-fg/90">
              Business name
            </label>
            <input
              id="businessName"
              name="organization"
              autoComplete="organization"
              placeholder="Ada's Bakery"
              value={businessName}
              onChange={(e) => {
                const value = e.target.value;
                setBusinessName(value);
                if (!slugEdited) setSiteSlug(slugify(value));
                setFieldError("businessName", null);
                setFieldError("siteSlug", null);
              }}
              required
              aria-invalid={fieldErrors.businessName ? true : undefined}
              className={fieldClass}
            />
            {fieldErrors.businessName ? <p className="text-xs text-brand">{fieldErrors.businessName}</p> : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="siteSlug" className="text-sm font-medium text-fg/90">
              Site address
            </label>
            <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.03] focus-within:border-white/25 focus-within:ring-2 focus-within:ring-brand/40">
              <input
                id="siteSlug"
                name="siteSlug"
                autoComplete="off"
                spellCheck={false}
                placeholder="ada-bakery"
                value={siteSlug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSiteSlug(slugify(e.target.value));
                  setFieldError("siteSlug", null);
                }}
                required
                aria-invalid={fieldErrors.siteSlug ? true : undefined}
                className="h-11 min-w-0 flex-1 bg-transparent px-3.5 text-sm text-fg placeholder:text-faint focus:outline-none"
              />
              <span className="shrink-0 border-l border-white/10 px-3 text-[11px] text-faint">
                .{rootDomain}
              </span>
            </div>
            {fieldErrors.siteSlug ? <p className="text-xs text-brand">{fieldErrors.siteSlug}</p> : null}
          </div>
        </>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="password" className="text-sm font-medium text-fg/90">
            Password
          </label>
          {!isSignup && (
            <Link
              href="/forgot-password"
              className="text-xs text-muted transition-colors hover:text-fg"
            >
              Forgot?
            </Link>
          )}
        </div>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete={isSignup ? "new-password" : "current-password"}
            placeholder={isSignup ? "At least 8 characters" : "••••••••"}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setFieldError("password", null);
            }}
            required
            minLength={isSignup ? 8 : undefined}
            aria-invalid={fieldErrors.password ? true : undefined}
            className={cn(fieldClass, "pr-11")}
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted transition-colors hover:text-fg"
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        {fieldErrors.password ? <p className="text-xs text-brand">{fieldErrors.password}</p> : null}
      </div>

      <Button type="submit" size="lg" disabled={loading} className="mt-2 w-full">
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {isSignup ? "Creating account…" : "Signing in…"}
          </>
        ) : isSignup ? (
          "Create free account"
        ) : (
          "Log in"
        )}
      </Button>

      {isSignup && (
        <p className="text-center text-xs leading-relaxed text-faint">
          By creating an account you agree to our{" "}
          <Link href="/terms" className="text-muted underline underline-offset-2 hover:text-fg">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="text-muted underline underline-offset-2 hover:text-fg">
            Privacy Policy
          </Link>
          .
        </p>
      )}
    </form>
  );
}
