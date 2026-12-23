"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage } from "@/lib/api";

const fieldClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg placeholder:text-faint transition-colors focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-brand/40";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState(
    "If that email has an account, we've sent a link to reset the password.",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestReset() {
    if (loading) return;
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Enter a valid email address");
      return;
    }
    setLoading(true);
    try {
      const result = await apiFetch<{ message: string }>("/auth/password/forgot", {
        method: "POST",
        body: { email: email.trim() },
      });
      setMessage(result.message);
      if (sent) toast("Reset link sent again", "info");
      else toast("Check your inbox", "success");
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void requestReset();
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we'll send you a secure link to choose a new password."
      footer={
        <>
          Remembered it?{" "}
          <Link href="/login" className="font-medium text-fg hover:underline">
            Back to log in
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-lime/15 text-lime">
            <CheckCircle2 className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-medium text-fg">Check your inbox</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {message} The link goes to <span className="text-fg">{email}</span> and expires in 1
            hour.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            disabled={loading}
            onClick={() => void requestReset()}
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Resend link
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error ? (
            <p role="alert" className="rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-sm text-fg">
              {error}
            </p>
          ) : null}
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-sm font-medium text-fg/90">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@business.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldClass}
            />
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
