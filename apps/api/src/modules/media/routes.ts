// Media library (MEDIA-STORAGE.md). Dashboard host; anyone who edits the site, content or
// products can upload and manage media. 503 SERVICE_UNAVAILABLE while storage isn't configured.
import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { serviceContext } from '../../lib/context.js';
import { requireAnyPermission, requireDashboardHost, requireMember } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import { CreateUploadInput, MediaAssetResponse, MediaIdParams, MediaList, MediaListQuery, UpdateMediaInput, UploadTicket } from './schemas.js';
import * as media from './service.js';

const tags = [API_TAGS.media];
const NoContent = z.null().describe('No content');
const errors = {
  400: ErrorResponse,
  401: ErrorResponse,
  403: ErrorResponse,
  404: ErrorResponse,
  422: ErrorResponse,
  429: ErrorResponse,
  503: ErrorResponse,
};
const manage = [requireAnyPermission('site.edit', 'content.manage', 'products.manage')];

export const mediaRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireDashboardHost);

  app.post(
    '/media/uploads',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Start an upload: get a signed URL to PUT the file to',
        description:
          'Images (JPEG, PNG, WebP, AVIF, GIF) up to 10 MB, PDFs up to 20 MB; SVG is not accepted yet. Counts towards `storageMb` (403 PLAN_LIMIT_REACHED). ' +
          'PUT the file to `upload.url` with `upload.headers` within 10 minutes, then call `/complete`.',
        body: CreateUploadInput,
        response: { 201: UploadTicket, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await media.createUpload(serviceContext(request), request.server.storage, request.body)),
  );

  app.post(
    '/media/uploads/:mediaId/complete',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Confirm an upload',
        description: 'Checks the stored file. PDFs are ready at once; images stay `pending` until the worker has resized them (a few seconds).',
        params: MediaIdParams,
        response: { 200: MediaAssetResponse, ...errors },
      },
    },
    async (request) => media.completeUpload(serviceContext(request), request.server.storage, request.params.mediaId),
  );

  app.get(
    '/media',
    { preHandler: [requireMember], schema: { tags, summary: 'Media library, newest first', querystring: MediaListQuery, response: { 200: MediaList, ...errors } } },
    async (request) => media.listMedia(serviceContext(request), request.server.storage, request.query),
  );

  app.get(
    '/media/:mediaId',
    { preHandler: [requireMember], schema: { tags, summary: 'One media item', params: MediaIdParams, response: { 200: MediaAssetResponse, ...errors } } },
    async (request) => media.getMedia(serviceContext(request), request.server.storage, request.params.mediaId),
  );

  app.patch(
    '/media/:mediaId',
    {
      preHandler: manage,
      schema: { tags, summary: 'Edit alt text', params: MediaIdParams, body: UpdateMediaInput, response: { 200: MediaAssetResponse, ...errors } },
    },
    async (request) => media.updateMedia(serviceContext(request), request.server.storage, request.params.mediaId, request.body),
  );

  app.delete(
    '/media/:mediaId',
    {
      preHandler: manage,
      schema: {
        tags,
        summary: 'Delete a media item',
        description: 'Hidden at once and stops counting towards storage; the files are removed after 7 days.',
        params: MediaIdParams,
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      await media.deleteMedia(serviceContext(request), request.params.mediaId);
      return reply.code(204).send(null);
    },
  );
};
