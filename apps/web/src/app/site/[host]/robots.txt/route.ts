import { loadSite } from "@/lib/tenant-site";

export async function GET(_request: Request, { params }: { params: Promise<{ host: string }> }) {
  const host = decodeURIComponent((await params).host);
  const site = await loadSite(host);
  if (!site) return new Response("Not found", { status: 404 });
  const scheme = process.env.NODE_ENV === "production" ? "https" : "http";
  const body = site.state === "live" ? `User-agent: *\nAllow: /\nSitemap: ${scheme}://${host}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "content-type": "text/plain" } });
}
