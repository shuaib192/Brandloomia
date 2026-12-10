// Media uploads and library (MEDIA-STORAGE.md), storageMb limit, permissions and tenant
// isolation. Storage is the in-memory fake: `storage.put` stands in for the browser's PUT.
import { getPrismaAdmin } from '@brandloomia/db/admin';
import {
  ErrorResponse,
  originalKey,
  QUEUE_NAME,
  type MediaAssetResponse,
  type MeResponse,
  type SectionResponse,
  type UploadMime,
  type UploadTicket,
} from '@brandloomia/shared';
import { Queue } from 'bullmq';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getRedis } from '../src/lib/queue.js';
import { createMemoryStorage } from '../src/lib/storage.js';
import { buildTestApp, member, sessionCookie, user } from './helpers/app.js';
import { client, GOOD_PASSWORD, uniqueEmail, uniqueSlug } from './helpers/auth.js';
import { givePlan, type PlanShape } from './helpers/plans.js';

const storage = createMemoryStorage();
let app: FastifyInstance;
let unconfigured: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp({ storage });
  unconfigured = await buildTestApp();
});
afterAll(async () => {
  await app.close();
  await unconfigured.close();
});

const errorOf = (res: { json: () => unknown }) => ErrorResponse.parse(res.json()).error;
const KB = 1024;

async function owner(plan: PlanShape = { limits: { storageMb: 100, pages: 5 } }, on = app) {
  const c = client(on);
  const res = await c.post('/auth/signup', { email: uniqueEmail(), password: GOOD_PASSWORD, tenant: { name: 'Media Shop', slug: uniqueSlug() } });
  expect(res.statusCode).toBe(201);
  const tenantId = res.json<MeResponse>().activeTenantId!;
  await givePlan(tenantId, plan);
  return { c, tenantId };
}

/** Steps 1–3 of the upload flow. */
async function uploadFile(o: Awaited<ReturnType<typeof owner>>, mime: UploadMime = 'image/jpeg', bytes = 200 * KB, filename = 'Shop Front.JPG') {
  const start = await o.c.post('/media/uploads', { filename, mime, bytes, alt: 'Our shop' });
  expect(start.statusCode).toBe(201);
  const ticket = start.json<UploadTicket>();
  storage.put(originalKey(o.tenantId, ticket.asset.id, mime, filename), bytes, mime);
  const done = await o.c.post(`/media/uploads/${ticket.asset.id}/complete`);
  expect(done.statusCode).toBe(200);
  return { ticket, asset: done.json<MediaAssetResponse>() };
}

