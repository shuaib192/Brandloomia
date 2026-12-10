// Customer emails carry the tenant's name and the tenant's site in links (NOT-2). The job
// carries tenantId so the worker can add the tenant's logo and colour once HTML templates land.
// Links point at storefront pages the templates serve under /account/.
import { enqueue } from '../../lib/queue.js';

const TOKEN_EMAIL = { removeOnComplete: true } as const;

export interface Branding {
  tenantId: string;
  tenantName: string;
  siteUrl: string;
}

export async function sendCustomerVerificationEmail(to: string, b: Branding, token: string): Promise<void> {
  const link = `${b.siteUrl}/account/verify-email?token=${encodeURIComponent(token)}`;
  await enqueue(
    'email.send',
    {
      to,
      tenantId: b.tenantId,
      subject: `Confirm your email for ${b.tenantName}`,
      text: `Thanks for creating an account with ${b.tenantName}.\n\nConfirm your email address:\n${link}\n\nThis link expires in 24 hours. If you didn't sign up, ignore this email.`,
    },
    TOKEN_EMAIL,
  );
}

export async function sendCustomerResetEmail(to: string, b: Branding, token: string): Promise<void> {
  const link = `${b.siteUrl}/account/reset-password?token=${encodeURIComponent(token)}`;
  await enqueue(
    'email.send',
    {
      to,
      tenantId: b.tenantId,
      subject: `Reset your ${b.tenantName} password`,
      text: `Someone asked to reset the password for your ${b.tenantName} account.\n\nReset it here (expires in 1 hour):\n${link}\n\nIf this wasn't you, ignore this email.`,
    },
    TOKEN_EMAIL,
  );
}

/** Guests (checked out without a password) set one to turn their orders into an account. */
export async function sendCustomerClaimEmail(to: string, b: Branding, token: string): Promise<void> {
  const link = `${b.siteUrl}/account/reset-password?token=${encodeURIComponent(token)}`;
  await enqueue(
    'email.send',
    {
      to,
      tenantId: b.tenantId,
      subject: `Finish setting up your ${b.tenantName} account`,
      text: `You've ordered from ${b.tenantName} before. Set a password to see your orders and check out faster:\n${link}\n\nThis link expires in 24 hours. If you didn't ask for this, ignore this email.`,
    },
    TOKEN_EMAIL,
  );
}

export async function sendCustomerPasswordChangedEmail(to: string, b: Branding): Promise<void> {
  await enqueue('email.send', {
    to,
    tenantId: b.tenantId,
    subject: `Your ${b.tenantName} password was changed`,
    text: `The password for your ${b.tenantName} account was just changed and your other devices were signed out.\n\nIf this wasn't you, reset your password straight away.`,
  });
}

export async function sendCustomerEmailChangeConfirmation(to: string, b: Branding, token: string): Promise<void> {
  const link = `${b.siteUrl}/account/confirm-email?token=${encodeURIComponent(token)}`;
  await enqueue(
    'email.send',
    {
      to,
      tenantId: b.tenantId,
      subject: `Confirm your new email for ${b.tenantName}`,
      text: `Confirm that you want to use this address for your ${b.tenantName} account:\n${link}\n\nThis link expires in 24 hours. If you didn't ask for this, ignore this email.`,
    },
    TOKEN_EMAIL,
  );
}

export async function sendCustomerEmailChangedNotice(to: string, b: Branding): Promise<void> {
  await enqueue('email.send', {
    to,
    tenantId: b.tenantId,
    subject: `Your ${b.tenantName} email address was changed`,
    text: `The email address on your ${b.tenantName} account was just changed. If this wasn't you, contact the store straight away.`,
  });
}
