"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";

const fieldClass =
  "h-12 w-full rounded-xl border border-white/10 bg-white/[0.03] text-center text-lg font-semibold tracking-[0.4em] text-fg placeholder:text-faint focus:border-white/25 focus:outline-none focus:ring-2 focus:ring-brand/40";

export default function VerifyEmailPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (code.replace(/\D/g, "").length !== 6) {
      toast("Enter the 6-digit code from your email", "error");
      return;
    }
    setLoading(true);
    window.setTimeout(() => {
      setLoading(false);
      toast("Email verified", "success");
      router.push("/onboarding");
    }, 900);
  }

  return (
    <AuthShell
      title="Verify your email"
      subtitle="We sent a 6-digit code to your inbox. Enter it below to activate your account."
      footer={
        <>
          Wrong email?{" "}
          <Link href="/signup" className="font-medium text-fg hover:underline">
            Start over
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="code" className="text-sm font-medium text-fg/90">
            Verification code
          </label>
          <input
            id="code"
            inputMode="numeric"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            required
            className={fieldClass}
          />
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Verifying…
            </>
          ) : (
            "Verify email"
          )}
        </Button>
        <button
          type="button"
          onClick={() => toast("New code sent", "info")}
          className="w-full text-center text-sm text-muted transition-colors hover:text-fg"
        >
          Resend code
        </button>
      </form>
    </AuthShell>
  );
}
