import { loadPosts, loadSite } from "@/lib/tenant-site";

const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

export async function GET(_request: Request, { params }: { params: Promise<{ host: string }> }) {
  const host = decodeURIComponent((await params).host);
  const site = await loadSite(host);
  if (!site || site.state !== "live") return new Response("Not found", { status: 404 });
  const posts = site.features.blog ? ((await loadPosts(host))?.items ?? []) : [];
  const base = `${process.env.NODE_ENV === "production" ? "https" : "http"}://${host}`;
  const paths = [
    ...site.site.pages.filter((page) => !page.seo?.noindex).map((page) => `/${page.slug}`),
    ...posts.map((post) => `/blog/${post.slug}`),
  ];
  const urls = paths.map((path) => `<url><loc>${escape(base + path)}</loc></url>`).join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, {
    headers: { "content-type": "application/xml" },
  });
}
