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
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { countUsage } from '../../lib/plan-limits.js';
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

function toSiteResponse(site: SiteRow, onboardingCompletedAt: Date | null): SiteResponse {
  return {
    id: site.id,
    templateKey: TemplateKey.catch('classic').parse(site.templateKey),
    status: site.status,
    // Stored JSON was validated on write; parsing fills defaults for keys added since.
    theme: SiteTheme.catch(SiteTheme.parse({})).parse(site.theme ?? {}),
    settings: SiteSettings.catch(SiteSettings.parse({})).parse(site.settings ?? {}),
    publishedAt: site.publishedAt?.toISOString() ?? null,
    onboardingCompleted: onboardingCompletedAt !== null,
    updatedAt: site.updatedAt.toISOString(),
  };
}

async function onboardingCompletedAt(tenantId: string): Promise<Date | null> {
  const tenant = await getPrisma().tenant.findUnique({ where: { id: tenantId }, select: { onboardingCompletedAt: true } });
  return tenant?.onboardingCompletedAt ?? null;
}

export async function getSite(ctx: ServiceContext): Promise<SiteResponse> {
  const site = await ctx.db.site.findFirst({ select: SITE_SELECT });
  if (!site) throw NOT_FOUND();
  return toSiteResponse(site, await onboardingCompletedAt(ctx.tenant.id));
}

/** SITE-1/SITE-4. Switching template keeps every page and section: only rendering changes. */
export async function updateSite(ctx: ServiceContext, input: UpdateSiteInput): Promise<SiteResponse> {
  const site = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.site.findFirst({ select: { id: true } });
    if (!existing) throw NOT_FOUND();
    if (input.theme) await assertReferences(tx, themeRefs(input.theme), 'theme');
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
  return toSiteResponse(site, await onboardingCompletedAt(ctx.tenant.id));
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
    return updated;
  });
  return toSiteResponse(site, new Date());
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
