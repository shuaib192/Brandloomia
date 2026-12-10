// Media storage: provider config, object keys and upload rules shared by api and worker.
// docs/architecture/MEDIA-STORAGE.md. Production provider: D-5 (R2 for the demo, S3-switchable).
import { z } from 'zod';

// ─── Provider config (env) ───────────────────────────────────────────────────

/**
 * One S3-API client covers both providers; `STORAGE_PROVIDER` only picks endpoint and region
 * defaults. `none` = not configured: uploads answer 503 and the worker skips media jobs.
 */
export const StorageEnv = z
  .object({
    STORAGE_PROVIDER: z.enum(['r2', 's3', 'none']).default('none'),
    /** R2: your Cloudflare account id (endpoint https://<id>.r2.cloudflarestorage.com). */
    STORAGE_R2_ACCOUNT_ID: z.string().min(1).optional(),
    /** Overrides the endpoint (any S3-compatible service, e.g. a local RustFS). */
    STORAGE_ENDPOINT: z.url().optional(),
    STORAGE_REGION: z.string().min(1).optional(),
    STORAGE_BUCKET: z.string().min(3).default('brandloomia-media'),
    STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    /** Public base URL objects are served from (CDN / R2 public bucket URL), no trailing slash. */
    STORAGE_PUBLIC_URL: z.url().optional(),
    STORAGE_FORCE_PATH_STYLE: z.stringbool().default(false),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_PROVIDER === 'none') return;
    for (const key of ['STORAGE_ACCESS_KEY_ID', 'STORAGE_SECRET_ACCESS_KEY', 'STORAGE_PUBLIC_URL'] as const) {
      if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: `Required when STORAGE_PROVIDER=${env.STORAGE_PROVIDER}` });
    }
    if (env.STORAGE_PROVIDER === 'r2' && !env.STORAGE_R2_ACCOUNT_ID && !env.STORAGE_ENDPOINT) {
      ctx.addIssue({ code: 'custom', path: ['STORAGE_R2_ACCOUNT_ID'], message: 'Required for R2 (or set STORAGE_ENDPOINT)' });
    }
    if (env.STORAGE_PROVIDER === 's3' && !env.STORAGE_REGION) {
      ctx.addIssue({ code: 'custom', path: ['STORAGE_REGION'], message: 'Required for S3, e.g. eu-west-1' });
    }
  });
export type StorageEnv = z.infer<typeof StorageEnv>;

export interface S3ClientSettings {
  endpoint: string | undefined;
  region: string;
  forcePathStyle: boolean;
  bucket: string;
  publicUrl: string;
  credentials: { accessKeyId: string; secretAccessKey: string };
}

