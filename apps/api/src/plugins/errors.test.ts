import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';

const echoRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/echo',
    { schema: { body: z.object({ name: z.string().min(1), priceMinor: z.number().int().positive() }) } },
    async (request) => request.body,
  );
};

describe('error handling', () => {
  it('returns VALIDATION_FAILED with fieldErrors for invalid bodies', async () => {
    const app = await buildApp({ logLevel: 'silent' });
    await app.register(echoRoutes);

    const res = await app.inject({ method: 'POST', url: '/echo', payload: { name: '', priceMinor: -5 } });

    expect(res.statusCode).toBe(400);
    const { error } = ErrorResponse.parse(res.json());
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details?.fieldErrors).toMatchObject({
      name: [expect.any(String)],
      priceMinor: [expect.any(String)],
    });
    await app.close();
  });
});
