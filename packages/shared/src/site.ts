// Site, theme, pages, sections and menus (SITE-1..6, TEN-2). docs/architecture/SITE-BUILDER.md
import { z } from 'zod';
import { FeatureKey } from './plans.js';
import { ImageRef, Link, SafeUrl, SectionType } from './sections/index.js';

// ─── Templates and theme ─────────────────────────────────────────────────────

/** SITE-1 (D-8 Proposed): three fixed templates. Section data doesn't depend on the template. */
export const TEMPLATE_KEYS = ['classic', 'storefront', 'creative'] as const;
export const TemplateKey = z.enum(TEMPLATE_KEYS).meta({ id: 'TemplateKey' });
export type TemplateKey = z.infer<typeof TemplateKey>;

/** SITE-4 curated fonts (self-hosted via next/font). Proposed list; max 2 families per theme. */
export const THEME_FONTS = [
  'Inter',
  'DM Sans',
  'Poppins',
  'Montserrat',
  'Open Sans',
  'Lato',
  'Playfair Display',
  'Lora',
  'Merriweather',
] as const;
export const ThemeFont = z.enum(THEME_FONTS);

const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A colour like #1A73E8').toUpperCase();

/** Site.theme (SITE-4). Every key has a default, so `{}` is a valid theme. */
export const SiteTheme = z
  .object({
    primaryColor: HexColor.default('#1A73E8'),
    secondaryColor: HexColor.default('#111827'),
    headingFont: ThemeFont.default('Poppins'),
    bodyFont: ThemeFont.default('Inter'),
    logo: ImageRef.optional(),
    faviconMediaId: z.uuid().optional(),
  })
  .meta({ id: 'SiteTheme' });
export type SiteTheme = z.infer<typeof SiteTheme>;

/** Site.settings: details the contact section, footer and JSON-LD Organization read. */
export const SiteSettings = z
  .object({
    /** The name visitors see. Unset means the business name chosen at signup. */
    name: z.string().trim().min(2).max(80).optional(),
    contact: z
      .object({
        email: z.email().max(254).optional(),
        phone: z.string().trim().max(30).optional(),
        whatsapp: z.string().trim().max(30).optional(),
        address: z.string().trim().max(300).optional(),
      })
      .default({}),
    socials: z
      .object({
        facebook: SafeUrl.optional(),
        instagram: SafeUrl.optional(),
        x: SafeUrl.optional(),
        linkedin: SafeUrl.optional(),
        tiktok: SafeUrl.optional(),
        youtube: SafeUrl.optional(),
      })
      .default({}),
  })
  .meta({ id: 'SiteSettings' });
export type SiteSettings = z.infer<typeof SiteSettings>;

export const SiteStatus = z.enum(['draft', 'published', 'unpublished']);

export const SiteResponse = z
  .object({
    id: z.uuid(),
    templateKey: TemplateKey,
    status: SiteStatus,
    theme: SiteTheme,
    settings: SiteSettings,
    publishedAt: z.iso.datetime().nullable(),
    onboardingCompleted: z.boolean(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'SiteResponse' });
export type SiteResponse = z.infer<typeof SiteResponse>;

export const UpdateSiteInput = z
  .object({ templateKey: TemplateKey, theme: SiteTheme, settings: SiteSettings })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .meta({ id: 'UpdateSiteInput', description: '`theme` and `settings` replace the stored value as a whole.' });
export type UpdateSiteInput = z.infer<typeof UpdateSiteInput>;

/** TEN-2: the onboarding wizard's last step (owner only, once). */
export const OnboardingInput = z
  .object({
    templateKey: TemplateKey,
    primaryColor: HexColor.optional(),
    logo: ImageRef.optional(),
  })
  .meta({ id: 'OnboardingInput' });
export type OnboardingInput = z.infer<typeof OnboardingInput>;

// ─── Pages ───────────────────────────────────────────────────────────────────

/**
 * Paths the storefront itself owns, so a page can't take them (Proposed: no route map in the
 * docs yet). Pages are one path segment; "" is the home page.
 */
export const RESERVED_PAGE_SLUGS = new Set([
  'api', 'preview', 'account', 'cart', 'checkout', 'shop', 'products', 'product', 'categories', 'category',
  'blog', 'posts', 'portfolio', 'search', 'orders', 'order', 'login', 'logout', 'signup', 'register',
  'sitemap.xml', 'robots.txt', 'favicon.ico', 'media', 'static', '_next', 'coming-soon',
]);

export const PageSlug = z
  .string()
  .trim()
  .toLowerCase()
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and single hyphens')
  .refine((s) => !RESERVED_PAGE_SLUGS.has(s), 'This address is used by the site itself');

export const PageSeo = z
  .object({
    title: z.string().trim().max(70).optional(),
    description: z.string().trim().max(160).optional(),
    ogImageMediaId: z.uuid().optional(),
    /** Defaults to primary host + path; only set for content that lives elsewhere first. */
    canonical: z.url({ protocol: /^https$/ }).max(2000).optional(),
    noindex: z.boolean().default(false),
  })
  .meta({ id: 'PageSeo' });
export type PageSeo = z.infer<typeof PageSeo>;

const PageTitle = z.string().trim().min(1).max(80);

export const SectionResponse = z
  .object({
    id: z.uuid(),
    type: SectionType,
    position: z.number().int(),
    visible: z.boolean(),
    data: z.unknown().describe('Validated against the type’s schema (see GET /section-types).'),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'SectionResponse' });
export type SectionResponse = z.infer<typeof SectionResponse>;

export const PageSummary = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    isHome: z.boolean(),
    title: z.string(),
    position: z.number().int(),
    isPublished: z.boolean(),
    seo: PageSeo,
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'PageSummary' });
export type PageSummary = z.infer<typeof PageSummary>;

