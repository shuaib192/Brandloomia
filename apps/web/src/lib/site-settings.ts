export type SectionKey =
  | "hero"
  | "products"
  | "about"
  | "testimonials"
  | "faq"
  | "newsletter"
  | "contact";

export interface NavLink {
  label: string;
  href: string;
}

export type BackgroundKey = "midnight" | "warm" | "cream" | "forest";
export type FontKey = "sans" | "serif" | "rounded";
export type RadiusKey = "sharp" | "soft" | "pill";
export type HeroKey = "gradient" | "solid" | "split";

export interface SiteSettings {
  brandName: string;
  tagline: string;
  announcement: string;
  ctaLabel: string;
  nav: NavLink[];
  accent: string;
  background: BackgroundKey;
  font: FontKey;
  radius: RadiusKey;
  heroStyle: HeroKey;
  sections: Record<SectionKey, boolean>;
  footerTagline: string;
  footerCopyright: string;
  contactEmail: string;
  contactPhone: string;
  socials: { instagram: string; twitter: string; whatsapp: string };
}

export const ACCENTS = [
  { name: "Terracotta", value: "#d95a30" },
  { name: "Honey", value: "#e9993f" },
  { name: "Sage", value: "#8faa68" },
  { name: "Lime", value: "#a9c07a" },
  { name: "Amber", value: "#e9b45a" },
  { name: "Cocoa", value: "#8a5a3c" },
  { name: "Rose", value: "#e07a8a" },
];

export interface ThemePreset {
  name: string;
  description: string;
  patch: Partial<SiteSettings>;
}

export const THEMES: ThemePreset[] = [
  {
    name: "Boutique",
    description: "Warm, serif, split hero",
    patch: { accent: "#d95a30", background: "warm", font: "serif", radius: "soft", heroStyle: "split" },
  },
  {
    name: "Minimal",
    description: "Clean, sharp, understated",
    patch: { accent: "#b9ab99", background: "midnight", font: "sans", radius: "sharp", heroStyle: "solid" },
  },
  {
    name: "Bold",
    description: "Punchy, rounded, gradient",
    patch: { accent: "#e9993f", background: "midnight", font: "sans", radius: "pill", heroStyle: "gradient" },
  },
  {
    name: "Organic",
    description: "Fresh greens, friendly",
    patch: { accent: "#8faa68", background: "forest", font: "rounded", radius: "soft", heroStyle: "gradient" },
  },
  {
    name: "Luxury",
    description: "Golden, elegant, editorial",
    patch: { accent: "#e9b45a", background: "midnight", font: "serif", radius: "sharp", heroStyle: "solid" },
  },
  {
    name: "Editorial",
    description: "Light, serif, magazine feel",
    patch: { accent: "#d95a30", background: "cream", font: "serif", radius: "sharp", heroStyle: "split" },
  },
];

export const palette: Record<
  BackgroundKey,
  { bg: string; text: string; muted: string; card: string; border: string }
> = {
  midnight: {
    bg: "#0c0907",
    text: "#f6efe4",
    muted: "rgba(246,239,228,0.68)",
    card: "rgba(255,255,255,0.04)",
    border: "rgba(255,255,255,0.1)",
  },
  warm: {
    bg: "#1a0f0a",
    text: "#fff4e6",
    muted: "rgba(255,244,230,0.72)",
    card: "rgba(255,255,255,0.05)",
    border: "rgba(255,255,255,0.12)",
  },
  cream: {
    bg: "#f7f0e4",
    text: "#241a12",
    muted: "rgba(36,26,18,0.62)",
    card: "rgba(0,0,0,0.045)",
    border: "rgba(0,0,0,0.1)",
  },
  forest: {
    bg: "#0b1510",
    text: "#eaf4ec",
    muted: "rgba(234,244,236,0.7)",
    card: "rgba(255,255,255,0.05)",
    border: "rgba(255,255,255,0.12)",
  },
};

export const fontFamily: Record<FontKey, string> = {
  sans: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "ui-serif, Georgia, 'Times New Roman', serif",
  rounded: "ui-rounded, 'SF Pro Rounded', 'Segoe UI', system-ui, sans-serif",
};

export const radiusPx: Record<RadiusKey, number> = {
  sharp: 4,
  soft: 16,
  pill: 999,
};

export const SECTION_LABELS: Record<SectionKey, string> = {
  hero: "Hero banner",
  products: "Products",
  about: "About / story",
  testimonials: "Testimonials",
  faq: "FAQ",
  newsletter: "Newsletter",
  contact: "Contact",
};

export const slugOf = (domain: string) => domain.split(".")[0];

export function defaultSettings(site: { name: string; color: string; domain: string }): SiteSettings {
  const slug = slugOf(site.domain);
  const isBakery = /bakery|cake|bread|pastry/i.test(`${site.name} ${site.domain}`);
  return {
    brandName: site.name,
    tagline: isBakery ? "Baked fresh, every morning." : "Thoughtfully made, every day.",
    announcement: isBakery
      ? "Free Lagos delivery on orders over ₦25,000"
      : "Free delivery on orders over ₦25,000",
    ctaLabel: "Order now",
    nav: [
      { label: "Shop", href: "#products" },
      { label: "Our story", href: "#about" },
      { label: "Contact", href: "#contact" },
    ],
    accent: site.color || "#d95a30",
    background: "midnight",
    font: "sans",
    radius: "soft",
    heroStyle: "gradient",
    sections: {
      hero: true,
      products: true,
      about: true,
      testimonials: true,
      faq: false,
      newsletter: false,
      contact: true,
    },
    footerTagline: `${site.name} — handmade with care.`,
    footerCopyright: `© 2026 ${site.name}`,
    contactEmail: `hello@${slug}.com`,
    contactPhone: "+234 800 000 0000",
    socials: { instagram: "", twitter: "", whatsapp: "" },
  };
}

const keyFor = (slug: string) => `bl-site-settings:${slug}`;

export function loadSettings(slug: string, fallback: SiteSettings): SiteSettings {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(keyFor(slug));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SiteSettings>;
    return {
      ...fallback,
      ...parsed,
      sections: { ...fallback.sections, ...(parsed.sections ?? {}) },
      nav: Array.isArray(parsed.nav) ? parsed.nav : fallback.nav,
      socials: { ...fallback.socials, ...(parsed.socials ?? {}) },
    };
  } catch {
    return fallback;
  }
}

export function saveSettings(slug: string, settings: SiteSettings) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyFor(slug), JSON.stringify(settings));
  } catch {
    /* ignore quota / privacy errors */
  }
}
