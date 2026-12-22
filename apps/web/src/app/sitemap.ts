import type { MetadataRoute } from "next";
import { INFO_PAGES } from "@/lib/info-pages";

const base = "https://brandloomia.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes = [
    "",
    ...Object.keys(INFO_PAGES).map((page) => `/${page}`),
  ];

  return routes.map((route) => ({
    url: `${base}${route}`,
    lastModified: now,
  }));
}
