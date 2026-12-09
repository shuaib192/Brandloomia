// Plain-text transactional emails for auth (NOT-1). HTML/React Email templates come later.
// Links point at dashboard pages the frontend serves: /verify-email and /reset-password.
import { enqueue } from '../../lib/queue.js';

// Token links: drop the job from Redis as soon as it's sent.
const TOKEN_EMAIL = { removeOnComplete: true } as const;

export async function sendVerificationEmail(to: string, appUrl: string, token: string): Promise<void> {
  const link = `${appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  await enqueue(
    'email.send',
    {
      to,
      subject: 'Verify your email for Brandloomia',
      text: `Welcome to Brandloomia!\n\nConfirm your email address to publish your site and accept payments:\n${link}\n\nThis link expires in 24 hours. If you didn't sign up, ignore this email.`,
    },
    TOKEN_EMAIL,
  );
}

export async function sendPasswordResetEmail(to: string, appUrl: string, token: string): Promise<void> {
  const link = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;
  await enqueue(
    'email.send',
    {
      to,
      subject: 'Reset your Brandloomia password',
      text: `Someone asked to reset the password for this email.\n\nReset it here (expires in 1 hour):\n${link}\n\nIf this wasn't you, ignore this email — your password won't change.`,
    },
    TOKEN_EMAIL,
  );
}

export async function sendPasswordChangedEmail(to: string): Promise<void> {
  await enqueue('email.send', {
    to,
    subject: 'Your Brandloomia password was changed',
    text: "Your password was just changed and you've been signed out of your other devices.\n\nIf this wasn't you, reset your password immediately and contact support.",
  });
}
