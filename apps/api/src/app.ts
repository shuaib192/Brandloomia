import cookie from '@fastify/cookie';
import { disconnectPrisma } from '@brandloomia/db';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { SessionCookieOptions } from './auth/sessions.js';
import { closeQueue } from './lib/queue.js';
import type { ObjectStorage } from './lib/storage.js';
import type { PaymentGateway } from './payments/gateway.js';
import { fixedGatewayProvider, type GatewayProvider } from './payments/provider.js';
import { adminRoutes } from './modules/admin/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { billingRoutes } from './modules/billing/routes.js';
import { customerRoutes } from './modules/customers/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { internalSitesRoutes } from './internal/sites-routes.js';
import { contactRoutes } from './modules/contact/routes.js';
import { contentRoutes } from './modules/content/routes.js';
import { webhookRoutes } from './modules/webhooks/routes.js';
import { marketingRoutes } from './modules/marketing/routes.js';
import { orderRoutes } from './modules/orders/routes.js';
import { shopRoutes } from './modules/shop/routes.js';
import { storefrontRoutes } from './modules/storefront/routes.js';
import { mediaRoutes } from './modules/media/routes.js';
import { siteRoutes } from './modules/site/routes.js';
import { staffRoutes } from './modules/staff/routes.js';
import { tenantRoutes } from './modules/tenants/routes.js';
import { csrfProtection } from './plugins/csrf.js';
import { errorHandling } from './plugins/errors.js';
import { openApiDocs } from './plugins/openapi.js';
import { rateLimiting } from './plugins/rate-limit.js';
import { requestContext } from './plugins/request-context.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Cookie options for createSession/destroySession (AUTH.md#sessions). */
    sessionCookie: SessionCookieOptions;
    appConfig: { rootDomain: string; appUrl: string };
    /** Object storage, or null when STORAGE_PROVIDER=none (media routes answer 503). */
    storage: ObjectStorage | null;
    /** Platform payment gateway (ADM-3); `get()` is null when no Paystack key is set (503). */
    payments: GatewayProvider;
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
  /** Dashboard origin for email links. Default: http(s)://app.<rootDomain>. */
  appUrl?: string;
  /** Object storage (R2/S3 from env in server.ts; in-memory in tests). */
  storage?: ObjectStorage | null;
  /** Paystack key from admin settings or env (server.ts). */
  payments?: GatewayProvider;
  /** Tests: a fixed (fake) gateway instead of `payments`. */
  gateway?: PaymentGateway | null;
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
  appUrl,
  storage = null,
  payments,
  gateway = null,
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
  app.decorate('appConfig', {
    rootDomain,
    appUrl: (appUrl ?? `${secureCookies ? 'https' : 'http'}://app.${rootDomain}`).replace(/\/$/, ''),
  });
  app.decorate('storage', storage);
  app.decorate('payments', payments ?? fixedGatewayProvider(gateway));
  csrfProtection(app);
  requestContext(app, { rootDomain });

  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(tenantRoutes);
  await app.register(staffRoutes);
  await app.register(customerRoutes);
  await app.register(adminRoutes);
  await app.register(billingRoutes);
  await app.register(siteRoutes);
  await app.register(mediaRoutes);
  await app.register(contentRoutes);
  await app.register(contactRoutes);
  await app.register(internalSitesRoutes);
  await app.register(webhookRoutes);
  await app.register(marketingRoutes);
  await app.register(shopRoutes);
  await app.register(orderRoutes);
  await app.register(storefrontRoutes);

  app.addHook('onClose', async () => {
    await Promise.all([disconnectPrisma(), closeQueue()]);
  });

  return app;
}

export type { FastifyInstance };
