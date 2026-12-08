# Media Storage

Tenant uploads (logos, images, files) go to **S3-compatible object storage** (Cloudflare R2 proposed — [D-5](../product/OPEN-DECISIONS.md#d-5--object-storage-provider)), **never** the VPS disk. That keeps the server stateless and the disk from filling up.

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

Pending assets older than 24 h are cleaned up by a job.

### Allowed types (v1)

| Kind | MIME types | Max size |
|---|---|---|
| Images | `image/jpeg`, `image/png`, `image/webp`, `image/avif`, `image/gif` | 10 MB |
| Logo/favicon | above + `image/svg+xml` (**sanitized** server-side before storing) | 1 MB |
| Files | `application/pdf` | 20 MB |
| Video | Not in v1 (courses in v2 use a managed video provider) | — |

Verify type by reading the file's magic bytes in the worker, not just the declared MIME.

---

## Serving

- Public images: `https://media.brandloomia.com/t/<tenantId>/img/<assetId>/w1280.webp`, long cache headers (files are immutable; new upload = new `assetId`).
- `next/image` uses a custom loader that picks the closest pre-generated width, so Next.js doesn't re-process images on the VPS.

## Storage usage

`MediaAsset.bytes` (original + generated variants) is summed per tenant for the `storageMb` limit and the usage meter.

## Deletion

- Deleting an asset in the dashboard → soft-delete row → job deletes objects after 7 days (undo window).
- Tenant hard-delete → job deletes everything under `t/<tenantId>/`.
