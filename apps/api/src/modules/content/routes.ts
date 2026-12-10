// Content collections API (BLOG-1..3). Dashboard host only. Any member can read; changing
// content needs `content.manage` (owners always pass). Writing blog posts and blog
// categories also needs the plan's `blog` feature; reading doesn't, so content survives a
// downgrade (PLANS-AND-GATING.md#downgrades-and-expiry). docs/architecture/SITE-BUILDER.md#content-collections
import { ErrorResponse } from '@brandloomia/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { serviceContext, type ServiceContext } from '../../lib/context.js';
import { requireDashboardHost, requireFeature, requireMember, requirePermission, requireVerifiedEmail } from '../../plugins/guards.js';
import { API_TAGS } from '../../plugins/openapi.js';
import * as categories from './categories-service.js';
import * as collections from './collections-service.js';
import * as portfolio from './portfolio-service.js';
import * as posts from './posts-service.js';
import {
  CategoryInput,
  CategoryList,
  CategoryResponse,
  CollectionListQuery,
  CreateFaqInput,
  CreatePortfolioItemInput,
  CreatePostInput,
  CreateServiceInput,
  CreateTeamMemberInput,
  CreateTestimonialInput,
  FaqList,
  FaqResponse,
  IdParams,
  PortfolioItemList,
  PortfolioItemResponse,
  PostList,
  PostListQuery,
  PostResponse,
  ReorderInput,
  ServiceList,
  ServiceResponse,
  TeamMemberList,
  TeamMemberResponse,
  TestimonialList,
  TestimonialResponse,
  UpdateCategoryInput,
  UpdateFaqInput,
  UpdatePortfolioItemInput,
  UpdatePostInput,
  UpdateServiceInput,
  UpdateTeamMemberInput,
  UpdateTestimonialInput,
} from './schemas.js';

type App = Parameters<FastifyPluginAsyncZod>[0];
type Guard = ReturnType<typeof requirePermission>;

const tags = [API_TAGS.content];
const NoContent = z.null().describe('No content');
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse, 429: ErrorResponse };
const read = [requireMember];
const manage = [requirePermission('content.manage')];
const manageBlog = [...manage, requireFeature('blog')];

interface Collection<C extends z.ZodType, U extends z.ZodType, R extends z.ZodType, Q extends z.ZodType> {
  path: string;
  /** Singular, for summaries ("a service"). */
  noun: string;
  create: C;
  update: U;
  item: R;
  list: z.ZodType;
  listQuery: Q;
  write: Guard[];
  description?: string;
  svc: {
    list(ctx: ServiceContext, q: z.infer<Q>): Promise<unknown>;
    get(ctx: ServiceContext, id: string): Promise<z.infer<R>>;
    create(ctx: ServiceContext, input: z.infer<C>): Promise<z.infer<R>>;
    update(ctx: ServiceContext, id: string, input: z.infer<U>): Promise<z.infer<R>>;
    remove(ctx: ServiceContext, id: string): Promise<void>;
    reorder?(ctx: ServiceContext, ids: string[]): Promise<z.infer<R>[]>;
  };
}

