// The simple ordered collections (BLOG-3): services, testimonials, team members, FAQs.
// No slugs except services; all are ordered by `position` and listed in that order.
import { Prisma, withTenantTransaction, type Faq, type Service, type TeamMember, type Testimonial } from '@brandloomia/db';
import {
  type CreateFaqInput,
  type CreateTeamMemberInput,
  type CreateTestimonialInput,
  RichText,
  servicePriceIsValid,
  TeamSocials,
  toPage,
  type UpdateFaqInput,
  type UpdateTeamMemberInput,
  type UpdateTestimonialInput,
  type CreateServiceInput,
  type FaqResponse,
  type ServiceResponse,
  type TeamMemberResponse,
  type TestimonialResponse,
  type UpdateServiceInput,
} from '@brandloomia/shared';
import type { z } from 'zod';
import type { ServiceContext } from '../../lib/context.js';
import { assertMedia, chooseSlug, compact, invalidField, iso, json, NOT_FOUND, nextPosition, reorder, type OrderedDelegate, type Tx } from './helpers.js';

const ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];
const EMPTY_DOC = { type: 'doc' as const, content: [] };
const richOrNull = (v: unknown) => (v === null ? null : RichText.catch(EMPTY_DOC).parse(v));
const jsonOrNull = (v: unknown) => (v === null ? Prisma.DbNull : json(v));
/** `undefined` keys are left out so a PATCH only touches what was sent. */
const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

interface ListArgs { cursor?: string | undefined; limit: number }

async function list<R extends { id: string }, O>(
  find: (args: { orderBy: typeof ORDER; take: number; cursor?: { id: string }; skip?: number }) => Promise<R[]>,
  query: ListArgs,
  map: (r: R) => O,
) {
  const rows = await find({ orderBy: ORDER, take: query.limit + 1, ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}) });
  const page = toPage(rows, query.limit);
  return { items: page.items.map(map), nextCursor: page.nextCursor };
}

async function removeOrdered(ctx: ServiceContext, pick: (tx: Tx) => OrderedDelegate & { deleteMany(a: { where: { id: string } }): Promise<{ count: number }> }, id: string) {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const { count } = await pick(tx).deleteMany({ where: { id } });
    if (count === 0) throw NOT_FOUND();
    await compact(pick(tx));
  });
}

// ─── Services ────────────────────────────────────────────────────────────────

export function serviceResponse(s: Service): ServiceResponse {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    summary: s.summary,
    description: richOrNull(s.description),
    iconKey: s.iconKey,
    imageId: s.imageId,
    priceMinor: s.priceMinor,
    currency: s.currency,
    isPublished: s.isPublished,
    position: s.position,
    createdAt: iso(s.createdAt),
    updatedAt: iso(s.updatedAt),
  };
}

const serviceSlugTaken = (tx: Tx, except?: string) => async (slug: string) =>
  (await tx.service.findFirst({ where: { slug, ...(except ? { id: { not: except } } : {}) }, select: { id: true } })) !== null;

export const listServices = (ctx: ServiceContext, q: ListArgs) => list((a) => ctx.db.service.findMany(a), q, serviceResponse);

export async function getService(ctx: ServiceContext, id: string) {
  const s = await ctx.db.service.findFirst({ where: { id } });
  if (!s) throw NOT_FOUND();
  return serviceResponse(s);
}

export async function createService(ctx: ServiceContext, input: CreateServiceInput) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertMedia(tx, 'imageId', [input.imageId]);
    const s = await tx.service.create({
      data: {
        tenantId: ctx.tenant.id,
        slug: await chooseSlug(serviceSlugTaken(tx), input.slug, input.name),
        name: input.name,
        summary: input.summary,
        description: jsonOrNull(input.description),
        iconKey: input.iconKey,
        imageId: input.imageId,
        priceMinor: input.priceMinor,
        currency: input.currency,
        isPublished: input.isPublished,
        position: await nextPosition(tx.service),
      },
    });
    return serviceResponse(s);
  });
}

export async function updateService(ctx: ServiceContext, id: string, input: UpdateServiceInput) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.service.findFirst({ where: { id } });
    if (!existing) throw NOT_FOUND();
    const priceMinor = input.priceMinor !== undefined ? input.priceMinor : existing.priceMinor;
    const currency = input.currency !== undefined ? input.currency : existing.currency;
    if (!servicePriceIsValid({ priceMinor, currency })) throw invalidField('currency', 'Price and currency go together');
    await assertMedia(tx, 'imageId', [input.imageId]);
    const { slug, description, ...rest } = input;
    const s = await tx.service.update({
      where: { id },
      data: {
        ...defined(rest),
        slug: await chooseSlug(serviceSlugTaken(tx, id), slug, input.name ?? existing.name, existing.slug),
        ...(description !== undefined ? { description: jsonOrNull(description) } : {}),
      },
    });
    return serviceResponse(s);
  });
}

export const deleteService = (ctx: ServiceContext, id: string) => removeOrdered(ctx, (tx) => tx.service, id);

export async function reorderServices(ctx: ServiceContext, ids: string[]) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await reorder(tx.service, ids);
    return (await tx.service.findMany({ orderBy: ORDER })).map(serviceResponse);
  });
}

// ─── Testimonials ────────────────────────────────────────────────────────────

export function testimonialResponse(t: Testimonial): TestimonialResponse {
  return {
    id: t.id,
    authorName: t.authorName,
    authorTitle: t.authorTitle,
    company: t.company,
    quote: t.quote,
    rating: t.rating,
    avatarId: t.avatarId,
    isPublished: t.isPublished,
    position: t.position,
    createdAt: iso(t.createdAt),
    updatedAt: iso(t.updatedAt),
  };
}

