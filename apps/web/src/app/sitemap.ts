import type { MetadataRoute } from "next";
import { INFO_PAGES } from "@/lib/info-pages";
import { sites } from "@/lib/mock";
import { slugOf } from "@/lib/site-settings";

const base = "https://brandloomia.com";
const cards = ["ada-obi", "tunde-bello"];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes = [
    "",
    ...Object.keys(INFO_PAGES).map((page) => `/${page}`),
    ...sites.map((site) => `/s/${slugOf(site.domain)}`),
    ...cards.map((card) => `/c/${card}`),
  ];

  return routes.map((route) => ({
    url: `${base}${route}`,
    lastModified: now,
  }));
}
