import { z } from 'zod';

/** CONVENTIONS.md: lists take `?cursor=<id>&limit=20` and return `{ items, nextCursor }`. */
export const ListQuery = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListQuery = z.infer<typeof ListQuery>;

/** Fetch `limit + 1` rows, then pass them here. */
export function toPage<T extends { id: string }>(rows: T[], limit: number): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
