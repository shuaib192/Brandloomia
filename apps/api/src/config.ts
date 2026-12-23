import { StorageEnv } from '@brandloomia/shared';
import { z } from 'zod';
import { parseEncryptionKey } from './lib/secrets.js';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Deployment environment. Staging runs with NODE_ENV=production, so this is what
  // tells staging and production apart. Unset → derived from NODE_ENV (fails closed).
  APP_ENV: z.enum(['development', 'staging', 'production']).optional(),
  API_PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  // Platform root domain, with port in dev (e.g. "localhost:3000", "brandloomia.com").
  ROOT_DOMAIN: z.string().min(1).default('localhost:3000'),
  // Dashboard origin used in email links. Default: http(s)://app.<ROOT_DOMAIN>.
  APP_URL: z.url().optional(),
  // Platform Paystack account (ADR-0007), test key locally. A key an admin saves (ADM-3,
  // encrypted in PlatformSetting) wins over this one. Neither: checkout and the webhook answer 503.
  PAYSTACK_SECRET_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^sk_(test|live)_\w+$/, 'A Paystack secret key (sk_test_… or sk_live_…)').optional()),
  PAYSTACK_BASE_URL: z.url().default('https://api.paystack.co'),
  // 32 random bytes, base64. Encrypts the admin-saved Paystack key (PAYMENTS.md rule 5).
  // Required in staging/production; locally, without it admins just can't save keys.
  ENCRYPTION_KEY: z.string().optional(),
  SENTRY_DSN: z.url().optional(),
  RELEASE: z.string().optional(),
});

export type Env = z.infer<typeof Env> & StorageEnv & {
  APP_ENV: 'development' | 'staging' | 'production';
};

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = Env.safeParse(source);
  const storage = StorageEnv.safeParse(source);
  if (!result.success || !storage.success) {
    const errors = [result.error, storage.error].filter((e) => e !== undefined).map((e) => z.prettifyError(e));
    throw new Error(`Invalid environment:\n${errors.join('\n')}`);
  }
  const env = result.data;
  const appEnv = env.APP_ENV ?? (env.NODE_ENV === 'production' ? 'production' : 'development');
  if (appEnv !== 'development' && !parseEncryptionKey(env.ENCRYPTION_KEY)) {
    throw new Error('Invalid environment:\nENCRYPTION_KEY must be 32 random bytes, base64 (openssl rand -base64 32)');
  }
  return {
    ...env,
    ...storage.data,
    APP_ENV: appEnv,
  };
}

/** API docs (/docs) are served in development and staging only, never in production. */
export function apiDocsEnabled(env: Pick<Env, 'APP_ENV'>): boolean {
  return env.APP_ENV !== 'production';
}