export const listTestimonials = (ctx: ServiceContext, q: ListArgs) => list((a) => ctx.db.testimonial.findMany(a), q, testimonialResponse);

export async function getTestimonial(ctx: ServiceContext, id: string) {
  const t = await ctx.db.testimonial.findFirst({ where: { id } });
  if (!t) throw NOT_FOUND();
  return testimonialResponse(t);
}

export async function createTestimonial(ctx: ServiceContext, input: z.infer<typeof CreateTestimonialInput>) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertMedia(tx, 'avatarId', [input.avatarId]);
    const t = await tx.testimonial.create({ data: { ...input, tenantId: ctx.tenant.id, position: await nextPosition(tx.testimonial) } });
    return testimonialResponse(t);
  });
}

export async function updateTestimonial(ctx: ServiceContext, id: string, input: z.infer<typeof UpdateTestimonialInput>) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    if (!(await tx.testimonial.findFirst({ where: { id }, select: { id: true } }))) throw NOT_FOUND();
    await assertMedia(tx, 'avatarId', [input.avatarId]);
    return testimonialResponse(await tx.testimonial.update({ where: { id }, data: defined(input) }));
  });
}

export const deleteTestimonial = (ctx: ServiceContext, id: string) => removeOrdered(ctx, (tx) => tx.testimonial, id);

export async function reorderTestimonials(ctx: ServiceContext, ids: string[]) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await reorder(tx.testimonial, ids);
    return (await tx.testimonial.findMany({ orderBy: ORDER })).map(testimonialResponse);
  });
}

// ─── Team ────────────────────────────────────────────────────────────────────

export function teamResponse(m: TeamMember): TeamMemberResponse {
  return {
    id: m.id,
    name: m.name,
    role: m.role,
    bio: m.bio,
    photoId: m.photoId,
    email: m.email,
    socials: TeamSocials.catch({}).parse(m.socials),
    isPublished: m.isPublished,
    position: m.position,
    createdAt: iso(m.createdAt),
    updatedAt: iso(m.updatedAt),
  };
}

export const listTeamMembers = (ctx: ServiceContext, q: ListArgs) => list((a) => ctx.db.teamMember.findMany(a), q, teamResponse);

export async function getTeamMember(ctx: ServiceContext, id: string) {
  const m = await ctx.db.teamMember.findFirst({ where: { id } });
  if (!m) throw NOT_FOUND();
  return teamResponse(m);
}

export async function createTeamMember(ctx: ServiceContext, input: z.infer<typeof CreateTeamMemberInput>) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertMedia(tx, 'photoId', [input.photoId]);
    const m = await tx.teamMember.create({
      data: { ...input, socials: json(input.socials), tenantId: ctx.tenant.id, position: await nextPosition(tx.teamMember) },
    });
    return teamResponse(m);
  });
}

export async function updateTeamMember(ctx: ServiceContext, id: string, input: z.infer<typeof UpdateTeamMemberInput>) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    if (!(await tx.teamMember.findFirst({ where: { id }, select: { id: true } }))) throw NOT_FOUND();
    await assertMedia(tx, 'photoId', [input.photoId]);
    const { socials, ...rest } = input;
    const m = await tx.teamMember.update({ where: { id }, data: { ...defined(rest), ...(socials !== undefined ? { socials: json(socials) } : {}) } });
    return teamResponse(m);
  });
}

export const deleteTeamMember = (ctx: ServiceContext, id: string) => removeOrdered(ctx, (tx) => tx.teamMember, id);

export async function reorderTeamMembers(ctx: ServiceContext, ids: string[]) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await reorder(tx.teamMember, ids);
    return (await tx.teamMember.findMany({ orderBy: ORDER })).map(teamResponse);
  });
}

// ─── FAQs ────────────────────────────────────────────────────────────────────

export function faqResponse(f: Faq): FaqResponse {
  return {
    id: f.id,
    question: f.question,
    answer: RichText.catch(EMPTY_DOC).parse(f.answer),
    group: f.group,
    isPublished: f.isPublished,
    position: f.position,
    createdAt: iso(f.createdAt),
    updatedAt: iso(f.updatedAt),
  };
}

export const listFaqs = (ctx: ServiceContext, q: ListArgs) => list((a) => ctx.db.faq.findMany(a), q, faqResponse);

export async function getFaq(ctx: ServiceContext, id: string) {
  const f = await ctx.db.faq.findFirst({ where: { id } });
  if (!f) throw NOT_FOUND();
  return faqResponse(f);
}

export async function createFaq(ctx: ServiceContext, input: z.infer<typeof CreateFaqInput>) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const f = await tx.faq.create({ data: { ...input, answer: json(input.answer), tenantId: ctx.tenant.id, position: await nextPosition(tx.faq) } });
    return faqResponse(f);
  });
}

export async function updateFaq(ctx: ServiceContext, id: string, input: z.infer<typeof UpdateFaqInput>) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    if (!(await tx.faq.findFirst({ where: { id }, select: { id: true } }))) throw NOT_FOUND();
    const { answer, ...rest } = input;
    return faqResponse(await tx.faq.update({ where: { id }, data: { ...defined(rest), ...(answer !== undefined ? { answer: json(answer) } : {}) } }));
  });
}

export const deleteFaq = (ctx: ServiceContext, id: string) => removeOrdered(ctx, (tx) => tx.faq, id);

export async function reorderFaqs(ctx: ServiceContext, ids: string[]) {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await reorder(tx.faq, ids);
    return (await tx.faq.findMany({ orderBy: ORDER })).map(faqResponse);
  });
}
