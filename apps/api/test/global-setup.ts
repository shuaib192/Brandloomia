import { prepareTestDatabase } from '@brandloomia/db/testing';
import { TRIAL_PLAN_SETTING } from '@brandloomia/shared';
import { Redis } from 'ioredis';
import { TEST_TRIAL_PLAN } from './helpers/constants.js';

export async function setup(): Promise<void> {
  // Like production, every new business starts on a trial (PLANS-AND-GATING.md#trials). The test
  // trial plan has every feature off and every limit 0, so tests that need a plan give one
  // explicitly (givePlan), and the setting never changes during a run (files run in parallel).
  await prepareTestDatabase('api', async (db) => {
    await db.plan.create({
      data: { key: TEST_TRIAL_PLAN, name: 'Test trial', priceMinor: 0, currency: 'NGN', term: 'monthly', trialDays: 30, isPublic: false, features: {}, limits: {} },
    });
    await db.platformSetting.create({ data: { key: TRIAL_PLAN_SETTING, value: { planKey: TEST_TRIAL_PLAN } } });
  });
  // Tests use Redis DB 15 (see setup-env.ts): start each run with no queued jobs or limiter counters.
  const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
  url.pathname = '/15';
  const redis = new Redis(url.toString());
  await redis.flushdb();
  redis.disconnect();
}
