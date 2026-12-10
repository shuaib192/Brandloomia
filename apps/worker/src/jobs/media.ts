// Media jobs. docs/architecture/MEDIA-STORAGE.md
//
// media.process-image: verify the file really is the image type it claims (magic bytes, not
// the declared MIME), strip metadata (EXIF/GPS) from the original, and write WebP copies at
// IMAGE_WIDTHS (never wider than the original). Then `ready`; anything wrong → `failed` and
// the objects are deleted. Runs through forTenant (RLS): the payload carries the tenant.
//
// media.cleanup (daily): removes uploads that were never confirmed or failed (> 24 h) and
// deleted assets past their 7-day undo window. prismaAdmin only finds them across tenants;
// the deletes go through each tenant's own transaction.
import { forTenant, withTenantTransaction } from '@brandloomia/db';
import { getPrismaAdmin } from '@brandloomia/db/admin';
import { assetPrefix, IMAGE_WIDTHS, LiveMediaMap, type MediaVariant } from '@brandloomia/shared';
import { z } from 'zod';
import sharp from 'sharp';
import type { WorkerStorage } from '../storage.js';
import type { JobHandler } from './types.js';

/** What sharp reports for each allowed upload type. */
const SHARP_FORMAT: Record<string, string[]> = {
  'image/jpeg': ['jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/avif': ['heif'],
  'image/gif': ['gif'],
};
/** Format the cleaned original is re-encoded in (AVIF reads as `heif`). */
const OUTPUT_FORMAT = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
} as const;
const MAX_INPUT_PIXELS = 50_000_000; // ~ 8K×6K; bigger is refused (decompression bombs)

function storageOrThrow(storage: WorkerStorage | null): WorkerStorage {
  // Throwing makes BullMQ retry, so jobs queued before storage was configured aren't lost.
  if (!storage) throw new Error('Object storage is not configured (STORAGE_PROVIDER=none)');
  return storage;
}

export const mediaProcessImage: JobHandler<'media.process-image'> = async ({ tenantId, mediaAssetId }, ctx) => {
  const storage = storageOrThrow(ctx.storage);
  const db = forTenant(tenantId);
  const asset = await db.mediaAsset.findFirst({ where: { id: mediaAssetId } });
  // Idempotent: already processed, failed, deleted, or not an image → nothing to do.
  if (!asset || asset.deletedAt || asset.status !== 'pending' || asset.kind !== 'image') return;

  const fail = async (reason: string) => {
    await storage.deletePrefix(assetPrefix(tenantId, asset.id, 'image'));
    await db.mediaAsset.updateMany({ where: { id: asset.id, status: 'pending' }, data: { status: 'failed' } });
    ctx.log.warn({ tenantId, mediaAssetId, reason }, 'image rejected');
  };

  const input = await storage.get(asset.storageKey);
  if (!input) return fail('original missing');

  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
  } catch {
    return fail('not a readable image');
  }
  if (!format || !SHARP_FORMAT[asset.mime]?.includes(format)) return fail(`declared ${asset.mime}, file is ${format ?? 'unknown'}`);

  const animated = format === 'gif' || format === 'webp';
  const base = () => sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated }).autoOrient();

  // Re-encode the original in its own format: sharp drops EXIF/GPS and other metadata by default.
  const outputFormat = OUTPUT_FORMAT[asset.mime as keyof typeof OUTPUT_FORMAT];
  const original = await base().toFormat(outputFormat).toBuffer({ resolveWithObject: true });
  const width = original.info.width;
  const height = animated && original.info.pageHeight ? original.info.pageHeight : original.info.height;
  await storage.put(asset.storageKey, original.data, asset.mime);

  const widths = IMAGE_WIDTHS.filter((w) => w <= width);
  if (widths.length === 0) widths.push(width as (typeof IMAGE_WIDTHS)[number]); // tiny image: one copy
  const variants: MediaVariant[] = [];
  for (const w of widths) {
    const out = await base().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const key = asset.storageKey.replace(/original\.[a-z0-9]+$/, `w${w}.webp`);
    await storage.put(key, out, 'image/webp');
    variants.push({ width: w, key, bytes: out.length });
  }

  await db.mediaAsset.updateMany({
    where: { id: asset.id, status: 'pending' },
    data: {
      status: 'ready',
      width,
      height,
      bytes: original.data.length + variants.reduce((n, v) => n + v.bytes, 0),
      variants,
    },
  });
  ctx.log.info({ tenantId, mediaAssetId, variants: variants.length }, 'image processed');
};

const DAY_MS = 24 * 60 * 60 * 1000;
export const ABANDONED_AFTER_MS = DAY_MS;
export const UNDO_WINDOW_MS = 7 * DAY_MS;

const WithMedia = z.object({ media: LiveMediaMap });

/** Media ids the published site and live posts use (their `media` maps). */
async function liveMediaIds(tenantId: string): Promise<Set<string>> {
  return withTenantTransaction(tenantId, async (tx) => {
    const ids = new Set<string>();
    const site = await tx.site.findFirst({ where: { status: 'published' }, select: { liveSnapshot: true } });
    const posts = await tx.post.findMany({ where: { liveSlug: { not: null } }, select: { live: true } });
    for (const doc of [site?.liveSnapshot, ...posts.map((p) => p.live)]) {
      const parsed = WithMedia.safeParse(doc);
      if (parsed.success) for (const id of Object.keys(parsed.data.media)) ids.add(id);
    }
    return ids;
  });
}

export const mediaCleanup: JobHandler<'media.cleanup'> = async (_payload, ctx) => {
  const storage = storageOrThrow(ctx.storage);
  const now = Date.now();
  // Cross-tenant lookup only (MULTI-TENANCY.md#platform-level-access).
  const due = await getPrismaAdmin().mediaAsset.findMany({
    where: {
      OR: [
        { status: { in: ['pending', 'failed'] }, createdAt: { lt: new Date(now - ABANDONED_AFTER_MS) } },
        { deletedAt: { lt: new Date(now - UNDO_WINDOW_MS) } },
      ],
    },
    select: { id: true, tenantId: true, kind: true },
    take: 1000,
  });

  const byTenant = new Map<string, typeof due>();
  for (const a of due) byTenant.set(a.tenantId, [...(byTenant.get(a.tenantId) ?? []), a]);

  let removed = 0;
  let kept = 0;
  for (const [tenantId, candidates] of byTenant) {
    // Deleted from the library but still on the live site (published before the delete):
    // keep the files until a publish stops using them (SITE-BUILDER.md#draft-vs-live).
    const live = await liveMediaIds(tenantId);
    const assets = candidates.filter((a) => !live.has(a.id));
    kept += candidates.length - assets.length;
    if (assets.length === 0) continue;
    for (const a of assets) await storage.deletePrefix(assetPrefix(tenantId, a.id, a.kind));
    // Objects first, then rows: a crash in between leaves a row the next run retries.
    const { count } = await withTenantTransaction(tenantId, (tx) =>
      tx.mediaAsset.deleteMany({ where: { id: { in: assets.map((a) => a.id) } } }),
    );
    removed += count;
  }
  ctx.log.info({ removed, keptForLiveSite: kept, tenants: byTenant.size }, 'media cleanup done');
};
