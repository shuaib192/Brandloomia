import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { serviceContext } from '../../lib/context.js';
import { requireDashboardHost, requireMember } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import { PublicPlanList, UsageResponse } from './schemas.js';
import * as billing from './service.js';

const tags = [API_TAGS.billing];
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 429: ErrorResponse };

export const billingRoutes: FastifyPluginAsyncZod = async (app) => {
  // Public: the marketing pricing page and the dashboard's upgrade dialog both read it.
  app.get(
    '/billing/plans',
    { schema: { tags, summary: 'Public plans (BILL-1)', response: { 200: PublicPlanList, ...errors } } },
    async () => ({ items: await billing.listPublicPlans() }),
  );

  app.get(
    '/usage',
    {
      preHandler: [requireDashboardHost, requireMember],
      schema: {
        tags,
        summary: 'Current plan and usage for each limit',
        description: 'Any team member. `max: null` = unlimited. The dashboard shows a meter at 80% and a banner at 100%.',
        response: { 200: UsageResponse, ...errors },
      },
    },
    async (request) => billing.usage(serviceContext(request)),
  );
};
