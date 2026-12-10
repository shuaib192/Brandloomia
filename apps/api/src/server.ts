import './instrument.js'; // must be first: Sentry instruments modules as they load
import { buildApp } from './app.js';
import { apiDocsEnabled, loadEnv } from './config.js';
import { createS3Storage } from './lib/storage.js';
import { createPaystackGateway } from './payments/paystack.js';

const env = loadEnv();
const app = await buildApp({
  logLevel: env.LOG_LEVEL,
  docs: apiDocsEnabled(env),
  rootDomain: env.ROOT_DOMAIN,
  secureCookies: env.APP_ENV !== 'development',
  ...(env.APP_URL ? { appUrl: env.APP_URL } : {}),
  storage: createS3Storage(env),
  gateway: env.PAYSTACK_SECRET_KEY ? createPaystackGateway({ secretKey: env.PAYSTACK_SECRET_KEY, baseUrl: env.PAYSTACK_BASE_URL }) : null,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    void app.close().then(() => process.exit(0));
  });
}

try {
  await app.listen({ host: '0.0.0.0', port: env.API_PORT });
  app.log.info(
    { appEnv: env.APP_ENV, docs: apiDocsEnabled(env), rootDomain: env.ROOT_DOMAIN, storage: env.STORAGE_PROVIDER, payments: env.PAYSTACK_SECRET_KEY ? 'paystack' : 'off' },
    'api started',
  );
} catch (err) {
  app.log.fatal(err, 'failed to start api');
  process.exit(1);
}
