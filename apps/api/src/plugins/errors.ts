import { errorBody } from '@brandloomia/shared';
import type { FastifyError, FastifyInstance } from 'fastify';

// Every error leaves the API in one shape — docs/engineering/CONVENTIONS.md#error-shape-always.
export function errorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send(errorBody('NOT_FOUND', 'Not found'));
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.validation) {
      return reply
        .code(400)
        .send(errorBody('VALIDATION_FAILED', 'Request validation failed', { issues: error.validation }));
    }

    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, 'unhandled error');
      return reply.code(500).send(errorBody('INTERNAL_ERROR', 'Something went wrong'));
    }

    // Unmapped 4xx from Fastify itself (e.g. malformed JSON body).
    return reply.code(status).send(errorBody('VALIDATION_FAILED', error.message));
  });
}
