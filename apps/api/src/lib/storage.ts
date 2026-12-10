// Object storage for the api (MEDIA-STORAGE.md#upload-flow-direct-to-storage). The api never
// handles file bytes: it signs a PUT for the browser, then HEADs the object to confirm it.
// One S3-API client serves both R2 and S3 (STORAGE_PROVIDER); tests use createMemoryStorage().
import { HeadObjectCommand, NotFound, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3Settings, UPLOAD_URL_TTL_SECONDS, type StorageEnv } from '@brandloomia/shared';

export interface PresignedPut {
  url: string;
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface ObjectStorage {
  presignPut(key: string, contentType: string, bytes: number): Promise<PresignedPut>;
  /** Size and type of a stored object, or null if it isn't there. */
  head(key: string): Promise<{ bytes: number; contentType: string | undefined } | null>;
  publicUrl(key: string): string;
}

export function createS3Storage(env: StorageEnv): ObjectStorage | null {
  const settings = s3Settings(env);
  if (!settings) return null;
  const client = new S3Client({
    region: settings.region,
    endpoint: settings.endpoint,
    forcePathStyle: settings.forcePathStyle,
    credentials: settings.credentials,
    // R2 doesn't support the SDK's default CRC checksums on presigned PUTs.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return {
    async presignPut(key, contentType, bytes) {
      const command = new PutObjectCommand({
        Bucket: settings.bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: bytes, // signed: the browser can't upload a different size
        CacheControl: 'public, max-age=31536000, immutable',
      });
      const url = await getSignedUrl(client, command, { expiresIn: UPLOAD_URL_TTL_SECONDS });
      return {
        url,
        headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000, immutable' },
        expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000),
      };
    },
    async head(key) {
      try {
        const res = await client.send(new HeadObjectCommand({ Bucket: settings.bucket, Key: key }));
        return { bytes: res.ContentLength ?? 0, contentType: res.ContentType };
      } catch (error) {
        if (error instanceof NotFound || (error as { name?: string }).name === 'NotFound') return null;
        throw error;
      }
    },
    publicUrl: (key) => `${settings.publicUrl}/${key}`,
  };
}

/** In-memory storage for tests: `put` stands in for the browser's upload. */
export function createMemoryStorage(publicBase = 'https://media.test') {
  const objects = new Map<string, { bytes: number; contentType: string }>();
  const storage: ObjectStorage & { put(key: string, bytes: number, contentType: string): void; objects: typeof objects } = {
    objects,
    put(key, bytes, contentType) {
      objects.set(key, { bytes, contentType });
    },
    async presignPut(key, contentType) {
      return {
        url: `${publicBase}/__upload/${key}?signature=test`,
        headers: { 'Content-Type': contentType },
        expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000),
      };
    },
    async head(key) {
      return objects.get(key) ?? null;
    },
    publicUrl: (key) => `${publicBase}/${key}`,
  };
  return storage;
}
