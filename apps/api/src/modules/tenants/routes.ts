import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ErrorResponse } from '@brandloomia/shared';
import { API_TAGS } from '../../plugins/openapi.js';
import { requireDashboardHost } from '../../plugins/guards.js';
import { SlugAvailability } from './schemas.js';
import { checkSlugAvailability } from './service.js';

export const tenantRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/tenants/slug-availability',
    {
      preHandler: [requireDashboardHost],
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: [API_TAGS.tenants],
        summary: 'Check whether a site address (slug) can be claimed',
        querystring: z.object({ slug: z.string().max(100) }),
        response: { 200: SlugAvailability, 404: ErrorResponse, 429: ErrorResponse },
      },
    },
    async (request) => checkSlugAvailability(request.query.slug),
  );
};
