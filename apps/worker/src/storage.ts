// Object storage for the worker: read originals, write resized copies, delete. Same S3-API
// client for R2 and S3 as the api (STORAGE_PROVIDER). Tests use createMemoryStorage().
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { s3Settings, type StorageEnv } from '@brandloomia/shared';

export interface WorkerStorage {
  get(key: string): Promise<Buffer | null>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Deletes every object under `prefix` (an asset's folder, or a whole tenant). */
  deletePrefix(prefix: string): Promise<number>;
}

const IMMUTABLE = 'public, max-age=31536000, immutable';

export function createS3Storage(env: StorageEnv): WorkerStorage | null {
  const settings = s3Settings(env);
  if (!settings) return null;
  const client = new S3Client({
    region: settings.region,
    endpoint: settings.endpoint,
    forcePathStyle: settings.forcePathStyle,
    credentials: settings.credentials,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  const Bucket = settings.bucket;
  return {
    async get(key) {
      try {
        const res = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null;
      } catch (error) {
        if (error instanceof NoSuchKey || (error as { name?: string }).name === 'NoSuchKey') return null;
        throw error;
      }
    },
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType, CacheControl: IMMUTABLE }));
    },
    async deletePrefix(prefix) {
      let deleted = 0;
      let token: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }));
        const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
        if (keys.length > 0) {
          await client.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: keys, Quiet: true } }));
          deleted += keys.length;
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return deleted;
    },
  };
}

export function createMemoryStorage() {
  const objects = new Map<string, { body: Buffer; contentType: string }>();
  const storage: WorkerStorage & { objects: typeof objects } = {
    objects,
    async get(key) {
      return objects.get(key)?.body ?? null;
    },
    async put(key, body, contentType) {
      objects.set(key, { body, contentType });
    },
    async deletePrefix(prefix) {
      let n = 0;
      for (const key of [...objects.keys()]) if (key.startsWith(prefix) && objects.delete(key)) n += 1;
      return n;
    },
  };
  return storage;
}
