import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { serviceContext } from '../../lib/context.js';
import { requireDashboardHost, requirePermission, requireTenantSite } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import {
  ContactMessageIdParams,
  ContactMessageList,
  ContactMessageListQuery,
  ContactMessageResponse,
  MessageResponse,
  SendContactMessageInput,
  UpdateContactMessageInput,
} from './schemas.js';
import * as contact from './service.js';

const tags = [API_TAGS.content];
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 429: ErrorResponse };
const manage = [requireDashboardHost, requirePermission('content.manage')];

export const contactRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/storefront/contact-messages',
    {
      preHandler: [requireTenantSite],
      schema: {
        tags,
        summary: 'Send a message from the contact form of a published site',
        description: '5/hour per visitor and 60/hour per site. Emails the owner, if their address is confirmed.',
        body: SendContactMessageInput,
        response: { 201: MessageResponse, ...errors },
      },
    },
    async (request, reply) => {
      await contact.sendContactMessage(serviceContext(request), request.body, request.server.appConfig.appUrl);
      return reply.code(201).send({ message: 'Message sent' });
    },
  );

  app.get(
    '/contact-messages',
    { preHandler: manage, schema: { tags, summary: 'Messages from the contact form, newest first', querystring: ContactMessageListQuery, response: { 200: ContactMessageList, ...errors } } },
    async (request) => contact.listContactMessages(serviceContext(request), request.query),
  );

  app.patch(
    '/contact-messages/:messageId',
    {
      preHandler: manage,
      schema: { tags, summary: 'Mark a message new, read, archived or spam', params: ContactMessageIdParams, body: UpdateContactMessageInput, response: { 200: ContactMessageResponse, ...errors } },
    },
    async (request) => contact.updateContactMessage(serviceContext(request), request.params.messageId, request.body.status),
  );

  app.delete(
    '/contact-messages/:messageId',
    { preHandler: manage, schema: { tags, summary: 'Delete a message for good', params: ContactMessageIdParams, response: { 204: z.null().describe('No content'), ...errors } } },
    async (request, reply) => {
      await contact.deleteContactMessage(serviceContext(request), request.params.messageId);
      return reply.code(204).send(null);
    },
  );
};
