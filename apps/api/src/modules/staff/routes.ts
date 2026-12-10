import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { serviceContext } from '../../lib/context.js';
import { requireDashboardHost, requireFeature, requireMember, requireOwner } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import {
  AcceptInvitationInput,
  InvitationIdParams,
  InvitationPreviewResponse,
  InvitationTokenQuery,
  InviteStaffInput,
  MeResponse,
  MessageResponse,
  StaffInvitationList,
  StaffInvitationSummary,
  StaffList,
  StaffMember,
  UpdateStaffInput,
  UserIdParams,
} from './schemas.js';
import * as staff from './service.js';

const tags = [API_TAGS.staff];
const NoContent = z.null().describe('No content');
const errors = {
  400: ErrorResponse,
  401: ErrorResponse,
  403: ErrorResponse,
  404: ErrorResponse,
  409: ErrorResponse,
  422: ErrorResponse,
  429: ErrorResponse,
};

// Dashboard host only. Managing staff is owner-only and never grantable (AUTH.md).
export const staffRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireDashboardHost);

  app.get(
    '/staff',
    { preHandler: [requireOwner], schema: { tags, summary: 'List the team (owner and staff)', response: { 200: StaffList, ...errors } } },
    async (request) => ({ items: await staff.listStaff(serviceContext(request)) }),
  );

  app.patch(
    '/staff/:userId',
    {
      preHandler: [requireOwner],
      schema: { tags, summary: "Change a staff member's permissions", params: UserIdParams, body: UpdateStaffInput, response: { 200: StaffMember, ...errors } },
    },
    async (request) => staff.updateStaffPermissions(serviceContext(request), request.params.userId, request.body.permissions),
  );

  app.delete(
    '/staff/:userId',
    {
      preHandler: [requireOwner],
      schema: { tags, summary: 'Remove a staff member (access ends at once)', params: UserIdParams, response: { 204: NoContent, ...errors } },
    },
    async (request, reply) => {
      await staff.removeStaff(serviceContext(request), request.params.userId);
      return reply.code(204).send(null);
    },
  );

  app.post(
    '/staff/leave',
    {
      preHandler: [requireMember],
      schema: {
        tags,
        summary: 'Leave the active team (staff only)',
        description: 'The owner gets 422. Your other tenants are unaffected; the dashboard has no active tenant afterwards.',
        response: { 200: MessageResponse, ...errors },
      },
    },
    async (request) => {
      await staff.leaveTeam(serviceContext(request));
      return { message: 'You left the team' };
    },
  );

  app.get(
    '/staff-invitations',
    { preHandler: [requireOwner], schema: { tags, summary: 'Pending invitations', response: { 200: StaffInvitationList, ...errors } } },
    async (request) => ({ items: await staff.listInvitations(serviceContext(request)) }),
  );

  app.post(
    '/staff-invitations',
    {
      preHandler: [requireOwner, requireFeature('staff')],
      schema: {
        tags,
        summary: 'Invite someone by email with a permission set (AUTH-9)',
        description:
          'Emails a 7-day link to `/accept-invite`. Re-inviting the same email replaces the pending invitation. 20/hour per tenant. ' +
          'Needs the `staff` feature; pending invitations count towards `staffSeats` (403 PLAN_LIMIT_REACHED).',
        body: InviteStaffInput,
        response: { 201: StaffInvitationSummary, ...errors },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await staff.inviteStaff(serviceContext(request), request.body, request.server.appConfig.appUrl)),
  );

  app.delete(
    '/staff-invitations/:invitationId',
    {
      preHandler: [requireOwner],
      schema: { tags, summary: 'Revoke a pending invitation', params: InvitationIdParams, response: { 204: NoContent, ...errors } },
    },
    async (request, reply) => {
      await staff.revokeInvitation(serviceContext(request), request.params.invitationId);
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/staff-invitations/preview',
    {
      schema: {
        tags,
        summary: 'Show an invitation before accepting it',
        description: '`accountExists` tells the page whether to ask the invitee to log in or to set a password.',
        querystring: InvitationTokenQuery,
        response: { 200: InvitationPreviewResponse, ...errors },
      },
    },
    async (request) => staff.previewInvitation(request.query.token, request.ip),
  );

  app.post(
    '/staff-invitations/accept',
    {
      schema: {
        tags,
        summary: 'Accept an invitation and join the team as staff',
        description:
          'Existing accounts must be logged in as the invited email. New invitees send `name` and `password`; the account is created (email already verified by the link) and logged in.',
        body: AcceptInvitationInput,
        response: { 200: MeResponse, ...errors },
      },
    },
    async (request, reply) =>
      staff.acceptInvitation(request.body, request.session, {
        reply,
        cookie: request.server.sessionCookie,
        ip: request.ip,
        ...(request.headers['user-agent'] ? { userAgent: request.headers['user-agent'] } : {}),
      }),
  );
};
