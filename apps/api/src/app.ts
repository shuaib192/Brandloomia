import Fastify, { type FastifyInstance } from 'fastify';
import { healthRoutes } from './modules/health/routes.js';
import { errorHandling } from './plugins/errors.js';

export interface BuildAppOptions {
  logLevel?: string;
}

export function buildApp({ logLevel = 'info' }: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: { level: logLevel } });

  errorHandling(app);
  app.register(healthRoutes);

  return app;
}
