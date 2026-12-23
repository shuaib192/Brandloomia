// Messages visitors send from a tenant site's contact section.
import { z } from 'zod';
import { ListQuery } from './pagination.js';

export const CONTACT_MESSAGE_STATUSES = ['new', 'read', 'archived', 'spam'] as const;
export const ContactMessageStatus = z.enum(CONTACT_MESSAGE_STATUSES);
export type ContactMessageStatus = z.infer<typeof ContactMessageStatus>;

export const SendContactMessageInput = z
  .object({
    name: z.string().trim().min(1, 'Enter your name').max(100),
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254)),
    phone: z.string().trim().max(30).optional(),
    message: z.string().trim().min(2, 'Write a message').max(3000),
    /** A field people never see. Bots fill it in, and their message is dropped. */
    website: z.string().max(500).optional(),
  })
  .meta({ id: 'SendContactMessageInput' });
export type SendContactMessageInput = z.infer<typeof SendContactMessageInput>;

export const ContactMessageResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    email: z.string(),
    phone: z.string().nullable(),
    message: z.string(),
    status: ContactMessageStatus,
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'ContactMessageResponse' });
export type ContactMessageResponse = z.infer<typeof ContactMessageResponse>;

export const ContactMessageListQuery = ListQuery.extend({ status: ContactMessageStatus.optional() });
export type ContactMessageListQuery = z.infer<typeof ContactMessageListQuery>;

export const ContactMessageList = z
  .object({ items: z.array(ContactMessageResponse), nextCursor: z.uuid().nullable() })
  .meta({ id: 'ContactMessageList' });
export type ContactMessageList = z.infer<typeof ContactMessageList>;

export const UpdateContactMessageInput = z.object({ status: ContactMessageStatus }).meta({ id: 'UpdateContactMessageInput' });
export type UpdateContactMessageInput = z.infer<typeof UpdateContactMessageInput>;
