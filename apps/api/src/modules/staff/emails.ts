// Staff invitation email (AUTH-9). Links to the dashboard page /accept-invite, which calls
// GET /api/staff-invitations/preview then POST /api/staff-invitations/accept.
import { enqueue } from '../../lib/queue.js';

export async function sendStaffInvitationEmail(
  to: string,
  input: { tenantName: string; inviterName: string; appUrl: string; token: string },
): Promise<void> {
  const link = `${input.appUrl}/accept-invite?token=${encodeURIComponent(input.token)}`;
  await enqueue(
    'email.send',
    {
      to,
      subject: `${input.inviterName} invited you to manage ${input.tenantName} on Brandloomia`,
      text: `${input.inviterName} invited you to join ${input.tenantName} on Brandloomia.\n\nAccept the invitation (expires in 7 days):\n${link}\n\nIf you weren't expecting this, ignore this email.`,
    },
    { removeOnComplete: true },
  );
}
