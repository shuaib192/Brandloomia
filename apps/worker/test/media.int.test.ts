// media.process-image and media.cleanup against a real database, real sharp, fake storage.
import { randomUUID } from 'node:crypto';
import { disconnectPrismaAdmin, getPrismaAdmin } from '@brandloomia/db/admin';
import { originalKey, type UploadMime } from '@brandloomia/shared';
import { pino } from 'pino';
import sharp from 'sharp';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { mediaCleanup, mediaProcessImage } from '../src/jobs/media.js';
import type { JobContext } from '../src/jobs/types.js';
import { createMemoryStorage } from '../src/storage.js';

const DAY = 24 * 60 * 60 * 1000;
const db = getPrismaAdmin();
afterAll(() => disconnectPrismaAdmin());

function ctx(storage: ReturnType<typeof createMemoryStorage>): JobContext {
  return {
    log: pino({ level: 'silent' }),
    email: { send: vi.fn() },
    enqueue: vi.fn(),
    appUrl: 'http://app.brandloomia.test',
    storage,
    revalidate: null,
    jobId: 'test',
    attempt: 1,
  };
}

async function tenant() {
  const slug = `m-${randomUUID().slice(0, 8)}`;
  return (await db.tenant.create({ data: { slug, name: slug } })).id;
}

/** A pending upload whose object is already in storage (as after the browser's PUT). */
async function upload(
  storage: ReturnType<typeof createMemoryStorage>,
  tenantId: string,
  body: Buffer,
  mime: UploadMime,
  extra: { createdAt?: Date; deletedAt?: Date; status?: 'pending' | 'ready' | 'failed' } = {},
) {
  const id = randomUUID();
  const key = originalKey(tenantId, id, mime, 'photo');
  await storage.put(key, body, mime);
  await db.mediaAsset.create({
    data: {
      id, tenantId, kind: mime === 'application/pdf' ? 'file' : 'image', status: extra.status ?? 'pending',
      storageKey: key, originalFilename: 'photo', mime, bytes: body.length,
      ...(extra.createdAt ? { createdAt: extra.createdAt } : {}),
      ...(extra.deletedAt ? { deletedAt: extra.deletedAt } : {}),
    },
  });
  return { id, key };
}

const photo = (width: number, height: number, format: 'jpeg' | 'png' = 'jpeg') =>
  sharp({ create: { width, height, channels: 3, background: '#cc3300' } })
    .withExif({ IFD0: { Copyright: 'secret-gps-owner' } })
    .toFormat(format)
    .toBuffer();

describe('media.process-image', () => {
  it('strips metadata, makes WebP sizes up to the original width, and marks it ready', async () => {
    const storage = createMemoryStorage();
    const t = await tenant();
    const { id, key } = await upload(storage, t, await photo(1500, 1000), 'image/jpeg');
    expect((await sharp(storage.objects.get(key)!.body).metadata()).exif).toBeDefined();

    await mediaProcessImage({ tenantId: t, mediaAssetId: id }, ctx(storage));

    const asset = await db.mediaAsset.findUniqueOrThrow({ where: { id } });
    expect(asset).toMatchObject({ status: 'ready', width: 1500, height: 1000 });
    const variants = asset.variants as { width: number; key: string; bytes: number }[];
    expect(variants.map((v) => v.width)).toEqual([320, 640, 1280]);
    for (const v of variants) {
      const meta = await sharp(storage.objects.get(v.key)!.body).metadata();
      expect(meta).toMatchObject({ format: 'webp', width: v.width });
    }
    expect((await sharp(storage.objects.get(key)!.body).metadata()).exif).toBeUndefined();
    expect(asset.bytes).toBe(storage.objects.get(key)!.body.length + variants.reduce((n, v) => n + v.bytes, 0));

    // Running again (a retry) changes nothing.
    await mediaProcessImage({ tenantId: t, mediaAssetId: id }, ctx(storage));
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id } })).updatedAt).toEqual(asset.updatedAt);
  });

  it('keeps tiny images at their own size', async () => {
    const storage = createMemoryStorage();
    const t = await tenant();
    const { id } = await upload(storage, t, await photo(120, 80, 'png'), 'image/png');
    await mediaProcessImage({ tenantId: t, mediaAssetId: id }, ctx(storage));
    const asset = await db.mediaAsset.findUniqueOrThrow({ where: { id } });
    expect((asset.variants as { width: number }[]).map((v) => v.width)).toEqual([120]);
  });

  it('rejects files that are not what they claim, and deletes them', async () => {
    const storage = createMemoryStorage();
    const t = await tenant();
    const lying = await upload(storage, t, await photo(400, 400, 'png'), 'image/jpeg');
    const junk = await upload(storage, t, Buffer.from('<script>alert(1)</script>'), 'image/png');
    for (const a of [lying, junk]) {
      await mediaProcessImage({ tenantId: t, mediaAssetId: a.id }, ctx(storage));
      expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } })).status).toBe('failed');
      expect(storage.objects.has(a.key)).toBe(false);
    }
  });

  it('fails loudly (so BullMQ retries) when storage is not configured', async () => {
    await expect(mediaProcessImage({ tenantId: randomUUID(), mediaAssetId: randomUUID() }, { ...ctx(createMemoryStorage()), storage: null })).rejects.toThrow(
      /not configured/,
    );
  });
});

