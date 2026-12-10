import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { serviceContext } from '../../lib/context.js';
import { requireCustomer, requireTenantSite } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import {
  CustomerLoginInput,
  CustomerMeResponse,
  CustomerProfileUpdate,
  CustomerSignupInput,
  EmailChangeInput,
  MessageResponse,
  PasswordChangeInput,
  PasswordResetConfirmInput,
  PasswordResetRequestInput,
  TokenInput,
} from './schemas.js';
import * as customers from './service.js';

const tags = [API_TAGS.customers];
const errors = { 400: ErrorResponse, 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse, 429: ErrorResponse };

function deps(request: FastifyRequest, reply: FastifyReply): customers.CustomerDeps {
  const cookie = request.server.sessionCookie;
  return {
    reply,
    cookie,
    // The host the customer is on (subdomain or custom domain), so links come back to it.
    siteUrl: `${cookie.secure ? 'https' : 'http'}://${request.host}`,
    ...(request.headers['user-agent'] ? { userAgent: request.headers['user-agent'] } : {}),
  };
}

// Tenant sites only (tenant from Host). On platform hosts, unknown hosts or inactive tenants: 404.
export const customerRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireTenantSite);

  app.post(
    '/storefront/account/signup',
    {
      schema: {
        tags,
        summary: 'Create a customer account on this store (AUTH-8)',
        description:
          'Logs the customer in (`bl_cust`) and emails a verification link → 201. If the email belongs to a guest who checked out before, emails a link to set a password instead → 202.',
        body: CustomerSignupInput,
        response: { 201: CustomerMeResponse, 202: MessageResponse, ...errors },
      },
    },
    async (request, reply) => {
      const result = await customers.signupCustomer(serviceContext(request), request.body, deps(request, reply));
      return result.kind === 'created'
        ? reply.code(201).send(result.me)
        : reply.code(202).send({ message: result.message });
    },
  );

  app.post(
    '/storefront/account/login',
    {
      schema: {
        tags,
        summary: 'Customer login',
        description: '5 attempts / 15 min per email, 20 per IP; 10 failures lock the account for 30 minutes.',
        body: CustomerLoginInput,
        response: { 200: CustomerMeResponse, ...errors },
      },
    },
    async (request, reply) => customers.loginCustomer(serviceContext(request), request.body, deps(request, reply)),
  );

  app.post(
    '/storefront/account/logout',
    { schema: { tags, summary: 'Customer logout', response: { 200: MessageResponse, ...errors } } },
    async (request, reply) => {
      await customers.logoutCustomer(serviceContext(request), deps(request, reply));
      return { message: 'Logged out' };
    },
  );

  app.get(
    '/storefront/account/me',
    { preHandler: [requireCustomer], schema: { tags, summary: 'Current customer', response: { 200: CustomerMeResponse, ...errors } } },
    async (request) => customers.getCustomerMe(serviceContext(request).db, request.customer!.id),
  );

  app.patch(
    '/storefront/account/me',
    {
      preHandler: [requireCustomer],
      schema: { tags, summary: 'Update name, phone or marketing consent', body: CustomerProfileUpdate, response: { 200: CustomerMeResponse, ...errors } },
    },
    async (request) => customers.updateCustomerProfile(serviceContext(request), request.body),
  );

  app.post(
    '/storefront/account/email/verify',
    { schema: { tags, summary: 'Verify email with the token from the link', body: TokenInput, response: { 200: MessageResponse, ...errors } } },
    async (request) => {
      await customers.verifyCustomerEmail(serviceContext(request), request.body.token);
      return { message: 'Email verified' };
    },
  );

  app.post(
    '/storefront/account/email/resend',
    { preHandler: [requireCustomer], schema: { tags, summary: 'Resend the verification email (3/hour)', response: { 200: MessageResponse, ...errors } } },
    async (request, reply) => {
      await customers.resendCustomerVerification(serviceContext(request), deps(request, reply));
      return { message: 'If your email is unverified, a new link is on its way' };
    },
  );

  app.post(
    '/storefront/account/email/change',
    {
      preHandler: [requireCustomer],
      schema: {
        tags,
        summary: 'Change email address (confirmation link goes to the new address)',
        description: 'Needs the current password. The link (24 h) opens `/account/confirm-email?token=` on this store.',
        body: EmailChangeInput,
        response: { 202: MessageResponse, ...errors },
      },
    },
    async (request, reply) =>
      reply.code(202).send({
        message: await customers.requestCustomerEmailChange(serviceContext(request), request.body, deps(request, reply)),
      }),
  );

  app.post(
    '/storefront/account/email/change/confirm',
    {
      schema: { tags, summary: 'Confirm an email change with the token from the link', body: TokenInput, response: { 200: MessageResponse, ...errors } },
    },
    async (request, reply) => {
      await customers.confirmCustomerEmailChange(serviceContext(request), request.body.token, deps(request, reply));
      return { message: 'Email address updated' };
    },
  );

  app.post(
    '/storefront/account/password/forgot',
    {
      schema: {
        tags,
        summary: 'Email a reset link (or, for guests, a link to set a password)',
        description: 'Always 202 with the same message, whether or not the account exists.',
        body: PasswordResetRequestInput,
        response: { 202: MessageResponse, ...errors },
      },
    },
    async (request, reply) =>
      reply.code(202).send({
        message: await customers.requestCustomerPasswordReset(serviceContext(request), request.body.email, deps(request, reply)),
      }),
  );

  app.post(
    '/storefront/account/password/reset',
    {
      schema: {
        tags,
        summary: 'Set a password with a reset or claim token',
        description: 'Signs out every session; the customer logs in with the new password.',
        body: PasswordResetConfirmInput,
        response: { 200: MessageResponse, ...errors },
      },
    },
    async (request, reply) => {
      await customers.confirmCustomerPasswordReset(serviceContext(request), request.body, deps(request, reply));
      return { message: 'Password set. Log in with your new password.' };
    },
  );

  app.post(
    '/storefront/account/password/change',
    {
      preHandler: [requireCustomer],
      schema: { tags, summary: 'Change password (signs out other devices)', body: PasswordChangeInput, response: { 200: MessageResponse, ...errors } },
    },
    async (request, reply) => {
      await customers.changeCustomerPassword(serviceContext(request), request.body, deps(request, reply));
      return { message: 'Password changed' };
    },
  );
};