/** List, create, reorder, get, update, delete: the same six routes for each collection. */
function collection<C extends z.ZodType, U extends z.ZodType, R extends z.ZodType, Q extends z.ZodType>(app: App, c: Collection<C, U, R, Q>) {
  const one = `${c.path}/:id`;
  // Typed responses are checked in the services (z.infer<R>); here the schema only drives
  // serialisation and /docs, so widen it to keep Fastify's generic reply types resolvable.
  const item: z.ZodType = c.item;
  app.get(c.path, { preHandler: read, schema: { tags, summary: `List ${c.path.slice(1).replaceAll('-', ' ')}`, querystring: c.listQuery, response: { 200: c.list, ...errors } } }, async (request) =>
    c.svc.list(serviceContext(request), request.query as z.infer<Q>),
  );
  app.post(
    c.path,
    { preHandler: c.write, schema: { tags, summary: `Create ${c.noun}`, ...(c.description ? { description: c.description } : {}), body: c.create, response: { 201: item, ...errors } } },
    async (request, reply) => reply.code(201).send(await c.svc.create(serviceContext(request), request.body as z.infer<C>)),
  );
  const reorder = c.svc.reorder;
  if (reorder) {
    app.put(
      `${c.path}/order`,
      {
        preHandler: c.write,
        schema: { tags, summary: `Reorder ${c.path.slice(1).replaceAll('-', ' ')}`, description: 'Every id once, in the new order.', body: ReorderInput, response: { 200: z.object({ items: z.array(item) }), ...errors } },
      },
      async (request) => ({ items: await reorder(serviceContext(request), request.body.ids) }),
    );
  }
  app.get(one, { preHandler: read, schema: { tags, summary: `Get ${c.noun}`, params: IdParams, response: { 200: item, ...errors } } }, async (request) =>
    c.svc.get(serviceContext(request), request.params.id),
  );
  app.patch(one, { preHandler: c.write, schema: { tags, summary: `Update ${c.noun}`, params: IdParams, body: c.update, response: { 200: item, ...errors } } }, async (request) =>
    c.svc.update(serviceContext(request), request.params.id, request.body as z.infer<U>),
  );
  app.delete(one, { preHandler: c.write, schema: { tags, summary: `Delete ${c.noun}`, params: IdParams, response: { 204: NoContent, ...errors } } }, async (request, reply) => {
    await c.svc.remove(serviceContext(request), request.params.id);
    return reply.code(204).send(null);
  });
}

/** Categories return the whole (short) list rather than pages. */
function categoryRoutes(app: App, kind: categories.CategoryKind, path: string, write: Guard[]) {
  collection(app, {
    path,
    noun: `a ${kind} category`,
    create: CategoryInput,
    update: UpdateCategoryInput,
    item: CategoryResponse,
    list: CategoryList,
    listQuery: z.object({}),
    write,
    description: 'Slug defaults to one made from the name. Deleting a category leaves its items uncategorised.',
    svc: {
      list: async (ctx) => ({ items: await categories.listCategories(ctx, kind) }),
      get: async (ctx, id) => {
        const found = (await categories.listCategories(ctx, kind)).find((c) => c.id === id);
        if (!found) throw categories.notFound();
        return found;
      },
      create: (ctx, input) => categories.createCategory(ctx, kind, input),
      update: (ctx, id, input) => categories.updateCategory(ctx, kind, id, input),
      remove: (ctx, id) => categories.deleteCategory(ctx, kind, id),
      reorder: (ctx, ids) => categories.reorderCategories(ctx, kind, ids),
    },
  });
}

