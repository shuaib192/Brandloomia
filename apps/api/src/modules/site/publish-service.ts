// Publishing (SITE-8, SITE-9). docs/architecture/SITE-BUILDER.md#draft-vs-live
//
// Rule (decided 2026-12-10): the live site changes only here. Publish validates the draft,
// freezes it into Site.liveSnapshot (with image URLs resolved), keeps a SiteVersion, and only
// then asks the web app to revalidate. Edits elsewhere never revalidate.
import { withTenantTransaction } from '@brandloomia/db';
import {
  collectReferences,
  LiveSnapshot,
  parseSectionData,
  SITE_VERSIONS_KEPT,
  SiteSettings,
  SiteTheme,
  SNAPSHOT_VERSION,
  TemplateKey,
  type LiveContent,
  type LivePage,
  type PublishProblem,
  type PublishResponse,
} from '@brandloomia/shared';
import { writeAuditLog } from '../../lib/audit.js';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { resolveLiveMedia } from '../../lib/live-media.js';
import { enqueue } from '../../lib/queue.js';
import type { ObjectStorage } from '../../lib/storage.js';
import { toCategoryResponse } from '../content/categories-service.js';
import { faqResponse, serviceResponse, teamResponse, testimonialResponse } from '../content/collections-service.js';
import { toPortfolioResponse, withImages } from '../content/portfolio-service.js';
import { json, NOT_FOUND, type Tx } from './helpers.js';
import { ITEM_QUERY, toTree } from './menus-service.js';
import { toPageSummary } from './pages-service.js';

const ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];
const PUBLISHED = { isPublished: true };

export interface BuiltSnapshot {
  snapshot: LiveSnapshot;
  problems: PublishProblem[];
}

/**
 * The site as it would go live. `preview` also includes unpublished pages (so the editor can
 * preview them) and never fails on problems; publish refuses to go ahead if there are any.
 */
export async function buildSnapshot(tx: Tx, storage: ObjectStorage | null, mode: 'publish' | 'preview'): Promise<BuiltSnapshot> {
  const problems: PublishProblem[] = [];
  const site = await tx.site.findFirst({ select: { templateKey: true, theme: true, settings: true, tenant: { select: { name: true } } } });
  if (!site) throw NOT_FOUND();
  const theme = SiteTheme.catch(SiteTheme.parse({})).parse(site.theme ?? {});
  const stored = SiteSettings.catch(SiteSettings.parse({})).parse(site.settings ?? {});
  // Frozen into the snapshot, so a rename in the draft can't show on the live site before publish.
  const settings = { ...stored, name: stored.name ?? site.tenant.name };

  const pageRows = await tx.page.findMany({
    where: mode === 'publish' ? PUBLISHED : {},
    orderBy: ORDER,
    select: {
      id: true,
      slug: true,
      title: true,
      position: true,
      isPublished: true,
      seo: true,
      updatedAt: true,
      sections: { where: { visible: true }, orderBy: ORDER, select: { id: true, type: true, data: true } },
    },
  });
  if (!pageRows.some((p) => p.slug === '' && p.isPublished)) {
    problems.push({ where: {}, message: 'Your site needs a published home page' });
  }

  const pages: LivePage[] = pageRows.map((p) => {
    const summary = toPageSummary(p);
    const sections: LivePage['sections'] = [];
    for (const s of p.sections) {
      const type = s.type as LivePage['sections'][number]['type'];
      const parsed = parseSectionData(type, s.data);
      if (parsed.success) sections.push({ id: s.id, type, data: parsed.data });
      else problems.push({ where: { pageId: p.id, sectionId: s.id }, message: 'This section has invalid content; open it and save it again' });
    }
    return { id: p.id, slug: p.slug, title: p.title, seo: summary.seo, sections };
  });

  const menuRows = await tx.menu.findMany({ select: { key: true, name: true, items: ITEM_QUERY } });
  const menus = (['header', 'footer'] as const).map((key) => {
    const m = menuRows.find((r) => r.key === key);
    return { key, name: m?.name ?? (key === 'header' ? 'Header' : 'Footer'), items: m ? toTree(m.items) : [] };
  });

  const content: LiveContent = {
    postCategories: (await tx.postCategory.findMany({ orderBy: ORDER })).map(toCategoryResponse),
    portfolioCategories: (await tx.portfolioCategory.findMany({ orderBy: ORDER })).map(toCategoryResponse),
    portfolio: (await tx.portfolioItem.findMany({ where: PUBLISHED, orderBy: ORDER, include: withImages })).map(toPortfolioResponse),
    services: (await tx.service.findMany({ where: PUBLISHED, orderBy: ORDER })).map(serviceResponse),
    testimonials: (await tx.testimonial.findMany({ where: PUBLISHED, orderBy: ORDER })).map(testimonialResponse),
    team: (await tx.teamMember.findMany({ where: PUBLISHED, orderBy: ORDER })).map(teamResponse),
    faqs: (await tx.faq.findMany({ where: PUBLISHED, orderBy: ORDER })).map(faqResponse),
  };

  // Links must point at pages that will be live (in preview too, which also shows unpublished pages).
  const livePageIds = new Set(pageRows.filter((p) => p.isPublished).map((p) => p.id));
  for (const page of pages) {
    for (const s of page.sections) {
      for (const pageId of collectReferences(s.data).pageIds) {
        if (!livePageIds.has(pageId)) problems.push({ where: { pageId: page.id, sectionId: s.id }, message: "A link here goes to a page that isn't published" });
      }
    }
  }
  for (const menu of menus) {
    for (const pageId of collectReferences(menu.items).pageIds) {
      if (!livePageIds.has(pageId)) problems.push({ where: { menu: menu.key }, message: "A menu link goes to a page that isn't published" });
    }
  }

  // Every image anything live refers to, with where it's used (for problem messages).
  const usedAt = new Map<string, PublishProblem['where']>();
  const use = (id: string | null | undefined, where: PublishProblem['where']) => {
    if (id && !usedAt.has(id)) usedAt.set(id, where);
  };
  use(theme.logo?.mediaId, { field: 'theme.logo' });
  use(theme.faviconMediaId, { field: 'theme.faviconMediaId' });
  for (const page of pages) {
    use(page.seo.ogImageMediaId, { pageId: page.id, field: 'seo.ogImageMediaId' });
    for (const s of page.sections) for (const id of collectReferences(s.data).mediaIds) use(id, { pageId: page.id, sectionId: s.id });
  }
  for (const item of content.portfolio) {
    use(item.coverImageId, { field: `portfolio:${item.id}` });
    for (const id of item.imageIds) use(id, { field: `portfolio:${item.id}` });
  }
  for (const s of content.services) use(s.imageId, { field: `service:${s.id}` });
  for (const t of content.testimonials) use(t.avatarId, { field: `testimonial:${t.id}` });
  for (const m of content.team) use(m.photoId, { field: `team:${m.id}` });

  const { media, problems: mediaProblems } = await resolveLiveMedia(tx, storage, usedAt.keys());
  for (const p of mediaProblems) problems.push({ where: usedAt.get(p.mediaId) ?? {}, message: p.message });

  const snapshot: LiveSnapshot = {
    version: SNAPSHOT_VERSION,
    templateKey: TemplateKey.catch('classic').parse(site.templateKey),
    theme,
    settings,
    menus,
    pages,
    content,
    media,
  };
  return { snapshot, problems };
}

