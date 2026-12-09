// Sentry must initialise before anything else is imported (server.ts imports this first).
// No-op unless SENTRY_DSN is set. MONITORING.md#sentry-setup: tag release, scrub PII.
import * as Sentry from '@sentry/node';

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development',
    release: process.env.RELEASE,
    initialScope: { tags: { app: 'api' } },
    // Never send bodies, cookies, auth headers or user info: auth and payment routes carry
    // secrets, and logs/errors carry IDs only (SECURITY.md#data-protection).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { deny: ['authorization', 'cookie', 'x-paystack-signature'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
    },
  });
}
