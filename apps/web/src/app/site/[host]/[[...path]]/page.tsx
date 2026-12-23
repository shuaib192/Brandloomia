// Published tenant sites. `proxy.ts` rewrites {slug}.<root> here.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Prose } from "@/components/tenant-site/parts";
import { Section } from "@/components/tenant-site/sections";
import { SiteShell } from "@/components/tenant-site/shell";
import { loadPost, loadPosts, loadSite } from "@/lib/tenant-site";

type Props = { params: Promise<{ host: string; path?: string[] }> };

async function resolve(params: Props["params"]) {
  const { host: raw, path = [] } = await params;
  const host = decodeURIComponent(raw);
  const response = await loadSite(host);
  if (!response) notFound();
  if (response.state === "moved") {
    const scheme = process.env.NODE_ENV === "production" ? "https" : "http";
    redirect(`${scheme}://${response.host}/${path.map(encodeURIComponent).join("/")}`);
  }
  if (response.state !== "live") return { host, response, page: null, post: null };
  const post = path[0] === "blog" && path[1] && path.length === 2 ? await loadPost(host, path[1]) : null;
  const page = !post && path.length <= 1 ? (response.site.pages.find((item) => item.slug === (path[0] ?? "")) ?? null) : null;
  if (!post && !page) notFound();
  return { host, response, page, post };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { host, response, page, post } = await resolve(params);
  const name = (response.state === "live" && response.site.settings.name) || response.tenant.name;
  if (response.state !== "live") return { title: { absolute: name }, robots: { index: false } };
  const seo = post?.seo ?? page?.seo;
  const title = seo?.title ?? (post?.title ?? (page?.slug ? `${page.title} · ${name}` : name));
  const description = seo?.description ?? post?.excerpt ?? undefined;
  const path = post ? `/blog/${post.slug}` : `/${page?.slug ?? ""}`;
  const url = seo?.canonical ?? `${process.env.NODE_ENV === "production" ? "https" : "http"}://${host}${path}`;
  const image = seo?.ogImageMediaId ? response.site.media[seo.ogImageMediaId]?.url : undefined;
  return {
    title: { absolute: title },
    description,
    applicationName: name,
    alternates: { canonical: url },
    robots: seo?.noindex ? { index: false } : { index: true },
    openGraph: { title, description, url, siteName: name, type: "website", images: image ? [image] : [] },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function Page({ params }: Props) {
  const { host, response, page, post } = await resolve(params);
  const brand = (response.state === "live" && response.site.settings.name) || response.tenant.name;

  if (response.state !== "live") {
    return (
      <main className="grid min-h-svh place-items-center bg-white px-6 text-center text-neutral-900">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">{brand}</h1>
          <p className="mt-3 text-neutral-600">{response.state === "coming-soon" ? "Our website is coming soon." : "This website is currently unavailable."}</p>
        </div>
      </main>
    );
  }

  const { site, showBranding, features } = response;
  const needsPosts = features.blog && page?.sections.some((section) => section.type === "blog-list");
  const posts = needsPosts ? ((await loadPosts(host))?.items ?? []) : [];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: brand,
    url: `https://${host}`,
    email: site.settings.contact.email,
    telephone: site.settings.contact.phone,
    address: site.settings.contact.address,
    sameAs: Object.values(site.settings.socials).filter(Boolean),
  };

  return (
    <SiteShell site={site} brand={brand} showBranding={showBranding}>
      {post ? (
        <article className="mx-auto max-w-2xl px-5 py-20">
          <h1 className="text-4xl font-bold tracking-tight [font-family:var(--heading)] sm:text-5xl">{post.title}</h1>
          <Prose doc={post.content} className="mt-10 text-lg text-neutral-700" />
        </article>
      ) : page && page.sections.length > 0 ? (
        page.sections.map((section, index) => (
          <Section key={section.id} type={section.type} data={section.data} first={index === 0} ctx={{ site, posts, brand }} />
        ))
      ) : (
        <h1 className="px-5 py-32 text-center text-4xl font-semibold [font-family:var(--heading)]">{page?.title}</h1>
      )}
      {/* "<" is escaped so tenant text can't close the script tag. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </SiteShell>
  );
}
