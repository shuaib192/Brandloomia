// Fixed-window attempt limiter in Redis, for limits keyed by something other than IP
// (email, user) — AUTH.md#rate-limiting-auth-10. Shared across API instances.
import { getRedis } from './queue.js';
import { AppError } from './errors.js';

export interface Limit {
  /** e.g. "login:email" */
  name: string;
  max: number;
  windowSeconds: number;
}

export const LIMITS = {
  loginPerEmail: { name: 'login:email', max: 5, windowSeconds: 15 * 60 },
  loginPerIp: { name: 'login:ip', max: 20, windowSeconds: 15 * 60 },
  signupPerIp: { name: 'signup:ip', max: 5, windowSeconds: 60 * 60 },
  resetPerEmail: { name: 'reset:email', max: 3, windowSeconds: 60 * 60 },
  verifyResendPerUser: { name: 'verify-resend:user', max: 3, windowSeconds: 60 * 60 },
  // Admins (AUTH-6): stricter than users.
  adminLoginPerEmail: { name: 'admin-login:email', max: 5, windowSeconds: 15 * 60 },
  adminLoginPerIp: { name: 'admin-login:ip', max: 10, windowSeconds: 15 * 60 },
  // Customers (AUTH-8): keyed by `<tenantId>:<email>` so tenants don't share counters.
  customerLoginPerEmail: { name: 'customer-login:email', max: 5, windowSeconds: 15 * 60 },
  customerLoginPerIp: { name: 'customer-login:ip', max: 20, windowSeconds: 15 * 60 },
  customerSignupPerIp: { name: 'customer-signup:ip', max: 5, windowSeconds: 60 * 60 },
  customerResetPerEmail: { name: 'customer-reset:email', max: 3, windowSeconds: 60 * 60 },
  customerResendPerCustomer: { name: 'customer-resend:customer', max: 3, windowSeconds: 60 * 60 },
  // Contact form on tenant sites, per visitor and per site.
  contactPerIp: { name: 'contact:ip', max: 5, windowSeconds: 60 * 60 },
  contactPerTenant: { name: 'contact:tenant', max: 60, windowSeconds: 60 * 60 },
  // Web address changes (TEN-3): each one holds the old address for 90 days.
  slugRenamesPerTenant: { name: 'slug-rename:tenant', max: 3, windowSeconds: 24 * 60 * 60 },
  // Staff invitations (AUTH-9).
  invitesPerTenant: { name: 'invite:tenant', max: 20, windowSeconds: 60 * 60 },
  invitationTokenPerIp: { name: 'invite-token:ip', max: 20, windowSeconds: 15 * 60 },
} satisfies Record<string, Limit>;

/** Counts one attempt. Returns false once the limit for this window is exceeded. */
export async function hit(limit: Limit, key: string): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const redis = getRedis();
  if (redis.status === 'wait') await redis.connect();
  const redisKey = `rl:${limit.name}:${key}`;
  const [[, count], [, ttl]] = (await redis
    .multi()
    .incr(redisKey)
    .expire(redisKey, limit.windowSeconds, 'NX')
    .ttl(redisKey)
    .exec()) as [[null, number], [null, number], [null, number]];
  return { allowed: count <= limit.max, retryAfterSeconds: Math.max(ttl, 1) };
}

/** Throws 429 RATE_LIMITED when exceeded. */
export async function enforce(limit: Limit, key: string): Promise<void> {
  const { allowed, retryAfterSeconds } = await hit(limit, key);
  if (!allowed) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    throw new AppError('RATE_LIMITED', `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
  }
}
