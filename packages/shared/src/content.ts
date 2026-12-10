// Content collections (BLOG-1..3): blog posts and categories, portfolio, services, team,
// testimonials, FAQs. Sections pull from these (SITE-BUILDER.md#section-types).
// Media fields hold MediaAsset ids; their alt text lives on the asset (PATCH /media/:id).
import { z } from 'zod';
import { CurrencyCode, MinorAmount } from './money.js';
import { patchOf } from './patch.js';
import { RichText, SafeUrl } from './sections/common.js';
import { PageSeo } from './site.js';

/** Item address under its collection (/blog/<slug>, /portfolio/<slug>, /services/<slug>). */
export const ContentSlug = z
  .string()
  .trim()
  .toLowerCase()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and single hyphens');

const MediaId = z.uuid().nullable();
const Name = z.string().trim().min(1).max(80);
const Title = z.string().trim().min(1).max(150);
const Summary = z.string().trim().max(300).nullable();
const Timestamps = { createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };

/** Collections are listed in their own order (`position`), reordered with PUT …/order. */
export const CollectionListQuery = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

function listOf<T extends z.ZodType>(item: T, id: string) {
  return z.object({ items: z.array(item), nextCursor: z.uuid().nullable() }).meta({ id });
}
function updateOf<S extends z.ZodRawShape>(create: z.ZodObject<S>, id: string) {
  return patchOf(create).meta({ id });
}

// ─── Categories (blog and portfolio share the shape) ─────────────────────────

export const CategoryInput = z
  .object({ name: Name, slug: ContentSlug.optional(), description: Summary.default(null) })
  .meta({ id: 'CreateContentCategoryInput' });
export type CategoryInput = z.infer<typeof CategoryInput>;
export const UpdateCategoryInput = updateOf(CategoryInput, 'UpdateContentCategoryInput');
export type UpdateCategoryInput = z.infer<typeof UpdateCategoryInput>;
export const CategoryResponse = z
  .object({ id: z.uuid(), name: z.string(), slug: z.string(), description: z.string().nullable(), position: z.number().int(), ...Timestamps })
  .meta({ id: 'ContentCategory' });
export type CategoryResponse = z.infer<typeof CategoryResponse>;
export const CategoryList = z.object({ items: z.array(CategoryResponse) }).meta({ id: 'ContentCategoryList' });

// ─── Blog posts (BLOG-1; plan feature `blog`) ────────────────────────────────

export const PostStatus = z.enum(['draft', 'published', 'archived']);

export const CreatePostInput = z
  .object({
    title: Title,
    slug: ContentSlug.optional(),
    excerpt: Summary.default(null),
    content: RichText,
    categoryId: z.uuid().nullable().default(null),
    coverImageId: MediaId.default(null),
    seo: PageSeo.default({ noindex: false }),
  })
  .meta({ id: 'CreatePostInput', description: 'Posts start as drafts. Going live is POST /posts/:id/publish.' });
export type CreatePostInput = z.infer<typeof CreatePostInput>;
export const UpdatePostInput = updateOf(CreatePostInput, 'UpdatePostInput');
export type UpdatePostInput = z.infer<typeof UpdatePostInput>;

export const PostResponse = z
  .object({
    id: z.uuid(),
    title: z.string(),
    slug: z.string(),
    excerpt: z.string().nullable(),
    content: RichText,
    categoryId: z.uuid().nullable(),
    coverImageId: z.uuid().nullable(),
    seo: PageSeo,
    /** draft: not live. published: live (see `live`). archived: taken down and kept. */
    status: PostStatus,
    /** Set the first time the post is published; kept if it's unpublished and republished. */
    publishedAt: z.iso.datetime().nullable(),
    /** The live version, if the post is live: its address and when it went live. */
    live: z.object({ slug: z.string(), publishedAt: z.iso.datetime() }).nullable(),
    /** Live, and edited since: the edits show only after publishing again. */
    hasUnpublishedChanges: z.boolean(),
    authorId: z.uuid().nullable(),
    ...Timestamps,
  })
  .meta({ id: 'Post' });
