import type { Job } from 'bullmq';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import type { EmailTransport } from './email.js';
import { createProcessor } from './processor.js';

function job(name: string, data: unknown): Job {
  return { name, data, id: '1', attemptsMade: 0 } as unknown as Job;
}

describe('job processor', () => {
  const send = vi.fn<EmailTransport['send']>().mockResolvedValue({ messageId: 'm1' });
  const process = createProcessor({
    log: pino({ level: 'silent' }),
    email: { send },
    enqueue: vi.fn(),
    appUrl: 'http://app.brandloomia.test',
    storage: null,
  revalidate: null,
  });

  it('validates the payload and runs the email.send handler', async () => {
    await process(job('email.send', { to: 'a@example.test', subject: 'Hi', text: 'Hello' }));
    expect(send).toHaveBeenCalledWith({ to: 'a@example.test', subject: 'Hi', text: 'Hello' });
  });

  it('rejects invalid payloads before the handler runs', async () => {
    send.mockClear();
    await expect(process(job('email.send', { to: 'nope', subject: '', text: '' }))).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it('fails unknown and unhandled jobs loudly', async () => {
    await expect(process(job('does.not.exist', {}))).rejects.toThrow(/Unknown job/);
    await expect(process(job('tenant.hard-delete', { tenantId: crypto.randomUUID() }))).rejects.toThrow(/No handler/);
  });
});