/** Client settings for the configured provider, or null when storage is off. */
export function s3Settings(env: StorageEnv): S3ClientSettings | null {
  if (env.STORAGE_PROVIDER === 'none') return null;
  const r2 = env.STORAGE_PROVIDER === 'r2';
  return {
    endpoint: env.STORAGE_ENDPOINT ?? (r2 ? `https://${env.STORAGE_R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : undefined),
    region: env.STORAGE_REGION ?? (r2 ? 'auto' : 'us-east-1'),
    forcePathStyle: env.STORAGE_FORCE_PATH_STYLE,
    bucket: env.STORAGE_BUCKET,
    publicUrl: env.STORAGE_PUBLIC_URL!.replace(/\/$/, ''),
    credentials: { accessKeyId: env.STORAGE_ACCESS_KEY_ID!, secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY! },
  };
}

// ─── Upload rules (MEDIA-STORAGE.md#allowed-types-v1) ───────────────────────

const MiB = 1024 * 1024;

/** SVG (logos/favicons) waits for a server-side sanitizer, so it isn't accepted yet. */
export const UPLOAD_TYPES = {
  'image/jpeg': { kind: 'image', ext: 'jpg', maxBytes: 10 * MiB },
  'image/png': { kind: 'image', ext: 'png', maxBytes: 10 * MiB },
  'image/webp': { kind: 'image', ext: 'webp', maxBytes: 10 * MiB },
  'image/avif': { kind: 'image', ext: 'avif', maxBytes: 10 * MiB },
  'image/gif': { kind: 'image', ext: 'gif', maxBytes: 10 * MiB },
  'application/pdf': { kind: 'file', ext: 'pdf', maxBytes: 20 * MiB },
} as const satisfies Record<string, { kind: 'image' | 'file'; ext: string; maxBytes: number }>;
export type UploadMime = keyof typeof UPLOAD_TYPES;
export const UploadMime = z.enum(Object.keys(UPLOAD_TYPES) as [UploadMime, ...UploadMime[]]);

/** WebP widths the worker generates (never wider than the original). */
export const IMAGE_WIDTHS = [320, 640, 1280, 1920] as const;

/** A presigned upload URL lives this long. */
export const UPLOAD_URL_TTL_SECONDS = 10 * 60;

// ─── Object keys (MEDIA-STORAGE.md#object-keys) ──────────────────────────────

/** Filename safe for an object key and a download header: "My CV (final).pdf" → "my-cv-final.pdf". */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  const stem = (dot > 0 ? base.slice(0, dot) : base)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return stem || 'file';
}

export function originalKey(tenantId: string, assetId: string, mime: UploadMime, filename: string): string {
  const { kind, ext } = UPLOAD_TYPES[mime];
  return kind === 'image'
    ? `t/${tenantId}/img/${assetId}/original.${ext}`
    : `t/${tenantId}/files/${assetId}/${sanitizeFilename(filename)}.${ext}`;
}

export function variantKey(tenantId: string, assetId: string, width: number): string {
  return `t/${tenantId}/img/${assetId}/w${width}.webp`;
}

/** Everything a tenant owns (tenant hard-delete). */
export function tenantPrefix(tenantId: string): string {
  return `t/${tenantId}/`;
}

/** Everything for one asset (original + variants). */
export function assetPrefix(tenantId: string, assetId: string, kind: 'image' | 'file'): string {
  return `t/${tenantId}/${kind === 'image' ? 'img' : 'files'}/${assetId}/`;
}

// ─── API shapes ──────────────────────────────────────────────────────────────

export const MediaVariant = z.object({ width: z.number().int(), key: z.string(), bytes: z.number().int() });
export type MediaVariant = z.infer<typeof MediaVariant>;

export const MediaAssetResponse = z
  .object({
    id: z.uuid(),
    kind: z.enum(['image', 'file']),
    status: z.enum(['pending', 'ready', 'failed']),
    filename: z.string(),
    mime: z.string(),
    bytes: z.number().int(),
    width: z.number().int().nullable(),
    height: z.number().int().nullable(),
    alt: z.string().nullable(),
    /** Public URL of the original; null until the upload is confirmed. */
    url: z.url().nullable(),
    /** Resized WebP copies (images), smallest first. */
    variants: z.array(z.object({ width: z.number().int(), url: z.url() })),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'MediaAsset' });
export type MediaAssetResponse = z.infer<typeof MediaAssetResponse>;

export const MediaList = z
  .object({ items: z.array(MediaAssetResponse), nextCursor: z.uuid().nullable() })
  .meta({ id: 'MediaList' });

export const CreateUploadInput = z
  .object({
    filename: z.string().trim().min(1).max(255),
    mime: UploadMime,
    bytes: z.number().int().min(1),
    alt: z.string().trim().max(200).optional(),
  })
  .superRefine((v, ctx) => {
    const max = UPLOAD_TYPES[v.mime].maxBytes;
    if (v.bytes > max) ctx.addIssue({ code: 'custom', path: ['bytes'], message: `Max ${max / MiB} MB for this type` });
  })
  .meta({ id: 'CreateUploadInput' });
export type CreateUploadInput = z.infer<typeof CreateUploadInput>;

export const UploadTicket = z
  .object({
    asset: MediaAssetResponse,
    upload: z.object({
      method: z.literal('PUT'),
      url: z.url(),
      /** Send these headers with the PUT exactly as given (they're part of the signature). */
      headers: z.record(z.string(), z.string()),
      expiresAt: z.iso.datetime(),
    }),
  })
  .meta({ id: 'UploadTicket' });
export type UploadTicket = z.infer<typeof UploadTicket>;

export const UpdateMediaInput = z.object({ alt: z.string().trim().max(200).nullable() }).meta({ id: 'UpdateMediaInput' });
export type UpdateMediaInput = z.infer<typeof UpdateMediaInput>;

export const MediaListQuery = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  kind: z.enum(['image', 'file']).optional(),
});
