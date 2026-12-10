import { ErrorResponse, SetTrialPlanInput, TrialPlanResponse } from '@brandloomia/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { requireAdmin, requireAdminHost } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import {
  AdminIdParams,
  AdminListResponse,
  AdminLoginInput,
  AdminMeResponse,
  AdminPlan,
  AdminPlanList,
  AssignMembershipInput,
  CreatePlanInput,
  MembershipSummary,
  PlanIdParams,
  UpdatePlanInput,
  AdminSummary,
  CreateAdminInput,
  ImpersonateInput,
  ImpersonationStartResponse,
  MessageResponse,
  PasswordChangeInput,
  SetAdminPasswordInput,
  TenantIdParams,
  UpdateAdminInput,
  UserIdParams,
} from './schemas.js';
import * as plans from './plans-service.js';
import * as admin from './service.js';

const tags = [API_TAGS.admin];
const errors = {
  400: ErrorResponse,
  401: ErrorResponse,
  403: ErrorResponse,
  404: ErrorResponse,
  409: ErrorResponse,
  422: ErrorResponse,
  429: ErrorResponse,
};

function deps(request: FastifyRequest, reply: FastifyReply): admin.AdminDeps {
  return {
    reply,
    cookie: request.server.sessionCookie,
    ip: request.ip,
    ...(request.headers['user-agent'] ? { userAgent: request.headers['user-agent'] } : {}),
  };
}

function actor(request: FastifyRequest): admin.AdminActor {
  const s = request.adminSession!;
  return { adminId: s.admin.id, sessionId: s.id, ip: request.ip };
}

