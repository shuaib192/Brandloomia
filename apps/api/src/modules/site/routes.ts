// Site builder API (SITE-1..6, TEN-2). Dashboard host only. Any member can read; changing
// anything needs `site.edit` (owners always pass); onboarding is owner-only.
// docs/architecture/SITE-BUILDER.md, AUTH.md#tenant-staff-permissions
import { ErrorResponse, LiveSnapshot, PublishProblem, PublishResponse, SiteVersionList } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { serviceContext } from '../../lib/context.js';
import { requireDashboardHost, requireMember, requireOwner, requirePermission, requireVerifiedEmail } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import * as menus from './menus-service.js';
import * as pages from './pages-service.js';
import * as publishing from './publish-service.js';
import {
  CreatePageInput,
  CreateSectionInput,
  ListQuery,
  MenuKeyParams,
  MenuList,
  MenuResponse,
  OnboardingInput,
  PageDetail,
  PageIdParams,
  PageList,
  PageSummary,
  PageSummaryList,
  ReorderInput,
  SectionIdParams,
  SectionList,
  SectionResponse,
  SectionTypeList,
  SiteResponse,
  UpdateMenuInput,
  UpdatePageInput,
  UpdateSectionInput,
  UpdateSiteInput,
} from './schemas.js';
import * as sections from './sections-service.js';
import * as site from './service.js';

const tags = [API_TAGS.site];
const NoContent = z.null().describe('No content');
const errors = {
  400: ErrorResponse,
  401: ErrorResponse,
  403: ErrorResponse,
  404: ErrorResponse,
  409: ErrorResponse,
  422: ErrorResponse,
  429: ErrorResponse,
};
const read = [requireMember];
const edit = [requirePermission('site.edit')];

