"use client";

// Paystack sends the browser here. This page only reads the invoice: the plan changes when the
// API's verified webhook arrives (docs/architecture/PAYMENTS.md).
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import type { InvoiceResponse } from "@brandloomia/shared";
import { Button } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";

const ATTEMPTS = 20;
const WAIT_MS = 3000;

type State = { kind: "checking" | "paid" | "failed" | "slow" } | { kind: "error"; message: string };

export default function BillingReturnPage() {
  const [state, setState] = useState<State>({ kind: "checking" });

  useEffect(() => {
    let timer: number | undefined;
    let active = true;
    async function check(attempt: number) {
      const reference = new URLSearchParams(window.location.search).get("ref");
      if (!reference) return setState({ kind: "error", message: "This link has no payment reference." });
      try {
        const invoice = await apiFetch<InvoiceResponse>(`/billing/invoices/${encodeURIComponent(reference)}`);
        if (!active) return;
        if (invoice.status === "paid") return setState({ kind: "paid" });
        if (invoice.status !== "pending") return setState({ kind: "failed" });
        if (attempt >= ATTEMPTS) return setState({ kind: "slow" });
        timer = window.setTimeout(() => void check(attempt + 1), WAIT_MS);
      } catch (err) {
        if (active) setState({ kind: "error", message: errorMessage(err) });
      }
    }
    timer = window.setTimeout(() => void check(1), 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const view = {
    checking: { icon: <Loader2 className="h-8 w-8 animate-spin text-muted" />, title: "Confirming your payment", text: "This usually takes a few seconds." },
    paid: { icon: <CheckCircle2 className="h-8 w-8 text-lime" />, title: "Payment received", text: "Your plan is active." },
    failed: { icon: <XCircle className="h-8 w-8 text-brand" />, title: "Payment not completed", text: "You can try again from your billing settings." },
    slow: { icon: <Clock className="h-8 w-8 text-amber" />, title: "Still waiting", text: "We haven't had confirmation yet. Your invoice updates as soon as it arrives, so don't pay twice." },
    error: { icon: <XCircle className="h-8 w-8 text-brand" />, title: "We couldn't check this payment", text: state.kind === "error" ? state.message : "" },
  }[state.kind];

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div role="status" className="w-full max-w-sm space-y-4 text-center">
        <div className="flex justify-center">{view.icon}</div>
        <h1 className="text-xl font-semibold tracking-tight text-fg">{view.title}</h1>
        <p className="text-sm text-muted">{view.text}</p>
        {state.kind === "checking" ? null : <Button href="/dashboard/settings">Back to settings</Button>}
      </div>
    </main>
  );
}
