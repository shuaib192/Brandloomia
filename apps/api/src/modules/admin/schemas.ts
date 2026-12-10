import { z } from 'zod';

export {
  AdminListResponse,
  AdminLoginInput,
  AdminPlan,
  AdminPlanList,
  AssignMembershipInput,
  CreatePlanInput,
  MembershipSummary,
  UpdatePlanInput,
  AdminMeResponse,
  AdminSummary,
  CreateAdminInput,
  ImpersonateInput,
  ImpersonationStartResponse,
  MessageResponse,
  PasswordChangeInput,
  SetAdminPasswordInput,
  UpdateAdminInput,
} from '@brandloomia/shared';

export const TenantIdParams = z.object({ tenantId: z.uuid() });
export const AdminIdParams = z.object({ adminId: z.uuid() });
export const UserIdParams = z.object({ userId: z.uuid() });
export const PlanIdParams = z.object({ planId: z.uuid() });
