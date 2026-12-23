// /internal/sites/*: the tenant site's page loader in `web` calls these server-side over the
// internal network (OVERVIEW.md#1-visitor-opens-a-tenant-site). Caddy never routes /internal
// (SECURITY.md), and they're hidden from /docs. They return published data only.
import {
  ErrorResponse,
  LivePost,
  PublicHostQuery,
  PublicHostResponse,
  PublicPostList,
  PublicPostListQuery,
  PublicSiteResponse,
} from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { API_TAGS } from '../plugins/openapi.js';
import { getLivePost, listLivePosts, resolveHost, resolveSite } from './sites-service.js';

const tags = [API_TAGS.internal];
const errors = { 400: ErrorResponse, 404: ErrorResponse };

export const internalSitesRoutes: FastifyPluginAsyncZod = async (app) => {
  const root = app.appConfig.rootDomain;

  app.get(
    '/internal/sites/host',
    { schema: { tags, summary: 'Whether a business is at this host, or where it moved (TEN-3)', querystring: PublicHostQuery, response: { 200: PublicHostResponse, ...errors } } },
    async (request) => resolveHost(root, request.query.host),
  );

  app.get(
    '/internal/sites/resolve',
    {
      schema: {
        tags,
        summary: 'The live site for a host',
        description: '`live` with the published snapshot (sections the plan lacks removed), `coming-soon`, or `unavailable`. Unknown host: 404.',
        querystring: PublicHostQuery,
        response: { 200: PublicSiteResponse, ...errors },
      },
    },
    async (request) => resolveSite(root, request.query.host, request.log),
  );

  app.get(
    '/internal/sites/posts',
    {
      schema: {
        tags,
        summary: 'Live blog posts for a host, newest first',
        description: '404 unless the site is live and the plan has `blog`. `category` is a published post category slug.',
        querystring: PublicPostListQuery,
        response: { 200: PublicPostList, ...errors },
      },
    },
    async (request) => listLivePosts(root, request.query, request.log),
  );

  app.get(
    '/internal/sites/posts/:slug',
    {
      schema: {
        tags,
        summary: 'One live blog post by its address',
        params: z.object({ slug: z.string().trim().min(1).max(80) }),
        querystring: PublicHostQuery,
        response: { 200: LivePost, ...errors },
      },
    },
    async (request) => getLivePost(root, request.query.host, request.params.slug, request.log),
  );
};
