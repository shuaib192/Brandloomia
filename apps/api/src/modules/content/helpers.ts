// Shared by the content collections. Everything runs in withTenantTransaction (RLS): ids of
// another tenant's rows simply aren't found.
import { AppError } from '../../lib/errors.js';
import { slugBase, type Tx } from '../site/helpers.js';

export { json, NOT_FOUND, type Tx } from '../site/helpers.js';

const invalidField = (field: string, message: string) => new AppError('VALIDATION_FAILED', message, { fieldErrors: { [field]: [message] } });

/** Media ids (cover, photo, avatar, gallery) must be live assets of this tenant. */
export async function assertMedia(tx: Tx, field: string, ids: (string | null | undefined)[]): Promise<void> {
  const wanted = [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
  if (wanted.length === 0) return;
  const found = await tx.mediaAsset.count({ where: { id: { in: wanted }, deletedAt: null, status: { not: 'failed' } } });
  if (found !== wanted.length) throw invalidField(field, 'An image here no longer exists');
}

/** Rows a collection keeps in its own order. Prisma delegates differ in type; this is the
 *  shared shape of the calls used here. */
export interface OrderedDelegate {
  count(args?: { where?: object }): Promise<number>;
  findMany(args: { where?: object; orderBy?: object | object[]; select: { id: true; position?: true } }): Promise<{ id: string; position?: number }[]>;
  update(args: { where: { id: string }; data: { position: number } }): Promise<unknown>;
}

export async function nextPosition(delegate: OrderedDelegate, where: object = {}): Promise<number> {
  return delegate.count({ where });
}

/** `ids` must be every row (matching `where`) exactly once, in the new order. */
export async function reorder(delegate: OrderedDelegate, ids: string[], where: object = {}): Promise<void> {
  const current = await delegate.findMany({ where, select: { id: true } });
  const have = new Set(current.map((r) => r.id));
  if (ids.length !== have.size || ids.some((id) => !have.has(id))) {
    throw invalidField('ids', 'Send every item exactly once');
  }
  for (const [position, id] of ids.entries()) await delegate.update({ where: { id }, data: { position } });
}

/** After a delete: positions 0..n-1 again. */
export async function compact(delegate: OrderedDelegate, where: object = {}): Promise<void> {
  const rows = await delegate.findMany({ where, orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { id: true, position: true } });
  for (const [position, r] of rows.entries()) if (r.position !== position) await delegate.update({ where: { id: r.id }, data: { position } });
}

/**
 * The slug to store: the one asked for (409 if taken by another row), or one made from the
 * title with -2, -3… until free.
 */
export async function chooseSlug(
  taken: (slug: string) => Promise<boolean>,
  asked: string | undefined,
  title: string,
  current?: string,
): Promise<string> {
  if (asked !== undefined) {
    if (asked !== current && (await taken(asked))) {
      throw new AppError('CONFLICT', 'Another item already uses this address', { fieldErrors: { slug: ['Another item already uses this address'] } });
    }
    return asked;
  }
  if (current !== undefined) return current;
  const base = slugBase(title, 70) || 'item';
  if (!(await taken(base))) return base;
  for (let n = 2; ; n += 1) if (!(await taken(`${base}-${n}`))) return `${base}-${n}`;
}

export const iso = (d: Date) => d.toISOString();
export const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export { invalidField };
