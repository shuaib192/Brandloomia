import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { healthRoutes } from './modules/health/routes.js';
import { errorHandling } from './plugins/errors.js';
import { openApiDocs } from './plugins/openapi.js';

export interface BuildAppOptions {
  logLevel?: string;
  /** Serve OpenAPI docs at /docs. Off unless asked for — see apiDocsEnabled(). */
  docs?: boolean;
}

export async function buildApp({ logLevel = 'info', docs = false }: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: logLevel } });

  // Route schemas are Zod schemas (from packages/shared); these compile them for
  // request validation and response serialization.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  errorHandling(app);
  if (docs) await openApiDocs(app);

  await app.register(healthRoutes);

  return app;
}
