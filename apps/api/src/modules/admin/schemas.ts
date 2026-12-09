import { z } from 'zod';

export {
  AdminListResponse,
  AdminLoginInput,
  AdminMeResponse,
  AdminSummary,
  CreateAdminInput,
  ImpersonateInput,
  ImpersonationStartResponse,
  MessageResponse,
  PasswordChangeInput,
  UpdateAdminInput,
} from '@brandloomia/shared';

export const TenantIdParams = z.object({ tenantId: z.uuid() });
export const AdminIdParams = z.object({ adminId: z.uuid() });
export const UserIdParams = z.object({ userId: z.uuid() });
