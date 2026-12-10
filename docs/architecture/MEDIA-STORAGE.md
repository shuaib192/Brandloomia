# Media Storage

Tenant uploads (logos, images, files) go to **S3-compatible object storage**, **never** the VPS disk. That keeps the server stateless and the disk from filling up.

**Provider ([D-5](../product/OPEN-DECISIONS.md#d-5--object-storage-provider), decided):** hybrid. api and worker use one S3-API client (`@aws-sdk/client-s3`); `STORAGE_PROVIDER=r2|s3|none` only picks endpoint and region defaults, so moving between Cloudflare R2 (the demo) and Amazon S3 is a config change. Config schema: `StorageEnv` in `packages/shared/src/media.ts`; setup steps: [LOCAL-SETUP.md](../engineering/LOCAL-SETUP.md). With `none`, upload endpoints answer `503 SERVICE_UNAVAILABLE` and media jobs fail and retry. Tests use in-memory fakes (`createMemoryStorage` in api and worker).

---

## Buckets

| Bucket | Contents | Public? |
|---|---|---|
| `brandloomia-media` | Tenant images and files | Public read via CDN domain `media.brandloomia.com` |
| `brandloomia-private` | Invoices, data exports | Private; served through signed URLs |
| `brandloomia-backups` | Database backups | Private; separate credentials. See [BACKUPS.md](../operations/BACKUPS.md) |

## Object keys

```
t/<tenantId>/img/<assetId>/original.<ext>
t/<tenantId>/img/<assetId>/w640.webp
t/<tenantId>/img/<assetId>/w1280.webp
t/<tenantId>/files/<assetId>/<sanitized-name>
```

Prefixing by `tenantId` makes per-tenant usage counting and deletion simple.

---

## Upload flow (direct to storage)

```
1. Browser → POST /api/media/uploads { filename, mime, bytes }
2. api: check mime allow-list, max size, storage limit (assertWithinLimit('storageMb'))
   → create MediaAsset(status=pending) → return a presigned PUT URL (expires in 10 min)
3. Browser → PUT file directly to storage
4. Browser → POST /api/media/uploads/:id/complete
5. api: HEAD the object to confirm size/type → MediaAsset.status = ready
   → enqueue media.process-image (images only)
6. worker: sharp → strip EXIF, generate WebP sizes (320, 640, 1280, 1920), store dimensions
```

As implemented (`apps/api/src/modules/media`, `apps/worker/src/jobs/media.ts`):
- The signed PUT pins `Content-Type` and `Content-Length`; `/complete` checks the stored object matches, otherwise the asset becomes `failed`.
- PDFs are `ready` at `/complete`. Images stay `pending` until the worker has checked them; the worker reads the type from the file itself (sharp), re-encodes the original without metadata (EXIF/GPS), writes WebP copies at each width up to the original's (one copy at its own size if it's under 320 px), then sets `ready`, width, height and `bytes` (original + copies). A file that isn't the image type it claims, or can't be read, becomes `failed` and its objects are deleted. Inputs over 50 megapixels are refused.
- `media.process-image` runs through `forTenant` (the payload carries the tenant), so the worker needs `DATABASE_URL` as well as `DATABASE_ADMIN_URL`.
- Pending uploads count towards `storageMb` until confirmed or cleaned up (PLANS-AND-GATING.md).

`media.cleanup` (daily, 03:30 WAT) removes pending and failed assets older than 24 h and deleted assets past the 7-day undo window: objects first, then rows. It finds them with prismaAdmin and deletes through each tenant's transaction.

### Allowed types (v1)

| Kind | MIME types | Max size |
|---|---|---|
| Images | `image/jpeg`, `image/png`, `image/webp`, `image/avif`, `image/gif` | 10 MB |
| Logo/favicon | above + `image/svg+xml` (**sanitized** server-side before storing) | 1 MB — **SVG not accepted yet**: it waits for a sanitizer library. Logos use the image types meanwhile. |
| Files | `application/pdf` | 20 MB |
| Video | Not in v1 (courses in v2 use a managed video provider) | — |

Verify type by reading the file's magic bytes in the worker, not just the declared MIME.

---

## Media API (implemented)

Dashboard host. Uploading, editing and deleting need `site.edit`, `content.manage` or `products.manage`; any member can browse.

| Endpoint | Notes |
|---|---|
| `POST /media/uploads` `{ filename, mime, bytes, alt? }` | 201 `{ asset, upload: { method, url, headers, expiresAt } }`. PUT the file to `url` with exactly `headers` within 10 min. |
| `POST /media/uploads/:mediaId/complete` | Confirms; idempotent once ready. 422 if the file isn't there or doesn't match. |
| `GET /media?cursor&limit&kind` | Newest first; failed and deleted items hidden. |
| `GET /media/:mediaId`, `PATCH /media/:mediaId` `{ alt }` | |
| `DELETE /media/:mediaId` | Soft delete (7-day undo window; restore endpoint not built yet). |

Responses carry public `url`s for the original and each WebP `variant` once `ready`. Section data and the theme store only `mediaId`s; a reference to a missing, failed or deleted asset is rejected on save.

## Serving

- Public images: `https://media.brandloomia.com/t/<tenantId>/img/<assetId>/w1280.webp`, long cache headers (files are immutable; new upload = new `assetId`).
- `next/image` uses a custom loader that picks the closest pre-generated width, so Next.js doesn't re-process images on the VPS.

## Storage usage

`MediaAsset.bytes` (original + generated variants) is summed per tenant for the `storageMb` limit and the usage meter.

## Deletion

- Deleting an asset in the dashboard → soft-delete row → job deletes objects after 7 days (undo window).
- Tenant hard-delete → job deletes everything under `t/<tenantId>/`.
