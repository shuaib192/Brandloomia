import { useTestDatabase } from '@brandloomia/db/testing';

// Tests use their own database (<db>_test_api) and Redis DB 15, never dev data or the dev worker's queue.
useTestDatabase('api');
const redis = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
redis.pathname = '/15';
process.env.REDIS_URL = redis.toString();