// Served on admin.<root> only (bl_admin cookie); 404 on every other host. AUTH-6.
export const adminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireAdminHost);

  app.post(
    '/admin/auth/login',
    {
      schema: {
        tags,
        summary: 'Admin login (AUTH-6)',
        description:
          '12-hour session in `bl_admin`. 5 attempts / 15 min per email, 10 per IP; 5 failures lock the account for 30 minutes. TOTP 2FA is deferred.',
        body: AdminLoginInput,
        response: { 200: AdminMeResponse, ...errors },
      },
    },
    async (request, reply) => admin.adminLogin(request.body, deps(request, reply)),
  );

  app.post(
    '/admin/auth/logout',
    { preHandler: [requireAdmin], schema: { tags, summary: 'Admin logout', response: { 200: MessageResponse, ...errors } } },
    async (request, reply) => {
      await admin.adminLogout(request.adminSession!.id, deps(request, reply));
      return { message: 'Logged out' };
    },
  );

  app.get(
    '/admin/auth/me',
    { preHandler: [requireAdmin], schema: { tags, summary: 'Current admin', response: { 200: AdminMeResponse, ...errors } } },
    async (request) => ({ admin: request.adminSession!.admin }),
  );

  app.post(
    '/admin/auth/password/change',
    {
      preHandler: [requireAdmin],
      schema: { tags, summary: "Change the admin's password (ends other admin sessions)", body: PasswordChangeInput, response: { 200: MessageResponse, ...errors } },
    },
    async (request) => {
      await admin.changeAdminPassword(actor(request), request.body);
      return { message: 'Password changed' };
    },
  );

  app.get(
    '/admin/admins',
    { preHandler: [requireAdmin], schema: { tags, summary: 'List admins', response: { 200: AdminListResponse, ...errors } } },
    async () => ({ items: await admin.listAdmins() }),
  );

  app.post(
    '/admin/admins',
    {
      preHandler: [requireAdmin],
      schema: { tags, summary: 'Create an admin (admins are never self-registered)', body: CreateAdminInput, response: { 201: AdminSummary, ...errors } },
    },
    async (request, reply) => reply.code(201).send(await admin.createAdmin(request.body, actor(request))),
  );

  app.patch(
    '/admin/admins/:adminId',
    {
      preHandler: [requireAdmin],
      schema: {
        tags,
        summary: 'Deactivate or reactivate an admin',
        description: 'Deactivating ends their sessions at once. You cannot deactivate yourself (422).',
        params: AdminIdParams,
        body: UpdateAdminInput,
        response: { 200: AdminSummary, ...errors },
      },
    },
    async (request) => admin.setAdminActive(actor(request), request.params.adminId, request.body.isActive),
  );

  app.post(
    '/admin/admins/:adminId/password',
    {
      preHandler: [requireAdmin],
      schema: {
        tags,
        summary: "Set another admin's password",
        description: 'For an admin who forgot theirs. Clears their lockout and ends their sessions. Not for yourself (422).',
        params: AdminIdParams,
        body: SetAdminPasswordInput,
        response: { 200: MessageResponse, ...errors },
      },
    },
    async (request) => {
      await admin.setAdminPassword(actor(request), request.params.adminId, request.body.newPassword);
      return { message: 'Password set' };
    },
  );

  app.post(
    '/admin/tenants/:tenantId/impersonations',
    {
      preHandler: [requireAdmin],
      schema: {
        tags,
        summary: 'Start viewing a tenant as its owner (ADM-1)',
        description:
          'Requires a reason (audited). Returns a one-time dashboard link valid for 2 minutes; opening it starts a 30-minute session as the owner with password/email changes, payments and payout details blocked.',
        params: TenantIdParams,
        body: ImpersonateInput,
        response: { 201: ImpersonationStartResponse, ...errors },
      },
    },
    async (request, reply) =>
      reply
        .code(201)
        .send(await admin.startImpersonation(actor(request), request.params.tenantId, request.body.reason, request.server.appConfig.appUrl)),
  );

  app.post(
    '/admin/users/:userId/password-reset',
    {
      preHandler: [requireAdmin],
      schema: { tags, summary: 'Email a user a password reset link (ADM-1)', params: UserIdParams, response: { 202: MessageResponse, ...errors } },
    },
    async (request, reply) => {
      await admin.sendUserPasswordReset(actor(request), request.params.userId, request.server.appConfig.appUrl);
      return reply.code(202).send({ message: 'Password reset email sent' });
    },
  );

  // ─── Plans (ADM-2) and manual assignment (BILL-6) ──────────────────────────

  app.get(
    '/admin/plans',
    { preHandler: [requireAdmin], schema: { tags, summary: 'All plans, including private and inactive (ADM-2)', response: { 200: AdminPlanList, ...errors } } },
    async () => ({ items: await plans.listPlans() }),
  );

  app.post(
    '/admin/plans',
    {
      preHandler: [requireAdmin],
      schema: {
        tags,
        summary: 'Create a plan (ADM-2)',
        description: 'The key is permanent. There is no free plan: new businesses trial the plan set with PUT /admin/trial-plan.',
        body: CreatePlanInput,
        response: { 201: AdminPlan, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await plans.createPlan(actor(request), request.body)),
  );

  app.patch(
    '/admin/plans/:planId',
    {
      preHandler: [requireAdmin],
      schema: {
        tags,
        summary: 'Edit a plan (ADM-2)',
        description: 'Applies to every tenant on the plan within a minute. Lowering a limit never deletes anything.',
        params: PlanIdParams,
        body: UpdatePlanInput,
        response: { 200: AdminPlan, ...errors },
      },
    },
    async (request) => plans.updatePlan(actor(request), request.params.planId, request.body),
  );

  app.get(
    '/admin/trial-plan',
    { preHandler: [requireAdmin], schema: { tags, summary: 'The plan new businesses trial', response: { 200: TrialPlanResponse, ...errors } } },
    async () => plans.getTrialPlan(),
  );

  app.put(
    '/admin/trial-plan',
    {
      preHandler: [requireAdmin],
      schema: {
        tags,
        summary: 'Set the plan new businesses trial',
        description: 'An active plan with `trialDays` > 0; the trial lasts that many days. `null` turns trials off. Running trials are unchanged. Audited.',
        body: SetTrialPlanInput,
        response: { 200: TrialPlanResponse, ...errors },
      },
    },
    async (request) => plans.setTrialPlan(actor(request), request.body),
  );

  app.post(
    '/admin/tenants/:tenantId/memberships',
    {
      preHandler: [requireAdmin],
      schema: {
        tags,
        summary: 'Put a tenant on a plan manually (BILL-6)',
        description: 'Cancels the current membership and starts an active one, by default for one plan term. Audited.',
        params: TenantIdParams,
        body: AssignMembershipInput,
        response: { 201: MembershipSummary, ...errors },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await plans.assignMembership(actor(request), request.params.tenantId, request.body)),
  );
};
