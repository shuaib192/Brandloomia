import './instrument.js'; // must be first: Sentry instruments modules as they load
import { buildApp } from './app.js';
import { apiDocsEnabled, loadEnv } from './config.js';
import { createS3Storage } from './lib/storage.js';
import { parseEncryptionKey } from './lib/secrets.js';
import { createPaystackGateway } from './payments/paystack.js';
import { createGatewayProvider } from './payments/provider.js';

const env = loadEnv();
const encryptionKey = parseEncryptionKey(env.ENCRYPTION_KEY);
const app = await buildApp({
  logLevel: env.LOG_LEVEL,
  docs: apiDocsEnabled(env),
  rootDomain: env.ROOT_DOMAIN,
  secureCookies: env.APP_ENV !== 'development',
  ...(env.APP_URL ? { appUrl: env.APP_URL } : {}),
  storage: createS3Storage(env),
  payments: createGatewayProvider({
    envSecretKey: env.PAYSTACK_SECRET_KEY ?? null,
    encryptionKey,
    create: (secretKey) => createPaystackGateway({ secretKey, baseUrl: env.PAYSTACK_BASE_URL }),
  }),
});
if (!encryptionKey) app.log.warn('ENCRYPTION_KEY is missing or not 32 bytes (base64): admins cannot save payment keys');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    void app.close().then(() => process.exit(0));
  });
}

try {
  await app.listen({ host: '0.0.0.0', port: env.API_PORT });
  app.log.info(
    { appEnv: env.APP_ENV, docs: apiDocsEnabled(env), rootDomain: env.ROOT_DOMAIN, storage: env.STORAGE_PROVIDER, payments: (await app.payments.get(app.log)) ? 'paystack' : 'off' },
    'api started',
  );
} catch (err) {
  app.log.fatal(err, 'failed to start api');
  process.exit(1);
}
