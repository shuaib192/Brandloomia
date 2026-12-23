import { z } from 'zod';

export {
  ContactMessageList,
  ContactMessageListQuery,
  ContactMessageResponse,
  MessageResponse,
  SendContactMessageInput,
  UpdateContactMessageInput,
} from '@brandloomia/shared';

export const ContactMessageIdParams = z.object({ messageId: z.uuid() });
