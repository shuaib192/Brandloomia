// Pages (SITE-3, SITE-5, SITE-6). docs/architecture/SITE-BUILDER.md
// Creating a page is plan-limited (`pages`, PLANS-AND-GATING.md); the check and the insert share
// one transaction. The home page has slug "" and can't be renamed or deleted.
import { withTenantTransaction } from '@brandloomia/db';
import {
  PageSeo,
  SectionType,
  toPage,
  type CreatePageInput,
  type ListQuery,
  type PageDetail,
  type PageSummary,
  type UpdatePageInput,
} from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { assertWithinLimit } from '../../lib/plan-limits.js';
import { assertReferences, freeSlug, json, lockList, NOT_FOUND, siteId, slugify, type Tx } from './helpers.js';

const PAGE_SELECT = {
  id: true,
  slug: true,
  title: true,
  position: true,
  isPublished: true,
  seo: true,
  updatedAt: true,
} as const;

interface PageRow {
  id: string;
  slug: string;
  title: string;
  position: number;
  isPublished: boolean;
  seo: unknown;
  updatedAt: Date;
}

export function toPageSummary(p: PageRow): PageSummary {
  return {
    id: p.id,
    slug: p.slug,
    isHome: p.slug === '',
    title: p.title,
    position: p.position,
    isPublished: p.isPublished,
    seo: PageSeo.catch({ noindex: false }).parse(p.seo ?? {}),
    updatedAt: p.updatedAt.toISOString(),
  };
}

const slugTaken = () =>
  new AppError('CONFLICT', 'Another page already uses this address', { fieldErrors: { slug: ['Another page already uses this address'] } });

export async function listPages(ctx: ServiceContext, query: ListQuery): Promise<{ items: PageSummary[]; nextCursor: string | null }> {
  const rows = await ctx.db.page.findMany({
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    select: PAGE_SELECT,
  });
  const page = toPage(rows, query.limit);
  return { items: page.items.map(toPageSummary), nextCursor: page.nextCursor };
}

export async function getPage(ctx: ServiceContext, pageId: string): Promise<PageDetail> {
  const page = await ctx.db.page.findFirst({
    where: { id: pageId },
    select: {
      ...PAGE_SELECT,
      sections: {
        orderBy: { position: 'asc' },
        select: { id: true, type: true, position: true, visible: true, data: true, updatedAt: true },
      },
    },
  });
  if (!page) throw NOT_FOUND();
  return {
    ...toPageSummary(page),
    sections: page.sections.map((s) => ({
      id: s.id,
      type: SectionType.parse(s.type),
      position: s.position,
      visible: s.visible,
      data: s.data,
      updatedAt: s.updatedAt.toISOString(),
    })),
  };
}

export async function createPage(ctx: ServiceContext, input: CreatePageInput): Promise<PageSummary> {
  const page = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertWithinLimit(tx, ctx, 'pages');
    const site = await siteId(tx);
    await lockList(tx, `pages:${site}`);
    await assertReferences(tx, ogImageRef(input.seo), 'seo');

    let slug: string;
    if (input.isHome) {
      if (input.slug) throw new AppError('VALIDATION_FAILED', 'The home page has no address', { fieldErrors: { slug: ['Leave empty for the home page'] } });
      if (await tx.page.findFirst({ where: { siteId: site, slug: '' }, select: { id: true } })) {
        throw new AppError('CONFLICT', 'This site already has a home page');
      }
      slug = '';
    } else if (input.slug) {
      if (await tx.page.findFirst({ where: { siteId: site, slug: input.slug }, select: { id: true } })) throw slugTaken();
      slug = input.slug;
    } else {
      slug = await freeSlug(tx, site, slugify(input.title));
    }

    return tx.page.create({
      data: {
        tenantId: ctx.tenant.id,
        siteId: site,
        slug,
        title: input.title,
        seo: json(input.seo),
        isPublished: input.isPublished,
        position: await tx.page.count({ where: { siteId: site } }),
      },
      select: PAGE_SELECT,
    });
  });
  return toPageSummary(page);
}

export async function updatePage(ctx: ServiceContext, pageId: string, input: UpdatePageInput): Promise<PageSummary> {
  const page = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.page.findFirst({ where: { id: pageId }, select: { id: true, siteId: true, slug: true } });
    if (!existing) throw NOT_FOUND();
    if (input.slug !== undefined && input.slug !== existing.slug) {
      if (existing.slug === '') throw new AppError('BUSINESS_RULE', "The home page's address can't change");
      const clash = await tx.page.findFirst({ where: { siteId: existing.siteId, slug: input.slug }, select: { id: true } });
      if (clash) throw slugTaken();
    }
    if (input.seo) await assertReferences(tx, ogImageRef(input.seo), 'seo');
    return tx.page.update({
      where: { id: pageId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.seo !== undefined ? { seo: json(input.seo) } : {}),
        ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
      },
      select: PAGE_SELECT,
    });
  });
  return toPageSummary(page);
}

/** Deletes the page, its sections, and menu links to it. Other sections' links to it dangle
 *  and are dropped at render time (links store ids). */
export async function deletePage(ctx: ServiceContext, pageId: string): Promise<void> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const page = await tx.page.findFirst({ where: { id: pageId }, select: { id: true, siteId: true, slug: true } });
    if (!page) throw NOT_FOUND();
    if (page.slug === '') throw new AppError('BUSINESS_RULE', "The home page can't be deleted");
    await lockList(tx, `pages:${page.siteId}`);
    await tx.menuItem.deleteMany({ where: { link: { path: ['pageId'], equals: pageId } } });
    await tx.page.delete({ where: { id: pageId } });
    await compactPositions(tx, page.siteId);
  });
}

/** SITE-3/6: `ids` must be every page of the site, each once, in the new order. */
export async function reorderPages(ctx: ServiceContext, ids: string[]): Promise<PageSummary[]> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const site = await siteId(tx);
    await lockList(tx, `pages:${site}`);
    const current = await tx.page.findMany({ where: { siteId: site }, select: { id: true } });
    assertSameSet(current.map((p) => p.id), ids);
    for (const [position, id] of ids.entries()) await tx.page.update({ where: { id }, data: { position } });
    const pages = await tx.page.findMany({ where: { siteId: site }, orderBy: { position: 'asc' }, select: PAGE_SELECT });
    return pages.map(toPageSummary);
  });
}

async function compactPositions(tx: Tx, site: string): Promise<void> {
  const pages = await tx.page.findMany({ where: { siteId: site }, orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { id: true, position: true } });
  for (const [position, p] of pages.entries()) {
    if (p.position !== position) await tx.page.update({ where: { id: p.id }, data: { position } });
  }
}

export function assertSameSet(current: string[], ids: string[]): void {
  const have = new Set(current);
  if (ids.length !== have.size || ids.some((id) => !have.has(id))) {
    throw new AppError('VALIDATION_FAILED', 'Send every item exactly once', { fieldErrors: { ids: ['Send every item exactly once'] } });
  }
}

function ogImageRef(seo: PageSeo) {
  return seo.ogImageMediaId ? { mediaId: seo.ogImageMediaId } : undefined;
}
