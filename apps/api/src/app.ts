import cookie from '@fastify/cookie';
import { disconnectPrisma } from '@brandloomia/db';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { SessionCookieOptions } from './auth/sessions.js';
import { closeQueue } from './lib/queue.js';
import { healthRoutes } from './modules/health/routes.js';
import { csrfProtection } from './plugins/csrf.js';
import { errorHandling } from './plugins/errors.js';
import { openApiDocs } from './plugins/openapi.js';
import { rateLimiting } from './plugins/rate-limit.js';
import { requestContext } from './plugins/request-context.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Cookie options for createSession/destroySession (AUTH.md#sessions). */
    sessionCookie: SessionCookieOptions;
  }
}

export interface BuildAppOptions {
  logLevel?: string;
  /** Serve OpenAPI docs at /docs. Off unless asked for — see apiDocsEnabled(). */
  docs?: boolean;
  /** Platform root domain, e.g. "brandloomia.com" or "localhost:3000". */
  rootDomain?: string;
  /** Secure cookies (HTTPS). True in production/staging. */
  secureCookies?: boolean;
  /** Global per-IP rate limit; tests may turn it off. */
  rateLimit?: boolean;
}

// Never log secrets or personal data (SECURITY.md#data-protection).
const REDACT = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...['password', 'secret', 'token', 'authorization', 'cookie'].flatMap((k) => [`*.${k}`, `*.*.${k}`]),
];

export async function buildApp({
  logLevel = 'info',
  docs = false,
  rootDomain = 'localhost:3000',
  secureCookies = false,
  rateLimit = true,
}: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: logLevel, redact: { paths: REDACT, censor: '[redacted]' } },
    // The API is never exposed directly: web/admin (/api/* rewrites) and Caddy (/webhooks/*)
    // sit in front, so X-Forwarded-Host/For are trusted to recover the real host and IP.
    trustProxy: true,
  });

  // Route schemas are Zod schemas (from packages/shared); these compile them for
  // request validation and response serialization.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  errorHandling(app);
  if (docs) await openApiDocs(app);
  if (rateLimit) await rateLimiting(app);
  await app.register(cookie);
  app.decorate('sessionCookie', { secure: secureCookies });
  csrfProtection(app);
  requestContext(app, { rootDomain });

  await app.register(healthRoutes);

  app.addHook('onClose', async () => {
    await Promise.all([disconnectPrisma(), closeQueue()]);
  });

  return app;
}

export type { FastifyInstance };
