// Server-only loader for published tenant sites (OVERVIEW.md#1-visitor-opens-a-tenant-site).
import { cache } from "react";
import type { LivePost, LivePostSummary, PublicSiteResponse } from "@brandloomia/shared";

const api = (process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

async function get<T>(path: string, host: string): Promise<T | null> {
  const res = await fetch(`${api}${path}?host=${encodeURIComponent(host)}`, { cache: "no-store" });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`site API answered ${res.status}`);
  return (await res.json()) as T;
}

export const loadSite = cache((host: string) => get<PublicSiteResponse>("/internal/sites/resolve", host));
export const loadPosts = cache((host: string) => get<{ items: LivePostSummary[] }>("/internal/sites/posts", host));
export const loadPost = cache((host: string, slug: string) =>
  get<LivePost>(`/internal/sites/posts/${encodeURIComponent(slug)}`, host),
);
