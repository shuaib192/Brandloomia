import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ErrorResponse } from '@brandloomia/shared';
import { API_TAGS } from '../../plugins/openapi.js';
import { forbidImpersonation, requireDashboardHost, requireOwner } from '../../plugins/guards.js';
import { serviceContext } from '../../lib/context.js';
import { RenameSlugInput, RenameSlugResponse, SlugAvailability } from './schemas.js';
import { checkSlugAvailability, renameSlug } from './service.js';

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

  app.patch(
    '/tenants/slug',
    {
      preHandler: [requireDashboardHost, requireOwner, forbidImpersonation],
      schema: {
        tags: [API_TAGS.tenants],
        summary: 'Change the web address (TEN-3, owner only)',
        description: 'Takes effect at once. The old address redirects for 90 days and nobody else can take it meanwhile. 3 changes a day.',
        body: RenameSlugInput,
        response: { 200: RenameSlugResponse, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 429: ErrorResponse },
      },
    },
    async (request) => renameSlug(serviceContext(request), request.body.slug, request.server.appConfig.rootDomain),
  );
};
