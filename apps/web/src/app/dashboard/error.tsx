"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="max-w-md rounded-2xl border border-white/[0.08] bg-surface/60 p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-brand/15 text-brand-2">
          <AlertTriangle className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-semibold tracking-tight text-fg">
          This section failed to load.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Nothing was changed. Retry the request, or go back to your overview.
        </p>
        {error.digest ? (
          <p className="mt-2 font-mono text-[11px] text-faint">Reference: {error.digest}</p>
        ) : null}
        <div className="mt-6 flex justify-center gap-3">
          <Button size="sm" onClick={reset}>
            Try again
          </Button>
          <Button size="sm" variant="secondary" href="/dashboard">
            Overview
          </Button>
        </div>
      </div>
    </div>
  );
}
