"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import type { InvoiceResponse, PublicPlan, UsageResponse } from "@brandloomia/shared";
import { Button } from "@/components/ui";
import { Panel, Progress, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage } from "@/lib/api";
import { formatMinor } from "@/lib/money";

const limitLabels: Record<string, string> = {
  products: "Products",
  pages: "Pages",
  storageMb: "Storage (MB)",
  staffSeats: "Team seats",
  vcards: "Digital cards",
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

interface Data {
  usage: UsageResponse;
  plans: PublicPlan[];
  invoices: InvoiceResponse[];
  /** Invoices are owner-only, so this is why they're missing. */
  invoicesError: string | null;
}

export function BillingPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const [usage, plans, invoices] = await Promise.all([
          apiFetch<UsageResponse>("/usage", { signal }),
          apiFetch<{ items: PublicPlan[] }>("/billing/plans", { signal }),
          apiFetch<{ items: InvoiceResponse[] }>("/billing/invoices", { signal }).then(
            (list) => ({ items: list.items, error: null }),
            (err: unknown) => ({ items: [], error: errorMessage(err) }),
          ),
        ]);
        if (!signal.aborted) setData({ usage, plans: plans.items, invoices: invoices.items, invoicesError: invoices.error });
      } catch (err) {
        if (!signal.aborted) setError(errorMessage(err));
      }
    })();
    return () => controller.abort();
  }, []);

  async function pay(planKey: string) {
    setPaying(planKey);
    try {
      const { redirectUrl } = await apiFetch<{ redirectUrl: string }>("/billing/checkout", { method: "POST", body: { planKey } });
      window.location.assign(redirectUrl);
    } catch (err) {
      toast(errorMessage(err), "error");
      setPaying(null);
    }
  }

  if (!data) {
    return (
      <Panel title="Billing">
        {error ? (
          <p className="text-sm text-muted">{error}</p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading your plan…
          </p>
        )}
      </Panel>
    );
  }

  const { entitlement, usage } = data.usage;
  const current = entitlement.status === "none" ? "You have no active plan." : `You're on ${entitlement.planName ?? "a plan"}.`;

  return (
    <>
      <Panel
        title="Current plan"
        description={current}
        action={entitlement.status === "none" ? undefined : <StatusPill status={entitlement.status === "past_due" ? "pending" : "active"} />}
      >
        {entitlement.expiresAt ? (
          <p className="mb-4 text-xs text-faint">
            {entitlement.status === "trialing" ? "Trial ends" : "Paid until"} {day(entitlement.expiresAt)}
          </p>
        ) : null}
        <div className="space-y-3">
          {Object.entries(usage).map(([key, { current: used, max }]) => (
            <div key={key}>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-muted">{limitLabels[key] ?? key}</span>
                <span className="text-faint">{max === null ? `${used} used` : `${used} of ${max}`}</span>
              </div>
              {max === null ? null : <Progress value={max === 0 ? 0 : Math.min(100, (used / max) * 100)} />}
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Plans" description="Paying for your current plan extends it. Another plan replaces it straight away.">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.plans.map((plan) => (
            <div key={plan.key} className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
              <div>
                <p className="text-sm font-semibold text-fg">{plan.name}</p>
                {plan.description ? <p className="mt-0.5 text-xs text-faint">{plan.description}</p> : null}
              </div>
              <p className="text-2xl font-semibold tracking-tight text-fg">
                {formatMinor(plan.priceMinor, plan.currency)}
                <span className="text-sm font-normal text-muted">/{plan.term === "yearly" ? "year" : "month"}</span>
              </p>
              {plan.priceMinor > 0 ? (
                <Button type="button" size="sm" className="mt-auto" disabled={paying !== null} onClick={() => void pay(plan.key)}>
                  {paying === plan.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {plan.key === entitlement.planKey ? "Extend plan" : "Choose plan"}
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Invoices">
        {data.invoicesError ? (
          <p className="text-sm text-muted">{data.invoicesError}</p>
        ) : data.invoices.length === 0 ? (
          <p className="text-sm text-muted">No invoices yet.</p>
        ) : (
          <ul className="space-y-2">
            {data.invoices.map((invoice) => (
              <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <div>
                  <p className="font-mono text-xs text-fg">{invoice.number ?? invoice.reference}</p>
                  <p className="text-xs text-faint">
                    {invoice.planName} · {day(invoice.paidAt ?? invoice.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-fg">{formatMinor(invoice.amountMinor, invoice.currency)}</span>
                  <StatusPill status={invoice.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
