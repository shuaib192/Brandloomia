// Publishing (SITE-8, SITE-9): the live snapshot, per-post live copies and what the public
// site reads. docs/architecture/SITE-BUILDER.md#draft-vs-live
//
// Rule: the live site changes only after a successful publish. Nothing a tenant edits,
// creates or saves as a draft is visible here until they publish.
import { z } from 'zod';
import {
  CategoryResponse,
  FaqResponse,
  PortfolioItemResponse,
  ServiceResponse,
  TeamMemberResponse,
  TestimonialResponse,
} from './content.js';
import { RichText } from './sections/common.js';
import { SectionType } from './sections/index.js';
import { MenuResponse, PageSeo, SiteSettings, SiteTheme, TemplateKey } from './site.js';

/** An image as published: resolved URLs, so the live site doesn't depend on later media edits. */
export const LiveMedia = z
  .object({
    id: z.uuid(),
    alt: z.string().nullable(),
    url: z.string(),
    width: z.number().int().nullable(),
    height: z.number().int().nullable(),
    variants: z.array(z.object({ width: z.number().int(), url: z.string() })),
  })
  .meta({ id: 'LiveMedia' });
export type LiveMedia = z.infer<typeof LiveMedia>;
/** Every media id the published content refers to → its published form. */
export const LiveMediaMap = z.record(z.string(), LiveMedia);
export type LiveMediaMap = z.infer<typeof LiveMediaMap>;

export const LiveSection = z.object({ id: z.uuid(), type: SectionType, data: z.unknown() }).meta({ id: 'LiveSection' });
export const LivePage = z
  .object({ id: z.uuid(), slug: z.string(), title: z.string(), seo: PageSeo, sections: z.array(LiveSection) })
  .meta({ id: 'LivePage' });
export type LivePage = z.infer<typeof LivePage>;

/** Published collections: only `isPublished` items, in their order. */
export const LiveContent = z
  .object({
    postCategories: z.array(CategoryResponse),
    portfolioCategories: z.array(CategoryResponse),
    portfolio: z.array(PortfolioItemResponse),
    services: z.array(ServiceResponse),
    testimonials: z.array(TestimonialResponse),
    team: z.array(TeamMemberResponse),
    faqs: z.array(FaqResponse),
  })
  .meta({ id: 'LiveContent' });
export type LiveContent = z.infer<typeof LiveContent>;

export const SNAPSHOT_VERSION = 1;

/** Site.liveSnapshot (and SiteVersion.snapshot). Built by publish; the draft builds the same shape for preview. */
export const LiveSnapshot = z
  .object({
    version: z.literal(SNAPSHOT_VERSION),
    templateKey: TemplateKey,
    theme: SiteTheme,
    settings: SiteSettings,
    menus: z.array(MenuResponse),
    /** Published pages in menu order; hidden sections left out. */
    pages: z.array(LivePage),
    content: LiveContent,
    media: LiveMediaMap,
  })
  .meta({ id: 'LiveSnapshot' });
export type LiveSnapshot = z.infer<typeof LiveSnapshot>;

/** SiteVersion rows kept per site (rollback is v1.1; the rows are written from v1). */
export const SITE_VERSIONS_KEPT = 10;

export const PublishResponse = z
  .object({ status: z.enum(['draft', 'published', 'unpublished']), publishedAt: z.iso.datetime().nullable(), versionId: z.uuid().nullable() })
  .meta({ id: 'PublishResponse' });
export type PublishResponse = z.infer<typeof PublishResponse>;

/** A problem that stops publishing; `where` points the editor at it. */
export const PublishProblem = z.object({
  where: z.object({ pageId: z.uuid().optional(), sectionId: z.uuid().optional(), menu: z.string().optional(), field: z.string().optional() }),
  message: z.string(),
});
export type PublishProblem = z.infer<typeof PublishProblem>;

export const SiteVersionSummary = z
  .object({ id: z.uuid(), publishedById: z.uuid().nullable(), note: z.string().nullable(), createdAt: z.iso.datetime() })
  .meta({ id: 'SiteVersionSummary' });
export const SiteVersionList = z.object({ items: z.array(SiteVersionSummary) }).meta({ id: 'SiteVersionList' });

// ─── Blog posts: each publishes on its own ───────────────────────────────────