export type PostResponse = z.infer<typeof PostResponse>;
export const PostList = listOf(PostResponse, 'PostList');
export const PostListQuery = CollectionListQuery.extend({ status: PostStatus.optional(), categoryId: z.uuid().optional() });

// ─── Portfolio (BLOG-2) ──────────────────────────────────────────────────────

export const MAX_PORTFOLIO_IMAGES = 30;

export const CreatePortfolioItemInput = z
  .object({
    title: Title,
    slug: ContentSlug.optional(),
    summary: Summary.default(null),
    content: RichText.nullable().default(null),
    categoryId: z.uuid().nullable().default(null),
    coverImageId: MediaId.default(null),
    /** Gallery in display order; replaces the whole gallery when sent. */
    imageIds: z
      .array(z.uuid())
      .max(MAX_PORTFOLIO_IMAGES)
      .refine((ids) => new Set(ids).size === ids.length, 'An image is listed twice')
      .default([]),
    clientName: z.string().trim().max(120).nullable().default(null),
    projectUrl: SafeUrl.nullable().default(null),
    completedAt: z.iso.date().nullable().default(null),
    isFeatured: z.boolean().default(false),
    isPublished: z.boolean().default(true),
  })
  .meta({ id: 'CreatePortfolioItemInput' });
export type CreatePortfolioItemInput = z.infer<typeof CreatePortfolioItemInput>;
export const UpdatePortfolioItemInput = updateOf(CreatePortfolioItemInput, 'UpdatePortfolioItemInput');
export type UpdatePortfolioItemInput = z.infer<typeof UpdatePortfolioItemInput>;

export const PortfolioItemResponse = z
  .object({
    id: z.uuid(),
    title: z.string(),
    slug: z.string(),
    summary: z.string().nullable(),
    content: RichText.nullable(),
    categoryId: z.uuid().nullable(),
    coverImageId: z.uuid().nullable(),
    imageIds: z.array(z.uuid()),
    clientName: z.string().nullable(),
    projectUrl: z.string().nullable(),
    completedAt: z.iso.date().nullable(),
    isFeatured: z.boolean(),
    isPublished: z.boolean(),
    position: z.number().int(),
    ...Timestamps,
  })
  .meta({ id: 'PortfolioItem' });
export type PortfolioItemResponse = z.infer<typeof PortfolioItemResponse>;
export const PortfolioItemList = listOf(PortfolioItemResponse, 'PortfolioItemList');

// ─── Services (BLOG-3) ───────────────────────────────────────────────────────

const ServiceFields = z.object({
  name: Name,
  slug: ContentSlug.optional(),
  summary: Summary.default(null),
  description: RichText.nullable().default(null),
  /** Icon name from the templates' icon set. */
  iconKey: z.string().trim().max(40).regex(/^[a-z0-9-]+$/).nullable().default(null),
  imageId: MediaId.default(null),
  /** Optional "from" price in minor units; needs `currency`. */
  priceMinor: MinorAmount.nullable().default(null),
  currency: CurrencyCode.nullable().default(null),
  isPublished: z.boolean().default(true),
});
const pricePair = (s: { priceMinor?: number | null; currency?: string | null }) =>
  (s.priceMinor ?? null) === null ? (s.currency ?? null) === null : (s.currency ?? null) !== null;

export const CreateServiceInput = ServiceFields.refine(pricePair, { message: 'Price and currency go together', path: ['currency'] }).meta({
  id: 'CreateServiceInput',
});
export type CreateServiceInput = z.infer<typeof CreateServiceInput>;
/** The price pair is checked again after merging with the stored service. */
export const UpdateServiceInput = updateOf(ServiceFields, 'UpdateServiceInput');
export type UpdateServiceInput = z.infer<typeof UpdateServiceInput>;
export { pricePair as servicePriceIsValid };

export const ServiceResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    summary: z.string().nullable(),
    description: RichText.nullable(),
    iconKey: z.string().nullable(),
    imageId: z.uuid().nullable(),
    priceMinor: z.number().int().nullable(),
    currency: z.string().nullable(),
    isPublished: z.boolean(),
    position: z.number().int(),
    ...Timestamps,
  })
  .meta({ id: 'Service' });
