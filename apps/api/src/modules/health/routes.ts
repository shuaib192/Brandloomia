import { getPrisma } from '@brandloomia/db';
import { ErrorResponse, errorBody, HealthResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getRedis } from '../../lib/queue.js';
import { API_TAGS } from '../../plugins/openapi.js';

const CHECK_TIMEOUT_MS = 2_000;

const ReadyResponse = z
  .object({ status: z.literal('ok'), checks: z.object({ postgres: z.literal('ok'), redis: z.literal('ok') }) })
  .meta({ id: 'ReadyResponse' });

async function check(fn: () => Promise<unknown>): Promise<'ok' | 'failed'> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
      }),
    ]);
    return 'ok';
  } catch {
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

// docs/operations/MONITORING.md#health-endpoints
export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health',
    {
      config: { rateLimit: false },
      schema: {
        tags: [API_TAGS.system],
        summary: 'Liveness check',
        description: 'Returns 200 while the API process is up. Used by the Docker healthcheck. Does not check dependencies.',
        response: { 200: HealthResponse, 500: ErrorResponse },
      },
    },
    async () => ({ status: 'ok' as const }),
  );

  app.get(
    '/health/ready',
    {
      config: { rateLimit: false },
      schema: {
        tags: [API_TAGS.system],
        summary: 'Readiness check',
        description: 'Returns 200 when Postgres and Redis are reachable, otherwise 503 with per-check results in `details.checks`.',
        response: { 200: ReadyResponse, 503: ErrorResponse },
      },
    },
    async (request, reply) => {
      const [postgres, redis] = await Promise.all([
        check(() => getPrisma().$queryRaw`SELECT 1`),
        check(async () => {
          const r = getRedis();
          if (r.status === 'wait') await r.connect();
          return r.ping();
        }),
      ]);
      if (postgres === 'ok' && redis === 'ok') {
        return { status: 'ok' as const, checks: { postgres, redis } };
      }
      request.log.warn({ postgres, redis }, 'readiness check failed');
      return reply.code(503).send(errorBody('SERVICE_UNAVAILABLE', 'A dependency is unavailable', { checks: { postgres, redis } }));
    },
  );
};
