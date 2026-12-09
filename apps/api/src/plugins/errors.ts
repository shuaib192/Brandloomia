import { errorBody, type ErrorCode } from '@brandloomia/shared';
import * as Sentry from '@sentry/node';
import type { FastifyError, FastifyInstance, FastifySchemaValidationError } from 'fastify';
import { AppError, codeForStatus } from '../lib/errors.js';

// Every error leaves the API in one shape — docs/engineering/CONVENTIONS.md#error-shape-always.
export function errorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send(errorBody('NOT_FOUND', 'Not found'));
  });

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send(errorBody(error.code, error.message, error.details));
    }

    if ('validation' in error && error.validation) {
      return reply.code(400).send(
        errorBody('VALIDATION_FAILED', 'Request validation failed', {
          fieldErrors: toFieldErrors(error.validation),
        }),
      );
    }

    // Unique-constraint race (e.g. two signups claiming one slug at once) → 409, not 500.
    if ((error as { code?: unknown }).code === 'P2002') {
      return reply.code(409).send(errorBody('CONFLICT', 'That already exists'));
    }

    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, 'unhandled error');
      Sentry.captureException(error); // no-op unless SENTRY_DSN is set
      return reply.code(500).send(errorBody('INTERNAL_ERROR', 'Something went wrong'));
    }

    // Other 4xx (rate limit, malformed JSON, …) map their status to our codes.
    const code = (error.code as ErrorCode | undefined) === 'RATE_LIMITED' ? 'RATE_LIMITED' : codeForStatus(status);
    return reply.code(status).send(errorBody(code, error.message));
  });
}

// `/address/city` → `address.city`; errors on the whole input go under `_root`.
function toFieldErrors(validation: FastifySchemaValidationError[]): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of validation) {
    const field = issue.instancePath.replace(/^\//, '').replaceAll('/', '.') || '_root';
    (fieldErrors[field] ??= []).push(issue.message ?? 'Invalid value');
  }
  return fieldErrors;
}
