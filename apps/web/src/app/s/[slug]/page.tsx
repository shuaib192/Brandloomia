import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sites } from "@/lib/mock";
import { slugOf } from "@/lib/site-settings";
import { Storefront } from "./storefront";

export function generateStaticParams() {
  return sites.map((s) => ({ slug: slugOf(s.domain) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const site = sites.find((s) => slugOf(s.domain) === slug);
  return site
    ? {
        title: site.name,
        description: `${site.name} — powered by Brandloomia.`,
        alternates: { canonical: `/s/${slug}` },
      }
    : {};
}

export default async function StorefrontPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const site = sites.find((s) => slugOf(s.domain) === slug);
  if (!site) notFound();
  return <Storefront site={site} />;
}