/** Ask the web app to drop its cached pages, after the transaction committed. A failure is
 *  logged, not thrown: the publish itself succeeded and the job retries on its own. */
async function revalidate(ctx: Pick<ServiceContext, 'log'>, payload: { tenantId: string; postId?: string; productIds?: string[] }): Promise<void> {
  try {
    await enqueue('site.revalidate', payload);
  } catch (err) {
    ctx.log.error({ err, tenantId: payload.tenantId }, 'could not enqueue site.revalidate');
  }
}
export { revalidate as enqueueRevalidate };

export async function publishSite(ctx: ServiceContext, storage: ObjectStorage | null, note: string | null): Promise<PublishResponse> {
  const result = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    // One publish at a time per site; a second waits and then publishes the newer draft.
    const [site] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Site" WHERE "tenantId" = ${ctx.tenant.id}::uuid FOR UPDATE`;
    if (!site) throw NOT_FOUND();
    const { snapshot, problems } = await buildSnapshot(tx, storage, 'publish');
    if (problems.length > 0) {
      throw new AppError('BUSINESS_RULE', 'Fix these before publishing', { problems });
    }
    const stored = LiveSnapshot.parse(snapshot);
    const publishedAt = new Date();
    await tx.site.update({ where: { id: site.id }, data: { liveSnapshot: json(stored), status: 'published', publishedAt } });
    const version = await tx.siteVersion.create({
      data: { tenantId: ctx.tenant.id, siteId: site.id, snapshot: json(stored), publishedById: ctx.user?.id ?? null, note },
      select: { id: true },
    });
    const old = await tx.siteVersion.findMany({ where: { siteId: site.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: SITE_VERSIONS_KEPT, select: { id: true } });
    if (old.length > 0) await tx.siteVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
    await writeAuditLog(
      {
        action: 'site.published',
        actorType: 'user',
        actorId: ctx.user?.id ?? null,
        tenantId: ctx.tenant.id,
        targetType: 'site',
        targetId: site.id,
        metadata: { versionId: version.id, pages: stored.pages.length },
        ip: ctx.ip,
      },
      tx,
    );
    return { status: 'published' as const, publishedAt: publishedAt.toISOString(), versionId: version.id };
  });
  await revalidate(ctx, { tenantId: ctx.tenant.id });
  return result;
}

export async function unpublishSite(ctx: ServiceContext): Promise<PublishResponse> {
  const result = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const site = await tx.site.findFirst({ select: { id: true, status: true, publishedAt: true } });
    if (!site) throw NOT_FOUND();
    if (site.status !== 'published') throw new AppError('CONFLICT', "The site isn't published");
    await tx.site.update({ where: { id: site.id }, data: { status: 'unpublished' } });
    await writeAuditLog(
      { action: 'site.unpublished', actorType: 'user', actorId: ctx.user?.id ?? null, tenantId: ctx.tenant.id, targetType: 'site', targetId: site.id, ip: ctx.ip },
      tx,
    );
    return { status: 'unpublished' as const, publishedAt: site.publishedAt?.toISOString() ?? null, versionId: null };
  });
  await revalidate(ctx, { tenantId: ctx.tenant.id });
  return result;
}

/** SITE-8: the draft in the live shape, plus anything that would stop it publishing. */
export async function previewSite(ctx: ServiceContext, storage: ObjectStorage | null): Promise<BuiltSnapshot> {
  return withTenantTransaction(ctx.tenant.id, (tx) => buildSnapshot(tx, storage, 'preview'));
}

export async function listVersions(ctx: ServiceContext) {
  const rows = await ctx.db.siteVersion.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: SITE_VERSIONS_KEPT,
    select: { id: true, publishedById: true, note: true, createdAt: true },
  });
  return { items: rows.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() })) };
}
