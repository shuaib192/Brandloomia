import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { forbidImpersonation, requireDashboardHost, requireUser } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import {
  EmailChangeInput,
  LoginInput,
  MeResponse,
  MessageResponse,
  PasswordChangeInput,
  PasswordResetConfirmInput,
  PasswordResetRequestInput,
  SignupInput,
  SwitchTenantInput,
  TokenInput,
  UpdateProfileInput,
} from './schemas.js';
import * as auth from './service.js';
import { AppError } from '../../lib/errors.js';

const tags = [API_TAGS.auth];
const errors = { 400: ErrorResponse, 401: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 429: ErrorResponse };

function deps(request: FastifyRequest, reply: FastifyReply): auth.AuthDeps {
  const { rootDomain, appUrl } = request.server.appConfig;
  return {
    reply,
    cookie: request.server.sessionCookie,
    rootDomain,
    appUrl,
    ip: request.ip,
    ...(request.headers['user-agent'] ? { userAgent: request.headers['user-agent'] } : {}),
  };
}

// All auth routes live on the dashboard host (app.<root>), where the host-only bl_session cookie is.
export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireDashboardHost);

  app.post(
    '/auth/signup',
    {
      schema: {
        tags,
        summary: 'Sign up and create the first tenant (AUTH-1, TEN-1)',
        description: 'Creates the user, their tenant + subdomain, logs them in (sets `bl_session`) and emails a verification link.',
        body: SignupInput,
        response: { 201: MeResponse, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await auth.signup(request.body, deps(request, reply))),
  );

  app.post(
    '/auth/login',
    {
      schema: {
        tags,
        summary: 'Log in (AUTH-1, AUTH-10)',
        description: '5 attempts / 15 min per email, 20 / 15 min per IP; 10 failures lock the account for 30 minutes.',
        body: LoginInput,
        response: { 200: MeResponse, ...errors },
      },
    },
    async (request, reply) => auth.login(request.body, deps(request, reply)),
  );

  app.post(
    '/auth/logout',
    { preHandler: [requireUser], schema: { tags, summary: 'Log out this session', response: { 200: MessageResponse, ...errors } } },
    async (request, reply) => {
      await auth.logout(request.session!, deps(request, reply));
      return { message: 'Logged out' };
    },
  );

  app.post(
    '/auth/logout-all',
    { preHandler: [requireUser, forbidImpersonation], schema: { tags, summary: 'Log out everywhere', response: { 200: MessageResponse, ...errors } } },
    async (request, reply) => {
      await auth.logoutEverywhere(request.session!.userId, request.session!.id, deps(request, reply));
      return { message: 'Logged out of all devices' };
    },
  );

  app.get(
    '/auth/me',
    { preHandler: [requireUser], schema: { tags, summary: 'Current user, their tenants and the active tenant', response: { 200: MeResponse, ...errors } } },
    async (request) =>
      auth.getMe(request.session!.userId, request.tenant?.id ?? null, request.session!.impersonatedBy !== null),
  );

  app.patch(
    '/auth/me',
    { preHandler: [requireUser], schema: { tags, summary: 'Update your name', body: UpdateProfileInput, response: { 200: MeResponse, ...errors } } },
    async (request) =>
      auth.updateProfile(request.session!.userId, request.body.name, request.tenant?.id ?? null, request.session!.impersonatedBy !== null),
  );

  app.post(
    '/auth/email/change',
    {
      preHandler: [requireUser, forbidImpersonation],
      schema: {
        tags,
        summary: 'Change email address (sends a confirmation link to the new address)',
        description: 'Needs the current password. Nothing changes until the link (24 h) is opened at `/confirm-email-change?token=`.',
        body: EmailChangeInput,
        response: { 202: MessageResponse, ...errors },
      },
    },
    async (request, reply) =>
      reply.code(202).send({
        message: await auth.requestEmailChange(request.session!.userId, request.body, request.server.appConfig.appUrl),
      }),
  );

  app.post(
    '/auth/email/change/confirm',
    {
      schema: {
        tags,
        summary: 'Confirm an email change with the token from the link',
        description: 'Switches the email, marks it verified and notifies the old address. 409 if someone took the address meanwhile.',
        body: TokenInput,
        response: { 200: MessageResponse, ...errors },
      },
    },
    async (request) => {
      await auth.confirmEmailChange(request.body.token, request.ip);
      return { message: 'Email address updated' };
    },
  );

  app.post(
    '/auth/active-tenant',
    {
      // An impersonation session is pinned to the tenant the admin opened.
      preHandler: [requireUser, forbidImpersonation],
      schema: { tags, summary: "Switch the dashboard's active tenant", body: SwitchTenantInput, response: { 200: MeResponse, ...errors } },
    },
    async (request) => {
      await auth.switchActiveTenant(request.session!.userId, request.session!.id, request.body.tenantId);
      return auth.getMe(request.session!.userId, request.body.tenantId, request.session!.impersonatedBy !== null);
    },
  );

  app.post(
    '/auth/email/verify',
    { schema: { tags, summary: 'Verify email with the token from the link (AUTH-2)', body: TokenInput, response: { 200: MessageResponse, ...errors } } },
    async (request) => {
      await auth.verifyEmail(request.body.token);
      return { message: 'Email verified' };
    },
  );

  app.post(
    '/auth/email/resend',
    { preHandler: [requireUser, forbidImpersonation], schema: { tags, summary: 'Resend the verification email (3/hour)', response: { 200: MessageResponse, ...errors } } },
    async (request) => {
      await auth.resendVerification(request.session!.userId, request.server.appConfig.appUrl);
      return { message: 'If your email is unverified, a new link is on its way' };
    },
  );

  app.post(
    '/auth/password/forgot',
    {
      schema: {
        tags,
        summary: 'Request a password reset email (AUTH-3)',
        description: 'Always returns 202 with the same message, whether or not the account exists.',
        body: PasswordResetRequestInput,
        response: { 202: MessageResponse, ...errors },
      },
    },
    async (request, reply) =>
      reply.code(202).send({ message: await auth.requestPasswordReset(request.body.email, request.server.appConfig.appUrl) }),
  );

  app.post(
    '/auth/password/reset',
    {
      schema: {
        tags,
        summary: 'Set a new password with the reset token (AUTH-3)',
        description: 'Signs out every session; the user logs in again with the new password.',
        body: PasswordResetConfirmInput,
        response: { 200: MessageResponse, ...errors },
      },
    },
    async (request) => {
      await auth.confirmPasswordReset(request.body.token, request.body.password, request.ip);
      return { message: 'Password updated. Log in with your new password.' };
    },
  );

  app.post(
    '/auth/password/change',
    {
      preHandler: [requireUser, forbidImpersonation],
      schema: { tags, summary: 'Change password (signs out other sessions)', body: PasswordChangeInput, response: { 200: MessageResponse, ...errors } },
    },
    async (request) => {
      await auth.changePassword(request.session!.userId, request.session!.id, request.body, request.ip);
      return { message: 'Password changed' };
    },
  );

  app.post(
    '/auth/impersonation',
    {
      schema: {
        tags,
        summary: 'Open an impersonation session from the admin link (ADM-1)',
        description:
          'The admin app gives the admin a one-time link to `/impersonate?token=…` on the dashboard; that page posts the token here. Sets a 30-minute `bl_session` that never slides. Password/email changes, payments and payout details are blocked during it.',
        body: TokenInput,
        response: { 200: MeResponse, ...errors },
      },
    },
    async (request, reply) => auth.openImpersonatedSession(request.body.token, deps(request, reply)),
  );

  app.post(
    '/auth/impersonation/end',
    {
      preHandler: [requireUser],
      schema: { tags, summary: 'End impersonation (the red banner "End" button)', response: { 200: MessageResponse, ...errors } },
    },
    async (request, reply) => {
      if (!request.session!.impersonatedBy) throw new AppError('NOT_FOUND', 'Not found');
      await auth.logout(request.session!, deps(request, reply));
      return { message: 'Impersonation ended' };
    },
  );
};
