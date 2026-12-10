// Sections (SITE-2, SITE-3): add, edit, hide, reorder, delete. docs/architecture/SITE-BUILDER.md
// `data` is validated against the type's schema on every write; sections that need a plan
// feature (product-grid → ecommerce) can't be added or edited without it, but can still be
// hidden or deleted after a downgrade (PLANS-AND-GATING.md#downgrades-and-expiry).
import { withTenantTransaction } from '@brandloomia/db';
import {
  isSectionType,
  MAX_SECTIONS_PER_PAGE,
  parseSectionData,
  sectionRegistry,
  type CreateSectionInput,
  type SectionResponse,
  type SectionType,
  type UpdateSectionInput,
} from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { assertFeature } from '../../lib/entitlement.js';
import { AppError } from '../../lib/errors.js';
import { assertReferences, invalid, json, lockList, NOT_FOUND, type Tx } from './helpers.js';
import { assertSameSet } from './pages-service.js';

const SECTION_SELECT = { id: true, type: true, position: true, visible: true, data: true, updatedAt: true } as const;

interface SectionRow {
  id: string;
  type: string;
  position: number;
  visible: boolean;
  data: unknown;
  updatedAt: Date;
}

function toSection(s: SectionRow): SectionResponse {
  if (!isSectionType(s.type)) throw new Error(`Unknown section type in database: ${s.type}`);
  return { id: s.id, type: s.type, position: s.position, visible: s.visible, data: s.data, updatedAt: s.updatedAt.toISOString() };
}

async function validData(tx: Tx, ctx: ServiceContext, type: SectionType, data: unknown): Promise<unknown> {
  const feature = sectionRegistry[type].requiresFeature;
  if (feature) await assertFeature(ctx.entitlement, feature);
  const parsed = parseSectionData(type, data);
  if (!parsed.success) throw invalid(parsed.error, 'data', 'This section has invalid content');
  await assertReferences(tx, parsed.data, 'data');
  return parsed.data;
}

export async function createSection(ctx: ServiceContext, pageId: string, input: CreateSectionInput): Promise<SectionResponse> {
  const section = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const page = await tx.page.findFirst({ where: { id: pageId }, select: { id: true } });
    if (!page) throw NOT_FOUND();
    await lockList(tx, `sections:${pageId}`);

    const data = await validData(tx, ctx, input.type, input.data ?? sectionRegistry[input.type].defaults);
    const count = await tx.section.count({ where: { pageId } });
    if (count >= MAX_SECTIONS_PER_PAGE) {
      throw new AppError('BUSINESS_RULE', `A page can have at most ${MAX_SECTIONS_PER_PAGE} sections`);
    }
    const position = Math.min(input.position ?? count, count);
    await tx.section.updateMany({ where: { pageId, position: { gte: position } }, data: { position: { increment: 1 } } });
    return tx.section.create({
      data: { tenantId: ctx.tenant.id, pageId, type: input.type, position, visible: input.visible, data: json(data) },
      select: SECTION_SELECT,
    });
  });
  return toSection(section);
}

export async function updateSection(ctx: ServiceContext, sectionId: string, input: UpdateSectionInput): Promise<SectionResponse> {
  const section = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const existing = await tx.section.findFirst({ where: { id: sectionId }, select: { id: true, type: true } });
    if (!existing || !isSectionType(existing.type)) throw NOT_FOUND();
    const data = input.data !== undefined ? await validData(tx, ctx, existing.type, input.data) : undefined;
    return tx.section.update({
      where: { id: sectionId },
      data: {
        ...(data !== undefined ? { data: json(data) } : {}),
        ...(input.visible !== undefined ? { visible: input.visible } : {}),
      },
      select: SECTION_SELECT,
    });
  });
  return toSection(section);
}

export async function deleteSection(ctx: ServiceContext, sectionId: string): Promise<void> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const section = await tx.section.findFirst({ where: { id: sectionId }, select: { pageId: true, position: true } });
    if (!section) throw NOT_FOUND();
    await lockList(tx, `sections:${section.pageId}`);
    await tx.section.delete({ where: { id: sectionId } });
    await tx.section.updateMany({
      where: { pageId: section.pageId, position: { gt: section.position } },
      data: { position: { decrement: 1 } },
    });
  });
}

/** `ids` must be every section of the page, each once, in the new order. */
export async function reorderSections(ctx: ServiceContext, pageId: string, ids: string[]): Promise<SectionResponse[]> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const page = await tx.page.findFirst({ where: { id: pageId }, select: { id: true } });
    if (!page) throw NOT_FOUND();
    await lockList(tx, `sections:${pageId}`);
    const current = await tx.section.findMany({ where: { pageId }, select: { id: true } });
    assertSameSet(current.map((s) => s.id), ids);
    for (const [position, id] of ids.entries()) await tx.section.update({ where: { id }, data: { position } });
    const sections = await tx.section.findMany({ where: { pageId }, orderBy: { position: 'asc' }, select: SECTION_SELECT });
    return sections.map(toSection);
  });
}
