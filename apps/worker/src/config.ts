import { StorageEnv } from '@brandloomia/shared';
import { z } from 'zod';

const Env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.enum(['development', 'staging', 'production']).optional(),
    REDIS_URL: z.url(),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    // Dashboard origin for links in emails. Default: http(s)://app.<ROOT_DOMAIN> (same as the api).
    ROOT_DOMAIN: z.string().min(1).default('localhost:3000'),
    APP_URL: z.url().optional(),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
    // Email (EMAIL_PROVIDER=console prints to the log; smtp sends, e.g. to Mailpit locally).
    EMAIL_PROVIDER: z.enum(['console', 'smtp']).default('console'),
    EMAIL_FROM: z.string().min(3).default('Brandloomia <no-reply@brandloomia.local>'),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_SECURE: z.stringbool().default(false),
    // site.revalidate (SITE-BUILDER.md#publishing-and-caching): web's revalidate endpoint and
    // the shared secret it checks. Unset: revalidation is skipped (local dev without web).
    WEB_REVALIDATE_URL: z.url().optional(),
    REVALIDATE_SECRET: z.string().min(32).optional(),
    SENTRY_DSN: z.url().optional(),
    RELEASE: z.string().optional(),
  });

export type Env = z.infer<typeof Env> & StorageEnv;

export function appUrlOf(env: Env): string {
  const scheme = env.NODE_ENV === 'production' ? 'https' : 'http';
  return (env.APP_URL ?? `${scheme}://app.${env.ROOT_DOMAIN}`).replace(/\/$/, '');
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = Env.safeParse(source);
  const storage = StorageEnv.safeParse(source);
  if (!result.success || !storage.success) {
    const errors = [result.error, storage.error].filter((e) => e !== undefined).map((e) => z.prettifyError(e));
    throw new Error(`Invalid environment:\n${errors.join('\n')}`);
  }
  return { ...result.data, ...storage.data };
}
