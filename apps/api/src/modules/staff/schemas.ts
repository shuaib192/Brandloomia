import { z } from 'zod';

export {
  AcceptInvitationInput,
  InvitationPreviewResponse,
  InviteStaffInput,
  MeResponse,
  MessageResponse,
  StaffInvitationList,
  StaffInvitationSummary,
  StaffList,
  StaffMember,
  UpdateStaffInput,
} from '@brandloomia/shared';

export const UserIdParams = z.object({ userId: z.uuid() });
export const InvitationIdParams = z.object({ invitationId: z.uuid() });
export const InvitationTokenQuery = z.object({ token: z.string().min(20).max(200) });
