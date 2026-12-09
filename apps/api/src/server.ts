import { buildApp } from './app.js';
import { loadEnv } from './config.js';

const env = loadEnv();
const app = buildApp({ logLevel: env.LOG_LEVEL });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    void app.close().then(() => process.exit(0));
  });
}

try {
  await app.listen({ host: '0.0.0.0', port: env.API_PORT });
} catch (err) {
  app.log.fatal(err, 'failed to start api');
  process.exit(1);
}