describe('upload flow', () => {
  it('signs a PUT, confirms the object, and hands images to the worker', async () => {
    const o = await owner();
    const { ticket, asset } = await uploadFile(o);
    expect(ticket).toMatchObject({
      asset: { status: 'pending', kind: 'image', url: null, alt: 'Our shop', bytes: 200 * KB },
      upload: { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' } },
    });
    expect(ticket.upload.url).toContain(`t/${o.tenantId}/img/${ticket.asset.id}/original.jpg`);
    expect(asset.status).toBe('pending'); // until the worker has resized it

    const jobs = await new Queue(QUEUE_NAME, { connection: getRedis() }).getJobs(['waiting', 'delayed', 'prioritized']);
    expect(jobs.find((j) => j.id === `media_${asset.id}`)?.data).toEqual({ tenantId: o.tenantId, mediaAssetId: asset.id });
  });

  it('PDFs are ready at once, with a public URL', async () => {
    const o = await owner();
    const { asset } = await uploadFile(o, 'application/pdf', 50 * KB, 'Price List (2026).pdf');
    expect(asset).toMatchObject({ status: 'ready', kind: 'file' });
    expect(asset.url).toBe(`https://media.test/t/${o.tenantId}/files/${asset.id}/price-list-2026.pdf`);
  });

  it("won't confirm a missing or different file", async () => {
    const o = await owner();
    const start = (await o.c.post('/media/uploads', { filename: 'a.png', mime: 'image/png', bytes: 1000 })).json<UploadTicket>();
    expect(errorOf(await o.c.post(`/media/uploads/${start.asset.id}/complete`)).code).toBe('BUSINESS_RULE');

    storage.put(originalKey(o.tenantId, start.asset.id, 'image/png', 'a.png'), 999_999, 'image/png');
    expect((await o.c.post(`/media/uploads/${start.asset.id}/complete`)).statusCode).toBe(422);
    expect((await o.c.get(`/media/${start.asset.id}`)).json<MediaAssetResponse>().status).toBe('failed');
  });

  it('checks type and size before signing', async () => {
    const o = await owner();
    expect((await o.c.post('/media/uploads', { filename: 'a.svg', mime: 'image/svg+xml', bytes: 100 })).statusCode).toBe(400);
    expect((await o.c.post('/media/uploads', { filename: 'a.exe', mime: 'application/x-msdownload', bytes: 100 })).statusCode).toBe(400);
    const big = await o.c.post('/media/uploads', { filename: 'a.jpg', mime: 'image/jpeg', bytes: 11 * KB * KB });
    expect(errorOf(big)).toMatchObject({ code: 'VALIDATION_FAILED', details: { fieldErrors: { bytes: expect.any(Array) } } });
  });

  it('answers 503 while storage is not configured', async () => {
    const o = await owner(undefined, unconfigured);
    const res = await o.c.post('/media/uploads', { filename: 'a.jpg', mime: 'image/jpeg', bytes: 100 });
    expect(errorOf(res).code).toBe('SERVICE_UNAVAILABLE');
    expect(res.statusCode).toBe(503);
  });
});

describe('storage limit (storageMb)', () => {
  it('counts pending and ready uploads; deleting frees the space', async () => {
    const o = await owner({ limits: { storageMb: 1 } });
    const first = await uploadFile(o, 'image/jpeg', 600 * KB);
    const over = await o.c.post('/media/uploads', { filename: 'b.jpg', mime: 'image/jpeg', bytes: 600 * KB });
    expect(errorOf(over)).toMatchObject({ code: 'PLAN_LIMIT_REACHED', details: { limit: 'storageMb', max: 1 } });

    expect((await o.c.delete(`/media/${first.asset.id}`)).statusCode).toBe(204);
    expect((await o.c.post('/media/uploads', { filename: 'b.jpg', mime: 'image/jpeg', bytes: 600 * KB })).statusCode).toBe(201);
  });
});

describe('media library', () => {
  it('lists newest first, filters by kind, edits alt text, and hides deleted items', async () => {
    const o = await owner();
    const img = await uploadFile(o);
    const pdf = await uploadFile(o, 'application/pdf', 10 * KB, 'menu.pdf');

    const all = (await o.c.get('/media')).json<{ items: MediaAssetResponse[] }>().items.map((a) => a.id);
    expect(all).toEqual([pdf.asset.id, img.asset.id]);
    expect((await o.c.get('/media?kind=file')).json<{ items: MediaAssetResponse[] }>().items.map((a) => a.id)).toEqual([pdf.asset.id]);

    expect((await o.c.patch(`/media/${img.asset.id}`, { alt: 'Shop at night' })).json<MediaAssetResponse>().alt).toBe('Shop at night');
    await o.c.delete(`/media/${img.asset.id}`);
    expect((await o.c.get(`/media/${img.asset.id}`)).statusCode).toBe(404);
    expect((await o.c.get('/media')).json<{ items: MediaAssetResponse[] }>().items.map((a) => a.id)).toEqual([pdf.asset.id]);
  });

  it('section images must be live media of this tenant', async () => {
    const o = await owner();
    const { asset } = await uploadFile(o, 'application/pdf', 10 * KB, 'x.pdf');
    const page = (await o.c.post('/pages', { title: 'Gallery' })).json<{ id: string }>();
    const res = await o.c.post(`/pages/${page.id}/sections`, {
      type: 'about',
      data: { body: { type: 'doc', content: [] }, image: { mediaId: asset.id, alt: 'Menu' } },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json<SectionResponse>().data).toMatchObject({ image: { mediaId: asset.id } });

    await o.c.delete(`/media/${asset.id}`);
    const again = await o.c.post(`/pages/${page.id}/sections`, {
      type: 'about',
      data: { body: { type: 'doc', content: [] }, image: { mediaId: asset.id, alt: 'Menu' } },
    });
    expect(again.statusCode).toBe(400);
  });

  it('staff need site.edit, content.manage or products.manage to upload; anyone can browse', async () => {
    const o = await owner();
    const viewer = client(app);
    const u = await user();
    await member(u.id, o.tenantId, 'staff', ['orders.view']);
    viewer.setCookie(await sessionCookie(u.id, o.tenantId));
    expect((await viewer.post('/media/uploads', { filename: 'a.jpg', mime: 'image/jpeg', bytes: 100 })).statusCode).toBe(403);
    expect((await viewer.get('/media')).statusCode).toBe(200);

    const writer = client(app);
    const w = await user();
    await member(w.id, o.tenantId, 'staff', ['products.manage']);
    writer.setCookie(await sessionCookie(w.id, o.tenantId));
    expect((await writer.post('/media/uploads', { filename: 'a.jpg', mime: 'image/jpeg', bytes: 100 })).statusCode).toBe(201);
  });
});

describe('tenant isolation (MULTI-TENANCY.md §4)', () => {
  it("tenant B can't see, confirm, edit or delete tenant A's media", async () => {
    const a = await owner();
    const b = await owner();
    const { asset } = await uploadFile(a, 'application/pdf', 10 * KB, 'a.pdf');
    const pending = (await a.c.post('/media/uploads', { filename: 'p.png', mime: 'image/png', bytes: 100 })).json<UploadTicket>();

    expect((await b.c.get(`/media/${asset.id}`)).statusCode).toBe(404);
    expect((await b.c.patch(`/media/${asset.id}`, { alt: 'x' })).statusCode).toBe(404);
    expect((await b.c.delete(`/media/${asset.id}`)).statusCode).toBe(404);
    expect((await b.c.post(`/media/uploads/${pending.asset.id}/complete`)).statusCode).toBe(404);
    expect((await b.c.get('/media')).json<{ items: unknown[] }>().items).toEqual([]);

    const row = await getPrismaAdmin().mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(row).toMatchObject({ tenantId: a.tenantId, deletedAt: null, alt: 'Our shop' });
  });
});