export const PageDetail = PageSummary.extend({ sections: z.array(SectionResponse) }).meta({ id: 'PageDetail' });
export type PageDetail = z.infer<typeof PageDetail>;

export const PageList = z
  .object({ items: z.array(PageSummary), nextCursor: z.uuid().nullable() })
  .meta({ id: 'PageList' });

export const CreatePageInput = z
  .object({
    title: PageTitle,
    /** Default: made from the title. Omit `slug` and set `isHome` for the home page. */
    slug: PageSlug.optional(),
    isHome: z.boolean().default(false),
    seo: PageSeo.default({ noindex: false }),
    isPublished: z.boolean().default(true),
  })
  .meta({ id: 'CreatePageInput' });
export type CreatePageInput = z.infer<typeof CreatePageInput>;

export const UpdatePageInput = z
  .object({ title: PageTitle, slug: PageSlug, seo: PageSeo, isPublished: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .meta({ id: 'UpdatePageInput' });
export type UpdatePageInput = z.infer<typeof UpdatePageInput>;

/** Reorder: every id exactly once, in the new order. */
export const ReorderInput = z
  .object({ ids: z.array(z.uuid()).min(1).max(500) })
  .refine((v) => new Set(v.ids).size === v.ids.length, { message: 'Duplicate ids', path: ['ids'] })
  .meta({ id: 'ReorderInput' });
export type ReorderInput = z.infer<typeof ReorderInput>;

// ─── Sections ────────────────────────────────────────────────────────────────

export const MAX_SECTIONS_PER_PAGE = 40;

export const CreateSectionInput = z
  .object({
    type: SectionType,
    /** Default: the type's starter content. */
    data: z.unknown().optional(),
    visible: z.boolean().default(true),
    /** 0-based; default: at the end. */
    position: z.number().int().min(0).optional(),
  })
  .meta({ id: 'CreateSectionInput' });
export type CreateSectionInput = z.infer<typeof CreateSectionInput>;

export const UpdateSectionInput = z
  .object({ data: z.unknown(), visible: z.boolean() })
  .partial()
  .refine((v) => v.data !== undefined || v.visible !== undefined, 'Nothing to update')
  .meta({ id: 'UpdateSectionInput' });
export type UpdateSectionInput = z.infer<typeof UpdateSectionInput>;

export const SectionTypeInfo = z
  .object({
    type: SectionType,
    label: z.string(),
    description: z.string(),
    requiresFeature: FeatureKey.nullable(),
    /** False when the tenant's plan lacks `requiresFeature`. */
    available: z.boolean(),
    defaults: z.unknown(),
    /** JSON Schema of `data`, for generating editor forms. */
    jsonSchema: z.unknown(),
  })
  .meta({ id: 'SectionTypeInfo' });
export const SectionTypeList = z.object({ items: z.array(SectionTypeInfo) }).meta({ id: 'SectionTypeList' });

// ─── Menus (SITE-6) ──────────────────────────────────────────────────────────

export const MENU_KEYS = ['header', 'footer'] as const;
export const MenuKey = z.enum(MENU_KEYS).meta({ id: 'MenuKey' });
export type MenuKey = z.infer<typeof MenuKey>;

export const MAX_MENU_ITEMS = 40;

const MenuLabel = z.string().trim().min(1).max(40);
const MenuItemLeaf = z.object({ label: MenuLabel, link: Link });

/** One level of nesting (MenuItem.parentId). */
export const MenuItemInput = MenuItemLeaf.extend({ children: z.array(MenuItemLeaf).max(15).default([]) }).meta({
  id: 'MenuItemInput',
});

export const UpdateMenuInput = z
  .object({ items: z.array(MenuItemInput).max(MAX_MENU_ITEMS) })
  .refine((m) => m.items.reduce((n, i) => n + 1 + i.children.length, 0) <= MAX_MENU_ITEMS, {
    message: `At most ${MAX_MENU_ITEMS} links in a menu`,
    path: ['items'],
  })
  .meta({ id: 'UpdateMenuInput', description: 'Replaces the whole menu.' });
export type UpdateMenuInput = z.infer<typeof UpdateMenuInput>;

const MenuItemLeafResponse = z.object({ id: z.uuid(), label: z.string(), link: Link });
export const MenuResponse = z
  .object({
    key: MenuKey,
    name: z.string(),
    items: z.array(MenuItemLeafResponse.extend({ children: z.array(MenuItemLeafResponse) })),
  })
  .meta({ id: 'MenuResponse' });
export type MenuResponse = z.infer<typeof MenuResponse>;
export const MenuList = z.object({ items: z.array(MenuResponse) }).meta({ id: 'MenuList' });
