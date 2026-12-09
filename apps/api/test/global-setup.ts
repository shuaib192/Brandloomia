import { prepareTestDatabase } from '@brandloomia/db/testing';
import { Redis } from 'ioredis';

export async function setup(): Promise<void> {
  await prepareTestDatabase('api');
  // Tests use Redis DB 15 (see setup-env.ts): start each run with no queued jobs or limiter counters.
  const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
  url.pathname = '/15';
  const redis = new Redis(url.toString());
  await redis.flushdb();
  redis.disconnect();
}
