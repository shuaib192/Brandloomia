import { ErrorResponse, HealthResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { API_TAGS } from '../../plugins/openapi.js';

// Liveness only: used by the Docker healthcheck (docs/operations/MONITORING.md#health-endpoints).
export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health',
    {
      schema: {
        tags: [API_TAGS.system],
        summary: 'Liveness check',
        description: 'Returns 200 while the API process is up. Does not check Postgres or Redis.',
        response: {
          200: HealthResponse,
          500: ErrorResponse,
        },
      },
    },
    async () => ({ status: 'ok' as const }),
  );
};
