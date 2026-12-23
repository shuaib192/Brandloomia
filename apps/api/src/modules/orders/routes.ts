// Orders and customers in the dashboard (SHOP-4, SHOP-7). Dashboard host only. Not gated by the
// `ecommerce` feature: after a downgrade the store can still see and fulfil what it sold.
import { CustomerDetail, CustomerList, CustomerListQuery, ErrorResponse, OrderDetail, OrderList, OrderListQuery, OrderNoteInput, UpdateOrderStatusInput } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { serviceContext } from '../../lib/context.js';
import { requireAnyPermission, requireDashboardHost, requirePermission } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import * as orders from './service.js';

const tags = [API_TAGS.orders];
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse, 429: ErrorResponse };
const read = [requireAnyPermission('orders.view', 'orders.manage')];
const manage = [requirePermission('orders.manage')];
const Id = z.object({ id: z.uuid() });

export const orderRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireDashboardHost);

  app.get(
    '/orders',
    {
      preHandler: read,
      schema: { tags, summary: 'Orders, newest first (SHOP-4)', description: '`q`: an order number (#1001) or part of the email or name.', querystring: OrderListQuery, response: { 200: OrderList, ...errors } },
    },
    async (request) => orders.listOrders(serviceContext(request), request.query),
  );
  app.get(
    '/orders/:id',
    { preHandler: read, schema: { tags, summary: 'An order with its items, payments and history', params: Id, response: { 200: OrderDetail, ...errors } } },
    async (request) => orders.getOrder(serviceContext(request), request.params.id),
  );
  app.post(
    '/orders/:id/status',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Move an order on (SHOP-4)',
        description:
          'paid → processing → shipped → delivered (steps can be skipped). Only pending orders can be cancelled; refunds are not built yet. Shipped, delivered and cancelled email the customer.',
        params: Id,
        body: UpdateOrderStatusInput,
        response: { 200: OrderDetail, ...errors },
      },
    },
    async (request) => orders.updateStatus(serviceContext(request), request.params.id, request.body),
  );
  app.post(
    '/orders/:id/notes',
    { preHandler: manage, schema: { tags, summary: 'Add a private note to an order', params: Id, body: OrderNoteInput, response: { 201: OrderDetail, ...errors } } },
    async (request, reply) => reply.code(201).send(await orders.addNote(serviceContext(request), request.params.id, request.body.note)),
  );

  app.get(
    '/customers',
    {
      preHandler: read,
      schema: { tags, summary: "The store's customer accounts (SHOP-7)", description: 'With paid order count and total spent.', querystring: CustomerListQuery, response: { 200: CustomerList, ...errors } },
    },
    async (request) => orders.listCustomers(serviceContext(request), request.query),
  );
  app.get(
    '/customers/:id',
    { preHandler: read, schema: { tags, summary: 'A customer with addresses and recent orders', params: Id, response: { 200: CustomerDetail, ...errors } } },
    async (request) => orders.getCustomer(serviceContext(request), request.params.id),
  );
};
