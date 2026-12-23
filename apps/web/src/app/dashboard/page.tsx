"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileText, Globe, Sparkles } from "lucide-react";
import type { SiteResponse, UsageResponse } from "@brandloomia/shared";
import { useAuth } from "@/components/auth-provider";
import { PageHeader, Panel, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Button } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { siteAddress } from "@/lib/config";

const actions = [
  { href: "/dashboard/builder", icon: Sparkles, title: "Build with AI", text: "Say what you want changed." },
  { href: "/dashboard/sites", icon: Globe, title: "Edit your site", text: "Pages, sections, colours and fonts." },
  { href: "/dashboard/content", icon: FileText, title: "Add content", text: "Blog, services, team and more." },
];

interface Data {
  site: SiteResponse;
  usage: UsageResponse;
}

export default function DashboardPage() {
  const { me } = useAuth();
  const tenant = me.tenants.find((item) => item.id === me.activeTenantId) ?? me.tenants[0];
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const [site, usage] = await Promise.all([
          apiFetch<SiteResponse>("/site", { signal }),
          apiFetch<UsageResponse>("/usage", { signal }),
        ]);
        if (!signal.aborted) setData({ site, usage });
      } catch (err) {
        if (!signal.aborted) setError(errorMessage(err));
      }
    })();
    return () => controller.abort();
  }, []);

  const host = tenant ? siteAddress(tenant.slug) : "";
  const live = data?.site.status === "published";

  return (
    <div className="space-y-6">
      <PageHeader title={tenant?.name ?? "Overview"} description="Your website at a glance.">
        {live ? (
          <Button href={`//${host}`} size="sm" variant="secondary">
            Visit site <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        ) : null}
      </PageHeader>

      {error ? <p className="text-sm text-muted">{error}</p> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Website" value={data ? (live ? "Live" : "Not live") : "…"} hint={host} />
        <StatCard label="Plan" value={data ? (data.usage.entitlement.planName ?? "None") : "…"} hint={data?.usage.entitlement.status === "trialing" ? "Free trial" : undefined} />
        <StatCard label="Pages" value={data ? String(data.usage.usage.pages?.current ?? 0) : "…"} />
      </div>

      {data && !live ? (
        <Panel title="Put your site online" action={<StatusPill status="draft" />}>
          <p className="text-sm text-muted">Visitors can&apos;t see your changes yet. Check the preview, then press Publish.</p>
          <Button href="/dashboard/builder" size="sm" className="mt-4">
            Preview and publish
          </Button>
        </Panel>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        {actions.map(({ href, icon: Icon, title, text }) => (
          <Link key={href} href={href} className="rounded-2xl border border-white/[0.08] bg-surface/60 p-5 transition hover:-translate-y-0.5 hover:border-white/20">
            <Icon className="h-5 w-5 text-brand-2" />
            <h2 className="mt-4 text-sm font-semibold text-fg">{title}</h2>
            <p className="mt-1 text-xs text-muted">{text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
