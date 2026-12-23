import { ErrorResponse, MarketingSeo } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { API_TAGS } from '../../plugins/openapi.js';
import { getMarketingSeo } from '../admin/console-service.js';

// Public: brandloomia.com's pages read their SEO defaults and sitemap exclusions here (ADM-7).
export const marketingRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/marketing/seo',
    {
      schema: {
        tags: [API_TAGS.marketing],
        summary: 'Marketing site SEO settings (ADM-7)',
        description: 'Default title, title template, description, share image and indexing switch, plus paths to leave out of sitemap.xml. Set by admins.',
        response: { 200: MarketingSeo, 429: ErrorResponse },
      },
    },
    async () => getMarketingSeo(),
  );
};
