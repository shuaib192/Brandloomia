import { CheckoutInput, CheckoutResponse, ErrorResponse, InvoiceList, InvoiceResponse, ListQuery } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { serviceContext } from '../../lib/context.js';
import { z } from 'zod';
import { forbidImpersonation, requireDashboardHost, requireMember, requireOwner, requireVerifiedEmail } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import { PublicPlanList, UsageResponse } from './schemas.js';
import * as checkout from './checkout-service.js';
import * as billing from './service.js';

const tags = [API_TAGS.billing];
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 429: ErrorResponse };
// Billing is owner-only (AUTH.md); an admin viewing as the owner can't pay (ADM-1).
const owner = [requireDashboardHost, requireOwner];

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

  app.post(
    '/billing/checkout',
    {
      preHandler: [...owner, forbidImpersonation, requireVerifiedEmail],
      schema: {
        tags,
        summary: 'Pay for a plan (BILL-2)',
        description:
          "Creates a pending invoice and returns Paystack's payment page. Paying activates nothing by itself: the plan changes only when the verified webhook arrives. Poll GET /billing/invoices/:reference from the return page. Same plan: extends it from its current end. Another plan: starts now, replacing the current one.",
        body: CheckoutInput,
        response: { 201: CheckoutResponse, ...errors, 422: ErrorResponse, 503: ErrorResponse },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await checkout.startCheckout(serviceContext(request), await app.payments.get(request.log), app.appConfig.appUrl, request.body)),
  );

  app.get(
    '/billing/invoices',
    { preHandler: owner, schema: { tags, summary: 'Invoices, newest first (BILL-4)', querystring: ListQuery, response: { 200: InvoiceList, ...errors } } },
    async (request) => checkout.listInvoices(serviceContext(request), request.query),
  );

  app.get(
    '/billing/invoices/:reference',
    {
      preHandler: owner,
      schema: {
        tags,
        summary: 'One invoice by payment reference',
        description: 'The return page polls this until `status` is `paid` or `failed`.',
        params: z.object({ reference: z.string().min(1).max(80) }),
        response: { 200: InvoiceResponse, ...errors },
      },
    },
    async (request) => checkout.getInvoice(serviceContext(request), request.params.reference),
  );
};
