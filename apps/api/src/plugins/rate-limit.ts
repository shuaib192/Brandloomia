// Default per-IP limit for every route. Sensitive routes set tighter limits with
// `config: { rateLimit: { max, timeWindow, keyGenerator } }` (AUTH.md#rate-limiting-auth-10).
// In-memory store while we run one API instance (TECH-STACK.md); switch to Redis when scaling out.
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';

export async function rateLimiting(app: FastifyInstance): Promise<void> {
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    // `web` renders every tenant site from one address; the proxy keeps /internal off the internet.
    allowList: (request) => request.url.startsWith('/internal/'),
    errorResponseBuilder: (_request, context) => ({
      statusCode: context.statusCode,
      code: 'RATE_LIMITED',
      message: `Too many requests. Try again in ${context.after}.`,
    }),
  });
}
