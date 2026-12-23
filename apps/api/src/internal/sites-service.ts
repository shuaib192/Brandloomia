// What a tenant's public site reads (OVERVIEW.md#1-visitor-opens-a-tenant-site): only the
// published state, never the draft. The plan is applied at read time, so a downgrade or
// upgrade takes effect without a republish (PLANS-AND-GATING.md#downgrades-and-expiry).
import { forTenant } from '@brandloomia/db';
import {
  LivePost,
  LivePostSummary,
  LiveSnapshot,
  sectionRegistry,
  toPage,
  type Entitlement,
  type PublicHostResponse,
  type PublicSiteResponse,
} from '@brandloomia/shared';
import type { FastifyBaseLogger } from 'fastify';
import { getEntitlement } from '../lib/entitlement.js';
import { AppError } from '../lib/errors.js';
import { classifyHost } from '../lib/hosts.js';
import { movedSlug, resolveTenantByHost, type ResolvedTenant } from '../lib/tenant-resolver.js';

const NOT_FOUND = () => new AppError('NOT_FOUND', 'Not found');

interface LiveSite {
  tenant: ResolvedTenant;
  entitlement: Entitlement;
  response: PublicSiteResponse;
}

/** Sections whose plan feature is gone are hidden (and come back on re-upgrade). */
function forPlan(snapshot: LiveSnapshot, entitlement: Entitlement): LiveSnapshot {
  return {
    ...snapshot,
    pages: snapshot.pages.map((p) => ({
      ...p,
      sections: p.sections.filter((s) => {
        const feature = sectionRegistry[s.type].requiresFeature;
        return !feature || entitlement.features[feature];
      }),
    })),
  };
}

async function loadLiveSite(rootDomain: string, host: string, log: FastifyBaseLogger): Promise<LiveSite> {
  // Unknown, unverified or inactive host: 404 without saying why (MULTI-TENANCY.md).
  const tenant = await resolveTenantByHost(classifyHost(host, rootDomain));
  if (!tenant) throw NOT_FOUND();
  const publicTenant = { id: tenant.id, name: tenant.name, slug: tenant.slug, currency: tenant.currency, defaultLocale: tenant.defaultLocale };
  const entitlement = await getEntitlement(tenant.id);
  if (entitlement.status === 'none') return { tenant, entitlement, response: { state: 'unavailable', tenant: publicTenant } };

  const site = await forTenant(tenant.id).site.findFirst({ select: { status: true, liveSnapshot: true, publishedAt: true } });
  if (!site || site.status !== 'published' || !site.liveSnapshot || !site.publishedAt) {
    return { tenant, entitlement, response: { state: 'coming-soon', tenant: publicTenant } };
  }
  const parsed = LiveSnapshot.safeParse(site.liveSnapshot);
  if (!parsed.success) {
    // A snapshot from an older shape: show "coming soon" rather than a broken page until republished.
    log.error({ tenantId: tenant.id }, 'live snapshot does not match LiveSnapshot');
    return { tenant, entitlement, response: { state: 'coming-soon', tenant: publicTenant } };
  }
  return {
    tenant,
    entitlement,
    response: {
      state: 'live',
      tenant: publicTenant,
      site: forPlan(parsed.data, entitlement),
      publishedAt: site.publishedAt.toISOString(),
      showBranding: !entitlement.features.removeBranding,
      features: { blog: entitlement.features.blog, ecommerce: entitlement.features.ecommerce },
    },
  };
}

/** TEN-3: where a renamed address went, or null if a business is at this one. Neither: 404. */
export async function resolveHost(rootDomain: string, host: string): Promise<PublicHostResponse> {
  const info = classifyHost(host, rootDomain);
  if (await resolveTenantByHost(info)) return { movedTo: null };
  const slug = await movedSlug(info);
  if (!slug) throw NOT_FOUND();
  return { movedTo: `${slug}.${rootDomain}` };
}

export async function resolveSite(rootDomain: string, host: string, log: FastifyBaseLogger): Promise<PublicSiteResponse> {
  const { movedTo } = await resolveHost(rootDomain, host);
  if (movedTo) return { state: 'moved', host: movedTo };
  return (await loadLiveSite(rootDomain, host, log)).response;
}

/** The blog is there only while the site is live and the plan has `blog`. */
async function liveBlog(rootDomain: string, host: string, log: FastifyBaseLogger) {
  const site = await loadLiveSite(rootDomain, host, log);
  if (site.response.state !== 'live' || !site.entitlement.features.blog) throw NOT_FOUND();
  return { tenantId: site.tenant.id, snapshot: site.response.site };
}

export async function listLivePosts(
  rootDomain: string,
  query: { host: string; cursor?: string | undefined; limit: number; category?: string | undefined },
  log: FastifyBaseLogger,
): Promise<{ items: LivePostSummary[]; nextCursor: string | null }> {
  const { tenantId, snapshot } = await liveBlog(rootDomain, query.host, log);
  let categoryId: string | undefined;
  if (query.category) {
    // Categories as published with the site, not as currently edited.
    categoryId = snapshot.content.postCategories.find((c) => c.slug === query.category)?.id;
    if (!categoryId) throw NOT_FOUND();
  }
  const rows = await forTenant(tenantId).post.findMany({
    where: { liveSlug: { not: null }, deletedAt: null, ...(categoryId ? { live: { path: ['categoryId'], equals: categoryId } } : {}) },
    // publishedAt is the first publish, which is also live.publishedAt.
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    select: { id: true, live: true },
  });
  const page = toPage(rows, query.limit);
  const items = page.items.flatMap((r) => {
    const live = LivePost.safeParse(r.live);
    if (!live.success) return [];
    return [LivePostSummary.parse(live.data)];
  });
  return { items, nextCursor: page.nextCursor };
}

export async function getLivePost(rootDomain: string, host: string, slug: string, log: FastifyBaseLogger): Promise<LivePost> {
  const { tenantId } = await liveBlog(rootDomain, host, log);
  const row = await forTenant(tenantId).post.findFirst({ where: { liveSlug: slug, deletedAt: null }, select: { live: true } });
  const live = row ? LivePost.safeParse(row.live) : null;
  if (!live?.success) throw NOT_FOUND();
  return live.data;
}
