"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage } from "@/lib/api";

type State = { status: "checking" | "missing" | "verifying" | "success" | "error"; message?: string };

export default function VerifyEmailPage() {
  const [state, setState] = useState<State>({ status: "checking" });
  const started = useRef(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ status: "missing" });
      return;
    }
    if (started.current) return;
    started.current = true;
    setState({ status: "verifying" });
    void (async () => {
      try {
        await apiFetch<{ message: string }>("/auth/email/verify", { method: "POST", body: { token } });
        setState({ status: "success" });
        toast("Email verified", "success");
      } catch (error) {
        setState({ status: "error", message: errorMessage(error) });
      }
    })();
  }, []);

  return (
    <AuthShell
      title="Verify your email"
      subtitle="We sent a verification link to your inbox. Opening it activates publishing for your site."
      footer={
        <>
          Wrong email?{" "}
          <Link href="/signup" className="font-medium text-fg hover:underline">
            Start over
          </Link>
        </>
      }
    >
      {state.status === "checking" || state.status === "verifying" ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-muted">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-2" />
          <p className="mt-3">Verifying your email…</p>
        </div>
      ) : null}

      {state.status === "success" ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-lime/15 text-lime">
            <CheckCircle2 className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-medium text-fg">Email verified</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            You can publish your site now. Log in to keep building.
          </p>
          <Button size="sm" href="/login" className="mt-4">
            Go to log in
          </Button>
        </div>
      ) : null}

      {state.status === "missing" ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber/15 text-amber">
            <XCircle className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-medium text-fg">This link is incomplete</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Open the full verification link from your email. You can request a new one from your
            dashboard.
          </p>
          <Button size="sm" href="/login" className="mt-4">
            Back to log in
          </Button>
        </div>
      ) : null}

      {state.status === "error" ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand/15 text-brand">
            <XCircle className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-medium text-fg">That link didn&apos;t work</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {state.message ?? "The link may have expired or already been used."} Log in and request
            a fresh verification email from your dashboard.
          </p>
          <Button size="sm" href="/login" className="mt-4">
            Back to log in
          </Button>
        </div>
      ) : null}
    </AuthShell>
  );
}