export const siteRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireDashboardHost);

  // ─── Site, theme, onboarding ───────────────────────────────────────────────

  app.get(
    '/site',
    { preHandler: read, schema: { tags, summary: 'The site: template, theme, settings, status', response: { 200: SiteResponse, ...errors } } },
    async (request) => site.getSite(serviceContext(request)),
  );

  app.patch(
    '/site',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Change template, theme or settings (SITE-1, SITE-4)',
        description: 'Switching template keeps all content. `theme` and `settings` replace the stored value. Draft only until published.',
        body: UpdateSiteInput,
        response: { 200: SiteResponse, ...errors },
      },
    },
    async (request) => site.updateSite(serviceContext(request), request.body),
  );

  app.post(
    '/onboarding',
    {
      preHandler: [requireOwner],
      schema: {
        tags,
        summary: 'Finish onboarding (TEN-2)',
        description:
          'Sets template, primary colour and logo; if the site has no pages, creates the template’s starter pages (within the plan’s page limit and features). Once per tenant: 409 after that.',
        body: OnboardingInput,
        response: { 200: SiteResponse, ...errors },
      },
    },
    async (request) => site.completeOnboarding(serviceContext(request), request.body),
  );

  // ─── Publishing (SITE-8, SITE-9) ───────────────────────────────────────────
  // The only way the live site changes (SITE-BUILDER.md#draft-vs-live). Publishing needs a
  // verified email (AUTH.md) and `site.publish`.

  app.post(
    '/site/publish',
    {
      preHandler: [requirePermission('site.publish'), requireVerifiedEmail],
      schema: {
        tags,
        summary: 'Publish the site (SITE-9)',
        description:
          'Freezes the draft (pages, sections, menus, theme, published collection items, image URLs) into the live site and revalidates it. 422 BUSINESS_RULE with `details.problems` if something needs fixing first (no home page, invalid section, link to an unpublished page, missing or processing image).',
        body: z.object({ note: z.string().trim().max(200).nullable().default(null) }),
        response: { 200: PublishResponse, ...errors, 503: ErrorResponse },
      },
    },
    async (request) => publishing.publishSite(serviceContext(request), app.storage, request.body.note),
  );

  app.post(
    '/site/unpublish',
    {
      preHandler: [requirePermission('site.publish')],
      schema: { tags, summary: 'Unpublish the site (SITE-9)', description: 'Visitors see a "coming soon" page. 409 if it isn’t published.', response: { 200: PublishResponse, ...errors } },
    },
    async (request) => publishing.unpublishSite(serviceContext(request)),
  );

  app.get(
    '/site/preview',
    {
      preHandler: read,
      schema: {
        tags,
        summary: 'The draft, in the live shape (SITE-8)',
        description: 'What publishing would put live, plus unpublished pages so they can be previewed. `problems` lists what would stop a publish.',
        response: { 200: z.object({ site: LiveSnapshot, problems: z.array(PublishProblem) }).meta({ id: 'SitePreview' }), ...errors, 503: ErrorResponse },
      },
    },
    async (request) => {
      const { snapshot, problems } = await publishing.previewSite(serviceContext(request), app.storage);
      return { site: snapshot, problems };
    },
  );

  app.get(
    '/site/versions',
    { preHandler: read, schema: { tags, summary: 'Recent publishes (last 10)', response: { 200: SiteVersionList, ...errors } } },
    async (request) => publishing.listVersions(serviceContext(request)),
  );

  app.get(
    '/section-types',
    {
      preHandler: read,
      schema: { tags, summary: 'Section library: defaults, JSON Schema, plan availability (SITE-2)', response: { 200: SectionTypeList, ...errors } },
    },
    async (request) => ({ items: site.listSectionTypes(serviceContext(request)) }),
  );

  // ─── Pages ─────────────────────────────────────────────────────────────────

  app.get(
    '/pages',
    { preHandler: read, schema: { tags, summary: 'Pages in menu order', querystring: ListQuery, response: { 200: PageList, ...errors } } },
    async (request) => pages.listPages(serviceContext(request), request.query),
  );

  app.post(
    '/pages',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Create a page (SITE-6)',
        description: 'Counts towards the `pages` plan limit (403 PLAN_LIMIT_REACHED). Slug defaults to one made from the title.',
        body: CreatePageInput,
        response: { 201: PageSummary, ...errors },
      },
    },
    async (request, reply) => reply.code(201).send(await pages.createPage(serviceContext(request), request.body)),
  );

  app.put(
    '/pages/order',
    {
      preHandler: edit,
      schema: { tags, summary: 'Reorder pages', description: 'Every page id once, in the new order.', body: ReorderInput, response: { 200: PageSummaryList, ...errors } },
    },
    async (request) => ({ items: await pages.reorderPages(serviceContext(request), request.body.ids) }),
  );

  app.get(
    '/pages/:pageId',
    { preHandler: read, schema: { tags, summary: 'A page with its sections', params: PageIdParams, response: { 200: PageDetail, ...errors } } },
    async (request) => pages.getPage(serviceContext(request), request.params.pageId),
  );

  app.patch(
    '/pages/:pageId',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Rename, change address, SEO or visibility (SITE-5)',
        description: "The home page's address can't change (422).",
        params: PageIdParams,
        body: UpdatePageInput,
        response: { 200: PageSummary, ...errors },
      },
    },
    async (request) => pages.updatePage(serviceContext(request), request.params.pageId, request.body),
  );

  app.delete(
    '/pages/:pageId',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Delete a page and its sections',
        description: "Also removes menu links to it. The home page can't be deleted (422).",
        params: PageIdParams,
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      await pages.deletePage(serviceContext(request), request.params.pageId);
      return reply.code(204).send(null);
    },
  );

  // ─── Sections ──────────────────────────────────────────────────────────────

  app.post(
    '/pages/:pageId/sections',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Add a section (SITE-2, SITE-3)',
        description: '`data` defaults to the type’s starter content. Types that need a plan feature return 403 PLAN_FEATURE_UNAVAILABLE.',
        params: PageIdParams,
        body: CreateSectionInput,
        response: { 201: SectionResponse, ...errors },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await sections.createSection(serviceContext(request), request.params.pageId, request.body)),
  );

  app.put(
    '/pages/:pageId/sections/order',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Reorder sections on a page',
        description: 'Every section id of the page once, in the new order.',
        params: PageIdParams,
        body: ReorderInput,
        response: { 200: SectionList, ...errors },
      },
    },
    async (request) => ({ items: await sections.reorderSections(serviceContext(request), request.params.pageId, request.body.ids) }),
  );

  app.patch(
    '/sections/:sectionId',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Edit content or show/hide a section (SITE-3)',
        description: '`data` replaces the section’s content and is validated against its type.',
        params: SectionIdParams,
        body: UpdateSectionInput,
        response: { 200: SectionResponse, ...errors },
      },
    },
    async (request) => sections.updateSection(serviceContext(request), request.params.sectionId, request.body),
  );

  app.delete(
    '/sections/:sectionId',
    { preHandler: edit, schema: { tags, summary: 'Delete a section', params: SectionIdParams, response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      await sections.deleteSection(serviceContext(request), request.params.sectionId);
      return reply.code(204).send(null);
    },
  );

  // ─── Menus ─────────────────────────────────────────────────────────────────

  app.get(
    '/menus',
    { preHandler: read, schema: { tags, summary: 'Header and footer menus (SITE-6)', response: { 200: MenuList, ...errors } } },
    async (request) => ({ items: await menus.listMenus(serviceContext(request)) }),
  );

  app.put(
    '/menus/:key',
    {
      preHandler: edit,
      schema: {
        tags,
        summary: 'Save a menu (replaces it)',
        description: 'One level of nesting; at most 40 links. Page links must point at pages of this site.',
        params: MenuKeyParams,
        body: UpdateMenuInput,
        response: { 200: MenuResponse, ...errors },
      },
    },
    async (request) => menus.updateMenu(serviceContext(request), request.params.key, request.body),
  );
};
