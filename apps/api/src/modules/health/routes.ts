import type { FastifyInstance } from 'fastify';

// Liveness only: used by the Docker healthcheck (docs/operations/MONITORING.md#health-endpoints).
export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => ({ status: 'ok' }));
}
