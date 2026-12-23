"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage } from "@/lib/api";

const fieldClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg placeholder:text-faint transition-colors focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-brand/40";

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(new URLSearchParams(window.location.search).get("token"));
    setChecked(true);
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError("This reset link is incomplete. Request a new one from the forgot password page.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match");
      return;
    }
    setLoading(true);
    try {
      await apiFetch<{ message: string }>("/auth/password/reset", {
        method: "POST",
        body: { token, password },
      });
      setDone(true);
      toast("Password updated — please log in", "success");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Make it something strong you haven't used before."
      footer={
        <>
          Back to{" "}
          <Link href="/login" className="font-medium text-fg hover:underline">
            log in
          </Link>
        </>
      }
    >
      {!checked ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-muted">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-2" />
        </div>
      ) : done ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-lime/15 text-lime">
            <CheckCircle2 className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-medium text-fg">Password updated</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Every existing session was signed out. Log in with your new password.
          </p>
          <Button size="sm" href="/login" className="mt-4">
            Go to log in
          </Button>
        </div>
      ) : !token ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber/15 text-amber">
            <XCircle className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-medium text-fg">This link is incomplete</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Open the full reset link from your email, or request a new one.
          </p>
          <Button size="sm" href="/forgot-password" className="mt-4">
            Request a new link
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
            <label htmlFor="password" className="text-sm font-medium text-fg/90">
              New password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              className={fieldClass}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="confirm" className="text-sm font-medium text-fg/90">
              Confirm password
            </label>
            <input
              id="confirm"
              type="password"
              autoComplete="new-password"
              placeholder="Repeat your password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
              className={fieldClass}
            />
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Updating…
              </>
            ) : (
              "Update password"
            )}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
