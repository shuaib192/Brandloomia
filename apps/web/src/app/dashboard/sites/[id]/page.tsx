import { notFound } from "next/navigation";
import { sites } from "@/lib/mock";
import { SiteEditor } from "./site-editor";

export function generateStaticParams() {
  return sites.map((s) => ({ id: s.id }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const site = sites.find((s) => s.id === id);
  if (!site) notFound();
  return <SiteEditor site={site} />;
}
