"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

const fieldClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg placeholder:text-faint transition-colors focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-brand/40";

function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1S8.7 6 12 6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.5 14.7 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12S6.8 21.4 12 21.4c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12Z"
      />
    </svg>
  );
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const isSignup = mode === "signup";
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      toast(isSignup ? "Account created — welcome!" : "Welcome back", "success");
      router.push(isSignup ? "/onboarding" : "/dashboard");
    }, 1200);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          toast("Signed in with Google", "success");
          router.push("/dashboard");
        }}
        className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm font-medium text-fg transition-colors hover:border-white/20 hover:bg-white/[0.08]"
      >
        <GoogleMark className="h-4 w-4" />
        Continue with Google
      </button>

      <div className="my-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-xs text-faint">or</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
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
              required
              className={fieldClass}
            />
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
            required
            className={fieldClass}
          />
        </div>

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
              required
              minLength={isSignup ? 8 : undefined}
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
    </div>
  );
}
