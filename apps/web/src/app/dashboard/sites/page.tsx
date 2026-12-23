"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Globe, Loader2, Plus, RefreshCw } from "lucide-react";
import type { SiteResponse, TemplateKey } from "@brandloomia/shared";
import { Button } from "@/components/ui";
import { PageHeader, StatCard, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { useAuth } from "@/components/auth-provider";
import { siteAddress } from "@/lib/config";
import { apiFetch, errorMessage, isUnauthenticated } from "@/lib/api";
import { cn } from "@/lib/utils";

const templateMeta: Record<TemplateKey, { name: string; color: string }> = {
  classic: { name: "Classic", color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  storefront: { name: "Storefront", color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  creative: { name: "Creative", color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
};

function statusLabel(status: SiteResponse["status"]) {
  if (status === "published") return "published";
  if (status === "unpublished") return "unpublished";
  return "draft";
}

function updatedLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function SitesPage() {
  const router = useRouter();
  const { me } = useAuth();
  const tenant = me.tenants.find((item) => item.id === me.activeTenantId) ?? me.tenants[0];
  const brandName = tenant?.name ?? "";
  const host = tenant ? siteAddress(tenant.slug) : "";
  const [list, setList] = useState<SiteResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const result = await apiFetch<SiteResponse>("/site", { signal: controller.signal });
        if (!active) return;
        setList([result]);
        setError(null);
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        if (isUnauthenticated(err)) {
          router.replace("/login");
          return;
        }
        setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, router]);

  const published = list.filter((site) => site.status === "published").length;
  const drafts = list.filter((site) => site.status !== "published").length;

  return (
    <div className="space-y-6">
      <PageHeader title="Sites" description="The website included with your Brandloomia workspace." />

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-surface/60 p-6 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your sites…
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-brand/25 bg-brand/10 p-6">
          <p className="text-sm font-medium text-fg">We couldn&apos;t load your sites</p>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => {
              setLoading(true);
              setAttempt((n) => n + 1);
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Active sites" value={String(published)} hint="Published and live" />
            <StatCard label="Drafts" value={String(drafts)} hint="Not published yet" />
            <StatCard label="Total sites" value={String(list.length)} hint="One per workspace" />
            <StatCard
              label="Verified address"
              value={tenant?.slug ?? "—"}
              hint="Your default site address"
            />
          </div>

          {list.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center">
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-full border border-white/15">
                <Plus className="h-5 w-5 text-muted" />
              </span>
              <p className="mt-3 text-sm font-medium text-fg">No site found for this workspace</p>
              <p className="mt-1 text-sm text-muted">
                Every workspace gets a site at signup. Try reloading, or contact support if this
                keeps happening.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {list.map((site) => {
                const meta = templateMeta[site.templateKey];
                return (
                  <div
                    key={site.id}
                    className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 transition-colors hover:border-white/15"
                  >
                    <div className="relative h-28" style={{ background: meta.color }}>
                      <div className="absolute inset-0 bg-black/10" />
                      <div className="absolute left-4 top-4 flex items-center gap-2">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-black/30 text-xs font-bold text-white backdrop-blur">
                          {(brandName || meta.name)[0]?.toUpperCase()}
                        </span>
                        <span className="rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                          {meta.name}
                        </span>
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-fg">
                            {brandName || "Untitled site"}
                          </h3>
                          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-faint">
                            <Globe className="h-3 w-3 shrink-0" />
                            {host || "No public address yet"}
                          </p>
                        </div>
                        <StatusPill status={statusLabel(site.status)} />
                      </div>

                      <dl className="mt-4 grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                          <dt className="text-[10px] text-faint">Template</dt>
                          <dd className="mt-0.5 text-sm font-semibold text-fg">{meta.name}</dd>
                        </div>
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                          <dt className="text-[10px] text-faint">Updated</dt>
                          <dd className="mt-0.5 text-sm font-semibold text-fg">
                            {updatedLabel(site.updatedAt)}
                          </dd>
                        </div>
                      </dl>

                      <div className="mt-4 flex gap-2">
                        {host ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="flex-1"
                            disabled={site.status !== "published"}
                            onClick={() => {
                              if (site.status !== "published") {
                                toast("Publish this site before viewing it live", "info");
                                return;
                              }
                              const url = host;
                              if (url) window.open(`${window.location.protocol}//${url}`, "_blank", "noopener,noreferrer");
                            }}
                          >
                            View <ExternalLink className="h-3 w-3" />
                          </Button>
                        ) : null}
                        <Button size="sm" className={cn(host ? "flex-1" : "w-full")} href={`/dashboard/sites/${site.id}`}>
                          Customize
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-xs text-faint">
            Need a second brand? Each workspace includes one site.{" "}
            <Link href="/dashboard/settings" className="text-muted underline underline-offset-2 hover:text-fg">
              Manage your workspace
            </Link>
            .
          </p>
        </>
      )}
    </div>
  );
}