export const contentRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requireDashboardHost);

  // Blog (BLOG-1)
  categoryRoutes(app, 'post', '/post-categories', manageBlog);
  collection(app, {
    path: '/posts',
    noun: 'a blog post',
    create: CreatePostInput,
    update: UpdatePostInput,
    item: PostResponse,
    list: PostList,
    listQuery: PostListQuery,
    write: manageBlog,
    description: 'Needs the `blog` plan feature. Slug defaults to one made from the title. Saving changes the draft only; see POST /posts/:id/publish.',
    svc: { list: posts.listPosts, get: posts.getPost, create: posts.createPost, update: posts.updatePost, remove: posts.deletePost },
  });

  // Each post publishes on its own (SITE-BUILDER.md#draft-vs-live). Publishing needs a
  // verified email (AUTH.md); taking a post down doesn't.
  app.post(
    '/posts/:id/publish',
    {
      preHandler: [...manageBlog, requireVerifiedEmail],
      schema: {
        tags,
        summary: 'Publish a blog post',
        description:
          'Copies the draft into the live post and revalidates it. Republish after editing a live post to show the edits. 409 if another live post uses the address; 422 if an image is missing or still processing.',
        params: IdParams,
        response: { 200: PostResponse, ...errors, 503: ErrorResponse },
      },
    },
    async (request) => posts.publishPost(serviceContext(request), app.storage, request.params.id),
  );
  app.post(
    '/posts/:id/unpublish',
    { preHandler: manageBlog, schema: { tags, summary: 'Take a post off the site (back to draft)', params: IdParams, response: { 200: PostResponse, ...errors } } },
    async (request) => posts.takeDownPost(serviceContext(request), request.params.id, 'draft'),
  );
  app.post(
    '/posts/:id/archive',
    { preHandler: manageBlog, schema: { tags, summary: 'Archive a post (off the site, kept)', params: IdParams, response: { 200: PostResponse, ...errors } } },
    async (request) => posts.takeDownPost(serviceContext(request), request.params.id, 'archived'),
  );

  // Portfolio (BLOG-2)
  categoryRoutes(app, 'portfolio', '/portfolio-categories', manage);
  collection(app, {
    path: '/portfolio-items',
    noun: 'a portfolio item',
    create: CreatePortfolioItemInput,
    update: UpdatePortfolioItemInput,
    item: PortfolioItemResponse,
    list: PortfolioItemList,
    listQuery: CollectionListQuery,
    write: manage,
    description: '`imageIds` is the gallery in order; sending it replaces the gallery.',
    svc: {
      list: portfolio.listPortfolioItems,
      get: portfolio.getPortfolioItem,
      create: portfolio.createPortfolioItem,
      update: portfolio.updatePortfolioItem,
      remove: portfolio.deletePortfolioItem,
      reorder: portfolio.reorderPortfolioItems,
    },
  });

  // Services, testimonials, team, FAQs (BLOG-3)
  collection(app, {
    path: '/services',
    noun: 'a service',
    create: CreateServiceInput,
    update: UpdateServiceInput,
    item: ServiceResponse,
    list: ServiceList,
    listQuery: CollectionListQuery,
    write: manage,
    description: '`priceMinor` (minor units) and `currency` are set together or not at all.',
    svc: {
      list: collections.listServices,
      get: collections.getService,
      create: collections.createService,
      update: collections.updateService,
      remove: collections.deleteService,
      reorder: collections.reorderServices,
    },
  });
  collection(app, {
    path: '/testimonials',
    noun: 'a testimonial',
    create: CreateTestimonialInput,
    update: UpdateTestimonialInput,
    item: TestimonialResponse,
    list: TestimonialList,
    listQuery: CollectionListQuery,
    write: manage,
    svc: {
      list: collections.listTestimonials,
      get: collections.getTestimonial,
      create: collections.createTestimonial,
      update: collections.updateTestimonial,
      remove: collections.deleteTestimonial,
      reorder: collections.reorderTestimonials,
    },
  });
  collection(app, {
    path: '/team-members',
    noun: 'a team member',
    create: CreateTeamMemberInput,
    update: UpdateTeamMemberInput,
    item: TeamMemberResponse,
    list: TeamMemberList,
    listQuery: CollectionListQuery,
    write: manage,
    svc: {
      list: collections.listTeamMembers,
      get: collections.getTeamMember,
      create: collections.createTeamMember,
      update: collections.updateTeamMember,
      remove: collections.deleteTeamMember,
      reorder: collections.reorderTeamMembers,
    },
  });
  collection(app, {
    path: '/faqs',
    noun: 'an FAQ',
    create: CreateFaqInput,
    update: UpdateFaqInput,
    item: FaqResponse,
    list: FaqList,
    listQuery: CollectionListQuery,
    write: manage,
    svc: {
      list: collections.listFaqs,
      get: collections.getFaq,
      create: collections.createFaq,
      update: collections.updateFaq,
      remove: collections.deleteFaq,
      reorder: collections.reorderFaqs,
    },
  });
};
