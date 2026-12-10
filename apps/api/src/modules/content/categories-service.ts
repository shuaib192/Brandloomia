// Blog and portfolio categories: same shape, separate tables. Deleting one leaves its
// posts/items uncategorised (FK SetNull).
import { withTenantTransaction } from '@brandloomia/db';
import type { CategoryInput, CategoryResponse, UpdateCategoryInput } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { chooseSlug, compact, invalidField, iso, NOT_FOUND, nextPosition, reorder, type OrderedDelegate, type Tx } from './helpers.js';

export type CategoryKind = 'post' | 'portfolio';

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  position: number;
  createdAt: Date;
  updatedAt: Date;
  description?: string | null;
}

/** The two tables differ only in that portfolio categories have no description. */
function table(tx: Tx, kind: CategoryKind) {
  const t = kind === 'post' ? tx.postCategory : tx.portfolioCategory;
  return t as unknown as OrderedDelegate & {
    findFirst(args: { where: object; select?: object }): Promise<CategoryRow | null>;
    create(args: { data: object }): Promise<CategoryRow>;
    update(args: { where: { id: string }; data: object }): Promise<CategoryRow>;
    delete(args: { where: { id: string } }): Promise<unknown>;
    findMany(args: object): Promise<CategoryRow[]>;
  };
}

export function toCategoryResponse(c: CategoryRow): CategoryResponse {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description ?? null,
    position: c.position,
    createdAt: iso(c.createdAt),
    updatedAt: iso(c.updatedAt),
  };
}

export const notFound = NOT_FOUND;

export async function listCategories(ctx: ServiceContext, kind: CategoryKind): Promise<CategoryResponse[]> {
  return withTenantTransaction(ctx.tenant.id, async (tx) =>
    (await table(tx, kind).findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] })).map(toCategoryResponse),
  );
}

export async function createCategory(ctx: ServiceContext, kind: CategoryKind, input: CategoryInput): Promise<CategoryResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const t = table(tx, kind);
    const slug = await chooseSlug(async (s) => (await t.findFirst({ where: { slug: s } })) !== null, input.slug, input.name);
    const row = await t.create({
      data: {
        tenantId: ctx.tenant.id,
        name: input.name,
        slug,
        position: await nextPosition(t),
        ...(kind === 'post' ? { description: input.description } : {}),
      },
    });
    return toCategoryResponse(row);
  });
}

export async function updateCategory(ctx: ServiceContext, kind: CategoryKind, id: string, input: UpdateCategoryInput): Promise<CategoryResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const t = table(tx, kind);
    const existing = await t.findFirst({ where: { id } });
    if (!existing) throw NOT_FOUND();
    const slug = await chooseSlug(
      async (s) => (await t.findFirst({ where: { slug: s, id: { not: id } } })) !== null,
      input.slug,
      input.name ?? existing.name,
      existing.slug,
    );
    const row = await t.update({
      where: { id },
      data: {
        slug,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(kind === 'post' && input.description !== undefined ? { description: input.description } : {}),
      },
    });
    return toCategoryResponse(row);
  });
}

export async function deleteCategory(ctx: ServiceContext, kind: CategoryKind, id: string): Promise<void> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    const t = table(tx, kind);
    if (!(await t.findFirst({ where: { id } }))) throw NOT_FOUND();
    await t.delete({ where: { id } });
    await compact(t);
  });
}

export async function reorderCategories(ctx: ServiceContext, kind: CategoryKind, ids: string[]): Promise<CategoryResponse[]> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const t = table(tx, kind);
    await reorder(t, ids);
    return (await t.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] })).map(toCategoryResponse);
  });
}

/** A post/portfolio item's category must be one of this tenant's (400 otherwise). */
export async function assertCategory(tx: Tx, kind: CategoryKind, categoryId: string | null | undefined): Promise<void> {
  if (!categoryId) return;
  if (!(await table(tx, kind).findFirst({ where: { id: categoryId }, select: { id: true } }))) {
    throw invalidField('categoryId', 'Unknown category');
  }
}
