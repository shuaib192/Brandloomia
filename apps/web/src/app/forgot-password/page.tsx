"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";

const fieldClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg placeholder:text-faint transition-colors focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-brand/40";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      toast("Enter a valid email address", "error");
      return;
    }
    setSent(true);
    toast("Reset link sent", "success");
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
            We sent a reset link to <span className="text-fg">{email}</span>. It expires in 30
            minutes.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => toast("Reset link sent again", "info")}
          >
            Resend link
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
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
          <Button type="submit" size="lg" className="w-full">
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
