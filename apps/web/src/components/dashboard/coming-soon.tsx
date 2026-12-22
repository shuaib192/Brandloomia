import type { ReactNode } from "react";
import { Hammer } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader } from "@/components/dashboard/ui";

/** For features the API doesn't have yet. Never show made-up data in their place. */
export function ComingSoon({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} />
      <div className="rounded-2xl border border-dashed border-white/15 px-6 py-16 text-center">
        <Hammer className="mx-auto h-6 w-6 text-brand-2" />
        <h2 className="mt-4 text-lg font-semibold text-fg">Coming soon</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</p>
        <Button href="/dashboard" variant="secondary" size="sm" className="mt-6">
          Back to overview
        </Button>
      </div>
    </div>
  );
}
