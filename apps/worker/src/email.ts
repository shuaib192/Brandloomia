// Email transport. Provider-agnostic until D-4 picks a production provider: any SMTP
// relay works, and EMAIL_PROVIDER=console just logs (no addresses or bodies — IDs only).
import nodemailer from 'nodemailer';
import type { Logger } from 'pino';
import type { Env } from './config.js';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailTransport {
  send(email: OutgoingEmail): Promise<{ messageId: string }>;
}

export function createEmailTransport(env: Env, log: Logger): EmailTransport {
  if (env.EMAIL_PROVIDER === 'console') {
    return {
      async send(email) {
        const messageId = `console-${Date.now()}`;
        log.info({ messageId, subject: email.subject, chars: email.text.length }, 'email (console provider, not sent)');
        return { messageId };
      },
    };
  }

  const smtp = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } } : {}),
  });
  return {
    async send(email) {
      const info = await smtp.sendMail({ from: env.EMAIL_FROM, ...email });
      return { messageId: info.messageId };
    },
  };
}