/** Post.live: the post as last published. Edits to the post don't touch it. */
export const LivePost = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    title: z.string(),
    excerpt: z.string().nullable(),
    content: RichText,
    categoryId: z.uuid().nullable(),
    coverImageId: z.uuid().nullable(),
    seo: PageSeo,
    publishedAt: z.iso.datetime(),
    /** When this version went live (publishedAt is the first time). */
    updatedAt: z.iso.datetime(),
    media: LiveMediaMap,
  })
  .meta({ id: 'LivePost' });
export type LivePost = z.infer<typeof LivePost>;
/** A post in the public list: no body. */
export const LivePostSummary = LivePost.omit({ content: true }).meta({ id: 'LivePostSummary' });
export type LivePostSummary = z.infer<typeof LivePostSummary>;

// ─── What the public site reads (/internal/sites/*) ──────────────────────────

export const PublicTenant = z
  .object({ id: z.uuid(), name: z.string(), slug: z.string(), currency: z.string(), defaultLocale: z.string() })
  .meta({ id: 'PublicTenant' });

/**
 * `live`: render `site`. `coming-soon`: never published or unpublished. `unavailable`: no
 * plan at all (PLANS-AND-GATING.md#downgrades-and-expiry). Unknown hosts are a plain 404.
 */
export const PublicSiteResponse = z
  .discriminatedUnion('state', [
    z.object({
      state: z.literal('live'),
      tenant: PublicTenant,
      site: LiveSnapshot,
      publishedAt: z.iso.datetime(),
      /** "Made with Brandloomia" unless the plan has `removeBranding`. */
      showBranding: z.boolean(),
      /** Modules the plan has right now; the site hides the rest (sections are already filtered). */
      features: z.object({ blog: z.boolean(), ecommerce: z.boolean() }),
    }),
    z.object({ state: z.literal('coming-soon'), tenant: PublicTenant }),
    z.object({ state: z.literal('unavailable'), tenant: PublicTenant }),
    /** TEN-3: the address was changed; send the visitor to `host` (with port in dev). */
    z.object({ state: z.literal('moved'), host: z.string() }),
  ])
  .meta({ id: 'PublicSiteResponse' });
export type PublicSiteResponse = z.infer<typeof PublicSiteResponse>;

/** Is there a website at this host? `web` asks before it starts a page, to answer 404 or 301. */
export const PublicHostResponse = z.object({ movedTo: z.string().nullable() }).meta({ id: 'PublicHostResponse' });
export type PublicHostResponse = z.infer<typeof PublicHostResponse>;

export const PublicHostQuery = z.object({ host: z.string().trim().min(1).max(253) });
export const PublicPostListQuery = PublicHostQuery.extend({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  /** Post category slug. */
  category: z.string().trim().max(80).optional(),
});
export const PublicPostList = z.object({ items: z.array(LivePostSummary), nextCursor: z.uuid().nullable() }).meta({ id: 'PublicPostList' });

// ─── Cache tags (SITE-BUILDER.md#publishing-and-caching) ─────────────────────
// `web` tags its cached pages with these and `site.revalidate` drops them.

export const cacheTags = {
  site: (tenantId: string) => `tenant:${tenantId}`,
  posts: (tenantId: string) => `tenant:${tenantId}:posts`,
  post: (tenantId: string, postId: string) => `tenant:${tenantId}:post:${postId}`,
  products: (tenantId: string) => `tenant:${tenantId}:products`,
  product: (tenantId: string, productId: string) => `tenant:${tenantId}:product:${productId}`,
};

/** Tags a `site.revalidate` job drops: the whole site, one post and the post list, or some
 *  products and the product lists (SITE-BUILDER.md#publishing-and-caching). */
export function revalidationTags(job: { tenantId: string; postId?: string | undefined; productIds?: string[] | undefined }): string[] {
  if (job.productIds?.length) return [cacheTags.products(job.tenantId), ...job.productIds.map((id) => cacheTags.product(job.tenantId, id))];
  return job.postId ? [cacheTags.posts(job.tenantId), cacheTags.post(job.tenantId, job.postId)] : [cacheTags.site(job.tenantId)];
}

/** Body `site.revalidate` POSTs to web (header `x-revalidate-secret`). */
export const RevalidateRequest = z.object({ tags: z.array(z.string().min(1)).min(1).max(60) });
export type RevalidateRequest = z.infer<typeof RevalidateRequest>;
