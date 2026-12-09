// Sentry for the worker; no-op unless SENTRY_DSN is set (MONITORING.md#sentry-setup).
import * as Sentry from '@sentry/node';

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development',
    release: process.env.RELEASE,
    initialScope: { tags: { app: 'worker' } },
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
  });
}
