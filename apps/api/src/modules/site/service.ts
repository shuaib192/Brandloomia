// Site, theme, template and onboarding (SITE-1, SITE-4, TEN-2). docs/architecture/SITE-BUILDER.md
// Editing changes the draft only; publishing (SITE-9) builds the live snapshot.
import { getPrisma, withTenantTransaction } from '@brandloomia/db';
import {
  parseSectionData,
  SECTION_TYPES,
  sectionRegistry,
  SiteSettings,
  SiteTheme,
  starterPages,
  TemplateKey,
  type OnboardingInput,
  type SiteResponse,
  type UpdateSiteInput,
} from '@brandloomia/shared';
import { z } from 'zod';
import { writeAuditLog } from '../../lib/audit.js';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { countUsage } from '../../lib/plan-limits.js';
import { invalidateHostCache } from '../../lib/tenant-resolver.js';
import { assertReferences, json, NOT_FOUND, type Tx } from './helpers.js';

const SITE_SELECT = {
  id: true,
  templateKey: true,
  status: true,
  theme: true,
  settings: true,
  publishedAt: true,
  updatedAt: true,
} as const;

interface SiteRow {
  id: string;
  templateKey: string;
  status: SiteResponse['status'];
  theme: unknown;
  settings: unknown;
  publishedAt: Date | null;
  updatedAt: Date;
}

interface TenantFacts {
  name: string;
  onboardingCompletedAt: Date | null;
}

function toSiteResponse(site: SiteRow, tenant: TenantFacts): SiteResponse {
  const settings = SiteSettings.catch(SiteSettings.parse({})).parse(site.settings ?? {});
  return {
    id: site.id,
    templateKey: TemplateKey.catch('classic').parse(site.templateKey),
    status: site.status,
    // Stored JSON was validated on write; parsing fills defaults for keys added since.
    theme: SiteTheme.catch(SiteTheme.parse({})).parse(site.theme ?? {}),
    // Always filled in, so clients never need the signup name as a fallback.
    settings: { ...settings, name: settings.name ?? tenant.name },
    publishedAt: site.publishedAt?.toISOString() ?? null,
    onboardingCompleted: tenant.onboardingCompletedAt !== null,
    updatedAt: site.updatedAt.toISOString(),
  };
}

async function tenantFacts(tenantId: string): Promise<TenantFacts> {
  return getPrisma().tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true, onboardingCompletedAt: true } });
}

export async function getSite(ctx: ServiceContext): Promise<SiteResponse> {
  const site = await ctx.db.site.findFirst({ select: SITE_SELECT });
  if (!site) throw NOT_FOUND();
  return toSiteResponse(site, await tenantFacts(ctx.tenant.id));
}

/**
 * SITE-1/SITE-4. Switching template keeps every page and section: only rendering changes.
 * A new website name also becomes the business name, so emails, invitations, the dashboard and
 * the "coming soon" page follow it. The live site keeps its old name until the next publish.
 */
export async function updateSite(ctx: ServiceContext, input: UpdateSiteInput): Promise<SiteResponse> {
  const name = input.settings?.name;
  let renamed = false;
  const site = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.site.findFirst({ select: { id: true } });
    if (!existing) throw NOT_FOUND();
    if (input.theme) await assertReferences(tx, themeRefs(input.theme), 'theme');
    if (name) {
      const { count } = await tx.tenant.updateMany({ where: { id: ctx.tenant.id, name: { not: name } }, data: { name } });
      renamed = count > 0;
      if (renamed) {
        await writeAuditLog(
          { action: 'tenant.renamed', actorType: 'user', actorId: ctx.user?.id ?? null, tenantId: ctx.tenant.id, targetType: 'Tenant', targetId: ctx.tenant.id },
          tx,
        );
      }
    }
    return tx.site.update({
      where: { id: existing.id },
      data: {
        ...(input.templateKey ? { templateKey: input.templateKey } : {}),
        ...(input.theme ? { theme: json(input.theme) } : {}),
        ...(input.settings ? { settings: json(input.settings) } : {}),
      },
      select: SITE_SELECT,
    });
  });
  if (renamed) invalidateHostCache();
  return toSiteResponse(site, await tenantFacts(ctx.tenant.id));
}

