import type { JobHandler } from './types.js';

// Idempotency: BullMQ retries only failed attempts; sendMail either succeeds or throws.
export const emailSend: JobHandler<'email.send'> = async (payload, { email, log }) => {
  const { messageId } = await email.send(payload);
  log.info({ messageId, tenantId: payload.tenantId }, 'email sent');
};