export type ServiceResponse = z.infer<typeof ServiceResponse>;
export const ServiceList = listOf(ServiceResponse, 'ServiceList');

// ─── Testimonials (BLOG-3) ───────────────────────────────────────────────────

export const CreateTestimonialInput = z
  .object({
    authorName: Name,
    authorTitle: z.string().trim().max(80).nullable().default(null),
    company: z.string().trim().max(80).nullable().default(null),
    quote: z.string().trim().min(1).max(1000),
    rating: z.number().int().min(1).max(5).nullable().default(null),
    avatarId: MediaId.default(null),
    isPublished: z.boolean().default(true),
  })
  .meta({ id: 'CreateTestimonialInput' });
export type CreateTestimonialInput = z.infer<typeof CreateTestimonialInput>;
export const UpdateTestimonialInput = updateOf(CreateTestimonialInput, 'UpdateTestimonialInput');

export const TestimonialResponse = z
  .object({
    id: z.uuid(),
    authorName: z.string(),
    authorTitle: z.string().nullable(),
    company: z.string().nullable(),
    quote: z.string(),
    rating: z.number().int().nullable(),
    avatarId: z.uuid().nullable(),
    isPublished: z.boolean(),
    position: z.number().int(),
    ...Timestamps,
  })
  .meta({ id: 'Testimonial' });
export type TestimonialResponse = z.infer<typeof TestimonialResponse>;
export const TestimonialList = listOf(TestimonialResponse, 'TestimonialList');

// ─── Team (BLOG-3) ───────────────────────────────────────────────────────────

export const TeamSocials = z
  .object({
    linkedin: SafeUrl.optional(),
    x: SafeUrl.optional(),
    instagram: SafeUrl.optional(),
    facebook: SafeUrl.optional(),
    website: SafeUrl.optional(),
  })
  .meta({ id: 'TeamSocials' });

export const CreateTeamMemberInput = z
  .object({
    name: Name,
    role: z.string().trim().max(80).nullable().default(null),
    bio: z.string().trim().max(1000).nullable().default(null),
    photoId: MediaId.default(null),
    /** Shown publicly on the site, so it's the member's work address. */
    email: z.email().max(254).nullable().default(null),
    socials: TeamSocials.default({}),
    isPublished: z.boolean().default(true),
  })
  .meta({ id: 'CreateTeamMemberInput' });
export type CreateTeamMemberInput = z.infer<typeof CreateTeamMemberInput>;
export const UpdateTeamMemberInput = updateOf(CreateTeamMemberInput, 'UpdateTeamMemberInput');

export const TeamMemberResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    role: z.string().nullable(),
    bio: z.string().nullable(),
    photoId: z.uuid().nullable(),
    email: z.string().nullable(),
    socials: TeamSocials,
    isPublished: z.boolean(),
    position: z.number().int(),
    ...Timestamps,
  })
  .meta({ id: 'TeamMember' });
export type TeamMemberResponse = z.infer<typeof TeamMemberResponse>;
export const TeamMemberList = listOf(TeamMemberResponse, 'TeamMemberList');

// ─── FAQs (BLOG-3) ───────────────────────────────────────────────────────────

export const CreateFaqInput = z
  .object({
    question: z.string().trim().min(1).max(300),
    answer: RichText,
    /** Optional heading the site groups FAQs under. */
    group: z.string().trim().max(80).nullable().default(null),
    isPublished: z.boolean().default(true),
  })
  .meta({ id: 'CreateFaqInput' });
export type CreateFaqInput = z.infer<typeof CreateFaqInput>;
export const UpdateFaqInput = updateOf(CreateFaqInput, 'UpdateFaqInput');

export const FaqResponse = z
  .object({
    id: z.uuid(),
    question: z.string(),
    answer: RichText,
    group: z.string().nullable(),
    isPublished: z.boolean(),
    position: z.number().int(),
    ...Timestamps,
  })
  .meta({ id: 'Faq' });
export type FaqResponse = z.infer<typeof FaqResponse>;
export const FaqList = listOf(FaqResponse, 'FaqList');