/** The favicon is a bare media id; give it the `mediaId` key assertReferences looks for. */
function themeRefs(theme: SiteTheme) {
  return { logo: theme.logo, favicon: theme.faviconMediaId ? { mediaId: theme.faviconMediaId } : undefined };
}

/**
 * TEN-2: the onboarding wizard's last step. Sets the template and brand, and — if the site has
 * no pages yet — creates the template's starter pages. Plan limits and features apply: pages
 * beyond the `pages` limit and sections the plan lacks are left out. Once per tenant.
 */
export async function completeOnboarding(ctx: ServiceContext, input: OnboardingInput): Promise<SiteResponse> {
  const site = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    // Row lock on the tenant makes a double-submit wait, then see onboarding is done.
    const [tenant] = await tx.$queryRaw<{ onboardingCompletedAt: Date | null; name: string }[]>`
      SELECT "onboardingCompletedAt", name FROM "Tenant" WHERE id = ${ctx.tenant.id}::uuid FOR UPDATE`;
    if (!tenant) throw NOT_FOUND();
    if (tenant.onboardingCompletedAt) throw new AppError('CONFLICT', 'Onboarding is already complete');

    const existing = await tx.site.findFirst({ select: { id: true, theme: true } });
    if (!existing) throw NOT_FOUND();
    const theme = SiteTheme.parse({
      ...SiteTheme.catch(SiteTheme.parse({})).parse(existing.theme ?? {}),
      ...(input.primaryColor ? { primaryColor: input.primaryColor } : {}),
      ...(input.logo ? { logo: input.logo } : {}),
    });
    await assertReferences(tx, themeRefs(theme), 'logo');

    const updated = await tx.site.update({
      where: { id: existing.id },
      data: { templateKey: input.templateKey, theme: json(theme) },
      select: SITE_SELECT,
    });
    if ((await tx.page.count()) === 0) await createStarterPages(tx, ctx, existing.id, input.templateKey, tenant.name);
    await tx.tenant.update({ where: { id: ctx.tenant.id }, data: { onboardingCompletedAt: new Date() } });
    return { updated, tenant: { name: tenant.name, onboardingCompletedAt: new Date() } };
  });
  return toSiteResponse(site.updated, site.tenant);
}

async function createStarterPages(tx: Tx, ctx: ServiceContext, site: string, template: TemplateKey, businessName: string) {
  const max = ctx.entitlement.limits.pages;
  const room = max === null ? Infinity : Math.max(0, max - (await countUsage(tx, ctx.tenant, 'pages')));
  const pages = starterPages(template, businessName).slice(0, room);
  for (const [position, page] of pages.entries()) {
    const sections = page.sections.filter((s) => {
      const feature = sectionRegistry[s.type].requiresFeature;
      return !feature || ctx.entitlement.features[feature];
    });
    await tx.page.create({
      data: {
        tenantId: ctx.tenant.id,
        siteId: site,
        slug: page.slug,
        title: page.title,
        position,
        seo: json({ noindex: false }),
        sections: {
          create: sections.map((s, i) => ({
            tenantId: ctx.tenant.id,
            type: s.type,
            position: i,
            data: json(parseSectionData(s.type, s.data).data),
          })),
        },
      },
    });
  }
}

/** The section library for the editor: defaults, JSON Schema and whether the plan allows it. */
export function listSectionTypes(ctx: ServiceContext) {
  return SECTION_TYPES.map((type) => {
    const def = sectionRegistry[type];
    const schema: z.ZodType = def.schema;
    return {
      type,
      label: def.label,
      description: def.description,
      requiresFeature: def.requiresFeature ?? null,
      available: !def.requiresFeature || ctx.entitlement.features[def.requiresFeature],
      defaults: def.defaults,
      jsonSchema: z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }),
    };
  });
}
