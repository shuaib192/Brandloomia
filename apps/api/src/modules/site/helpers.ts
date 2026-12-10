// Shared by the site builder services. Everything here runs inside withTenantTransaction, so
// every query is RLS-scoped to the tenant: an id from another tenant simply isn't found.
import type { Prisma } from '@brandloomia/db';
import { collectReferences, RESERVED_PAGE_SLUGS, type SectionType } from '@brandloomia/shared';
import type { z } from 'zod';
import { AppError } from '../../lib/errors.js';

export type Tx = Prisma.TransactionClient;

export const NOT_FOUND = () => new AppError('NOT_FOUND', 'Not found');

export function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

/** The tenant's one Site (TEN-1 creates it with the tenant). */
export async function siteId(tx: Tx): Promise<string> {
  const site = await tx.site.findFirst({ select: { id: true } });
  if (!site) throw NOT_FOUND();
  return site.id;
}

/** Serialises concurrent edits of one ordered list (pages of a site, sections of a page). */
export async function lockList(tx: Tx, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`site-builder:${key}`}, 0))`;
}

/**
 * Every image and internal page a piece of content points at must exist in this tenant.
 * Product and category ids are checked once those modules exist.
 */
export async function assertReferences(tx: Tx, value: unknown, field: string): Promise<void> {
  const { mediaIds, pageIds } = collectReferences(value);
  if (mediaIds.size > 0) {
    const found = await tx.mediaAsset.count({ where: { id: { in: [...mediaIds] }, deletedAt: null, status: { not: 'failed' } } });
    if (found !== mediaIds.size) {
      throw new AppError('VALIDATION_FAILED', 'An image here no longer exists', { fieldErrors: { [field]: ['An image here no longer exists'] } });
    }
  }
  if (pageIds.size > 0) {
    const found = await tx.page.count({ where: { id: { in: [...pageIds] } } });
    if (found !== pageIds.size) {
      throw new AppError('VALIDATION_FAILED', 'A linked page no longer exists', { fieldErrors: { [field]: ['A linked page no longer exists'] } });
    }
  }
}

/** Zod issues → `{ fieldErrors: { "data.slides.0.heading": [...] } }`. */
export function invalid(error: z.ZodError, prefix: string, message = 'Some fields are invalid'): AppError {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = [prefix, ...issue.path.map(String)].join('.');
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return new AppError('VALIDATION_FAILED', message, { fieldErrors });
}

/** URL-safe words from a title: "Our Story!" → "our-story" ("" if nothing is left). */
export function slugBase(title: string, maxLength = 50): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // drop accents: "Café" → "cafe"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/, '');
}

/** A page slug from a title; reserved paths and empty results become "page". */
export function slugify(title: string): string {
  const slug = slugBase(title);
  return !slug || RESERVED_PAGE_SLUGS.has(slug) ? 'page' : slug;
}

/** `base`, or `base-2`, `base-3`, … whichever is free in this site. */
export async function freeSlug(tx: Tx, site: string, base: string): Promise<string> {
  const taken = new Set(
    (await tx.page.findMany({ where: { siteId: site, slug: { startsWith: base } }, select: { slug: true } })).map((p) => p.slug),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

export type { SectionType };
