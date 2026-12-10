// Media library and direct-to-storage uploads. docs/architecture/MEDIA-STORAGE.md
//
//   1. POST /media/uploads           → checks type, size, storage limit; pending row + signed PUT
//   2. browser PUTs the file straight to R2/S3 (the api never handles the bytes)
//   3. POST /media/uploads/:id/complete → HEAD confirms it; ready; images go to the worker
//
// The storageMb check and the pending row share one transaction (advisory lock), so parallel
// uploads can't overshoot. Pending rows count towards usage, like staff invites hold seats.
import { randomUUID } from 'node:crypto';
import { withTenantTransaction, type MediaAsset } from '@brandloomia/db';
import {
  jobId,
  MediaVariant,
  originalKey,
  toPage,
  UPLOAD_TYPES,
  type CreateUploadInput,
  type MediaAssetResponse,
  type UpdateMediaInput,
  type UploadTicket,
} from '@brandloomia/shared';
import type { z } from 'zod';
import type { ServiceContext } from '../../lib/context.js';
import { AppError } from '../../lib/errors.js';
import { assertWithinLimit } from '../../lib/plan-limits.js';
import { enqueue } from '../../lib/queue.js';
import type { ObjectStorage } from '../../lib/storage.js';
import type { MediaListQuery } from './schemas.js';

const NOT_FOUND = () => new AppError('NOT_FOUND', 'Not found');

export function requireStorage(storage: ObjectStorage | null): ObjectStorage {
  if (!storage) throw new AppError('SERVICE_UNAVAILABLE', 'File uploads are not set up yet (STORAGE_PROVIDER=none)');
  return storage;
}

export function toMediaResponse(asset: MediaAsset, storage: ObjectStorage | null): MediaAssetResponse {
  const variants = MediaVariant.array().catch([]).parse(asset.variants ?? []);
  const live = asset.status === 'ready' && storage;
  return {
    id: asset.id,
    kind: asset.kind,
    status: asset.status,
    filename: asset.originalFilename,
    mime: asset.mime,
    bytes: asset.bytes,
    width: asset.width,
    height: asset.height,
    alt: asset.alt,
    url: live ? storage.publicUrl(asset.storageKey) : null,
    variants: live ? variants.map((v) => ({ width: v.width, url: storage.publicUrl(v.key) })) : [],
    createdAt: asset.createdAt.toISOString(),
  };
}

export async function createUpload(ctx: ServiceContext, storage: ObjectStorage | null, input: CreateUploadInput): Promise<UploadTicket> {
  const store = requireStorage(storage);
  const id = randomUUID();
  const key = originalKey(ctx.tenant.id, id, input.mime, input.filename);
  const asset = await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await assertWithinLimit(tx, ctx, 'storageMb', input.bytes);
    return tx.mediaAsset.create({
      data: {
        id,
        tenantId: ctx.tenant.id,
        kind: UPLOAD_TYPES[input.mime].kind,
        status: 'pending',
        storageKey: key,
        originalFilename: input.filename,
        mime: input.mime,
        bytes: input.bytes,
        alt: input.alt ?? null,
        uploadedById: ctx.user?.id ?? null,
      },
    });
  });
  const put = await store.presignPut(key, input.mime, input.bytes);
  return {
    asset: toMediaResponse(asset, store),
    upload: { method: 'PUT', url: put.url, headers: put.headers, expiresAt: put.expiresAt.toISOString() },
  };
}

/** Step 3: the object must exist with the declared size and type. Idempotent once ready. */
export async function completeUpload(ctx: ServiceContext, storage: ObjectStorage | null, assetId: string): Promise<MediaAssetResponse> {
  const store = requireStorage(storage);
  const asset = await ctx.db.mediaAsset.findFirst({ where: { id: assetId, deletedAt: null } });
  if (!asset) throw NOT_FOUND();
  if (asset.status !== 'pending') return toMediaResponse(asset, store);

  const head = await store.head(asset.storageKey);
  if (!head) throw new AppError('BUSINESS_RULE', "The file hasn't been uploaded yet");
  if (head.bytes !== asset.bytes || (head.contentType && head.contentType !== asset.mime)) {
    // The signed PUT pins size and type, so a mismatch means something went wrong: start over.
    await ctx.db.mediaAsset.update({ where: { id: assetId }, data: { status: 'failed' } });
    throw new AppError('BUSINESS_RULE', "The uploaded file doesn't match what was announced. Upload it again.");
  }

  // Images stay `pending` until the worker has checked and resized them; files are ready now.
  const updated = await ctx.db.mediaAsset.update({
    where: { id: assetId },
    data: asset.kind === 'file' ? { status: 'ready' } : {},
  });
  if (asset.kind === 'image') {
    await enqueue('media.process-image', { tenantId: ctx.tenant.id, mediaAssetId: assetId }, { jobId: jobId('media', assetId) });
  }
  return toMediaResponse(updated, store);
}

export async function listMedia(ctx: ServiceContext, storage: ObjectStorage | null, query: z.infer<typeof MediaListQuery>) {
  const rows = await ctx.db.mediaAsset.findMany({
    where: { deletedAt: null, status: { not: 'failed' }, ...(query.kind ? { kind: query.kind } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, query.limit);
  return { items: page.items.map((a) => toMediaResponse(a, storage)), nextCursor: page.nextCursor };
}

export async function getMedia(ctx: ServiceContext, storage: ObjectStorage | null, assetId: string) {
  const asset = await ctx.db.mediaAsset.findFirst({ where: { id: assetId, deletedAt: null } });
  if (!asset) throw NOT_FOUND();
  return toMediaResponse(asset, storage);
}

export async function updateMedia(ctx: ServiceContext, storage: ObjectStorage | null, assetId: string, input: UpdateMediaInput) {
  const asset = await ctx.db.mediaAsset.findFirst({ where: { id: assetId, deletedAt: null }, select: { id: true } });
  if (!asset) throw NOT_FOUND();
  return toMediaResponse(await ctx.db.mediaAsset.update({ where: { id: assetId }, data: { alt: input.alt } }), storage);
}

/** Soft delete: hidden at once, objects removed by `media.cleanup` after 7 days (undo window). */
export async function deleteMedia(ctx: ServiceContext, assetId: string): Promise<void> {
  const { count } = await ctx.db.mediaAsset.updateMany({ where: { id: assetId, deletedAt: null }, data: { deletedAt: new Date() } });
  if (count === 0) throw NOT_FOUND();
}