describe('media.cleanup', () => {
  it('removes abandoned uploads and deleted assets past the undo window, nothing else', async () => {
    const storage = createMemoryStorage();
    const t = await tenant();
    const img = await photo(10, 10);
    const abandoned = await upload(storage, t, img, 'image/jpeg', { createdAt: new Date(Date.now() - 2 * DAY) });
    const failed = await upload(storage, t, img, 'image/jpeg', { status: 'failed', createdAt: new Date(Date.now() - 2 * DAY) });
    const expired = await upload(storage, t, img, 'image/jpeg', { status: 'ready', deletedAt: new Date(Date.now() - 8 * DAY) });
    const undoable = await upload(storage, t, img, 'image/jpeg', { status: 'ready', deletedAt: new Date(Date.now() - 2 * DAY) });
    const fresh = await upload(storage, t, img, 'image/jpeg');
    const live = await upload(storage, t, img, 'image/jpeg', { status: 'ready', createdAt: new Date(Date.now() - 30 * DAY) });

    await mediaCleanup({}, ctx(storage));

    const left = (await db.mediaAsset.findMany({ where: { tenantId: t }, select: { id: true } })).map((a) => a.id).sort();
    expect(left).toEqual([undoable.id, fresh.id, live.id].sort());
    for (const gone of [abandoned, failed, expired]) expect(storage.objects.has(gone.key)).toBe(false);
    for (const kept of [undoable, fresh, live]) expect(storage.objects.has(kept.key)).toBe(true);
  });
});

describe('media.cleanup and the live site', () => {
  it('keeps deleted files the published site or a live post still uses', async () => {
    const storage = createMemoryStorage();
    const t = await tenant();
    const img = await photo(10, 10);
    const old = { status: 'ready' as const, deletedAt: new Date(Date.now() - 8 * DAY) };
    const onSite = await upload(storage, t, img, 'image/jpeg', old);
    const onPost = await upload(storage, t, img, 'image/jpeg', old);
    const unused = await upload(storage, t, img, 'image/jpeg', old);
    const liveMedia = (id: string) => ({ [id]: { id, alt: null, url: `https://cdn.test/${id}`, width: 10, height: 10, variants: [] } });
    await db.site.create({ data: { tenantId: t, status: 'published', liveSnapshot: { media: liveMedia(onSite.id) } } });
    await db.post.create({
      data: { tenantId: t, slug: 'p', title: 'P', content: {}, status: 'published', liveSlug: 'p', live: { media: liveMedia(onPost.id) } },
    });

    await mediaCleanup({}, ctx(storage));

    const left = (await db.mediaAsset.findMany({ where: { tenantId: t }, select: { id: true } })).map((a) => a.id).sort();
    expect(left).toEqual([onSite.id, onPost.id].sort());
    expect(storage.objects.has(unused.key)).toBe(false);
    expect(storage.objects.has(onSite.key)).toBe(true);
  });
});
