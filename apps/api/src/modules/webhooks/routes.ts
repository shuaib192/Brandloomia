// POST /webhooks/paystack (PAYMENTS.md). Reached through Caddy on api-hooks.<root>; signed and
// cookie-less, so CSRF doesn't apply (plugins/csrf.ts). The body is kept raw for the
// signature check (rule 4) via a content parser scoped to this plugin.
import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { API_TAGS } from '../../plugins/openapi.js';
import { handlePaystackWebhook } from './service.js';

const Ack = z.object({ received: z.boolean(), outcome: z.string() }).meta({ id: 'WebhookAck' });

export const webhookRoutes: FastifyPluginAsyncZod = async (app) => {
  // Encapsulated: only routes in this plugin get the raw Buffer.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_request, body, done) => done(null, body));

  app.post(
    '/webhooks/paystack',
    {
      schema: {
        tags: [API_TAGS.webhooks],
        summary: 'Paystack events (billing and, later, tenant sales)',
        description: 'Signature header `x-paystack-signature` (HMAC-SHA512 of the raw body). 200 for handled, ignored and duplicate events; 401 bad signature; 5xx makes Paystack retry.',
        response: { 200: Ack, 400: ErrorResponse, 401: Ack, 503: ErrorResponse },
      },
    },
    async (request, reply) => {
      const raw = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const signature = request.headers['x-paystack-signature'];
      const result = await handlePaystackWebhook(await app.payments.get(request.log), typeof signature === 'string' ? signature : undefined, raw, request.log);
      return reply.code(result.status).send({ received: result.status === 200, outcome: result.outcome });
    },
  );
};
