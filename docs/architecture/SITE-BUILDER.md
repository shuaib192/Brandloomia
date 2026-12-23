# Site Builder

The builder is **template-driven and structured**: tenants choose a template, then fill pages with sections from a fixed library. No free-form HTML/CSS in v1.

---

## Concepts

```
Site (1 per tenant)
 ├── templateKey     "classic" | "storefront" | "creative"
 ├── theme           { colors, fonts, logo, favicon, ... }   ← Zod: Theme
 ├── Pages
 │    └── Sections   { type, position, visible, data }       ← Zod: sectionSchemas[type]
 ├── Menus
 └── liveSnapshot    what the public sees (set on publish)
```

| Thing | Controls | Stored in |
|---|---|---|
| **Template** | Layout, spacing, typography scale, how each section type *looks* | Code: `packages/templates/<key>/` |
| **Theme** | Brand colors, chosen fonts, logo, favicon | `Site.theme` |
| **Section** | Content: headings, text, images, buttons, items | `Section.data` |

A section's **data is template-independent**. Switching template keeps all content; only the rendering changes.

---

## Section types

Each section type has one definition in `packages/shared/src/sections/<type>.ts`:

```ts
export const heroSection = defineSection({
  type: 'hero',
  label: 'Hero',
  schema: z.object({
    variant: z.enum(['static', 'slider']).default('static'),
    slides: z.array(z.object({
      heading: z.string().max(120),
      subheading: z.string().max(280).optional(),
      image: ImageRef.optional(),                // { mediaId, alt }: MediaAsset id, never a raw URL
      cta: z.object({ label: z.string().max(40), href: LinkSchema }).optional(),
    })).min(1).max(5),
  }),
  defaults: { variant: 'static', slides: [{ heading: 'Welcome to our business' }] },
  requiresFeature: undefined,                    // e.g. 'ecommerce' for product-grid
});
```

And one renderer per template in `packages/templates/<template>/sections/Hero.tsx`.

| v1 type | Notes |
|---|---|
| `hero` | static or slider |
| `about` | text + image |
| `services` | pulls from `Service` records or inline items |
| `portfolio` | pulls from `PortfolioItem` |
| `team` | pulls from `TeamMember` |
| `testimonials` | pulls from `Testimonial` |
| `faq` | pulls from `Faq` |
| `contact` | form (sends email to tenant; spam-protected with honeypot + rate limit), map embed, details |
| `cta` | heading + button |
| `blog-list` | latest N posts — `requiresFeature: 'blog'` |
| `product-grid` | featured/category products — `requiresFeature: 'ecommerce'` |

### Adding a new section type (checklist)
1. Schema + defaults in `packages/shared/src/sections/`.
2. Register it in `sectionRegistry`.
3. Renderer in **each** template.
4. Editor form in `apps/web` dashboard (generated from schema where possible).
5. Test: schema accepts defaults; renders in each template without errors.

Implemented in `packages/shared/src/sections/` (`sectionRegistry`, `parseSectionData`). Shared building blocks live in `sections/common.ts`:
- **`ImageRef`** `{ mediaId, alt }`: every content image carries required alt text (see Accessibility).
- **`Button`** `{ label, href: Link }`.
- **`RichText`**: the allow-listed Tiptap JSON below.

Section data is validated on every write. Every `mediaId` and `pageId` it contains must exist in the tenant (400 otherwise); product and category ids get the same check when those modules exist. A section whose type needs a plan feature can't be added or edited without it, but can still be hidden or deleted after a downgrade.

### Links inside sections

`LinkSchema` is either `{ kind: 'page', pageId }`, `{ kind: 'product', productId }` or `{ kind: 'url', url }` with `url` restricted to `https:`, `mailto:`, `tel:`. Internal links survive slug changes because they store IDs.

### Rich text

Stored as Tiptap JSON, rendered server-side through an allow-list of node types. Never store or render raw HTML from tenants.

Allowed nodes: `paragraph`, `heading` (levels 2–4; the template owns `h1`), `bulletList`, `orderedList`, `listItem`, `blockquote`, `text`, `hardBreak`. Marks: `bold`, `italic`, `underline`, `link` (same URL rules as `LinkSchema`). Unknown node types are rejected; unknown attributes are stripped. At most 50,000 characters of JSON.

---

## Theme and settings

`Site.theme` (`SiteTheme`, SITE-4): `primaryColor`, `secondaryColor` (`#RRGGBB`), `headingFont`, `bodyFont`, `logo` (`ImageRef`), `faviconMediaId`. Fonts come from a curated list (**Proposed**): Inter, DM Sans, Poppins, Montserrat, Open Sans, Lato, Playfair Display, Lora, Merriweather.

`Site.settings` (`SiteSettings`): website name (`name`; saving it also updates `Tenant.name`, audited as `tenant.renamed`, and it defaults to `Tenant.name`), contact details (email, phone, WhatsApp, address) and social links (`https:` only). The contact section, footer and JSON-LD read them.

## Pages, sections and menus

- Pages are one path segment (`/about`); the home page has slug `""` and can't be renamed or deleted. Slugs default to one made from the title (`Our Story` → `our-story`, then `our-story-2`).
- **Reserved page slugs (Proposed)** — paths the storefront owns, so pages can't take them: `api`, `preview`, `account`, `cart`, `checkout`, `shop`, `products`, `product`, `categories`, `category`, `blog`, `posts`, `portfolio`, `search`, `orders`, `order`, `login`, `logout`, `signup`, `register`, `sitemap.xml`, `robots.txt`, `favicon.ico`, `media`, `static`, `_next`, `coming-soon`. Keep this list in step with the storefront routes in `apps/web` (`RESERVED_PAGE_SLUGS` in `packages/shared/src/site.ts`).
- Max 40 sections per page. Deleting a page also deletes its sections and menu links to it.
- Menus: `header` and `footer`, one level of nesting, at most 40 links, saved as a whole.

## Onboarding (TEN-2)

`POST /onboarding` (owner, once): sets the template, primary colour and logo, and — if the site has no pages — creates the template's starter pages (`packages/shared/src/starter-content.ts`). Every template starts with Home, About and Contact; they differ in the home page's sections (classic: services and testimonials; storefront: products and FAQ; creative: portfolio and services). Pages beyond the plan's `pages` limit and sections the plan lacks are left out.

## Site builder API (implemented)

Dashboard host (`apps/api/src/modules/site`). Any team member can read; changes need `site.edit` (owners always pass). Everything edits the **draft**; publishing is a separate step.

| Endpoint | Notes |
|---|---|
| `GET /site`, `PATCH /site` | Template, theme, settings. `theme`/`settings` replace the stored value. Switching template keeps all content. |
| `POST /onboarding` | Owner only, once (409 after). |
| `GET /section-types` | Library for the editor: label, defaults, JSON Schema, and `available` for this plan. |
| `GET /pages?cursor&limit`, `POST /pages` | Menu order. Creating counts towards `pages` (403 `PLAN_LIMIT_REACHED`). |
| `PUT /pages/order` | `{ ids }`: every page once. |
| `GET /pages/:pageId`, `PATCH /pages/:pageId`, `DELETE /pages/:pageId` | Detail includes sections in order. |
| `POST /pages/:pageId/sections` | `{ type, data?, position?, visible? }`; `data` defaults to the type's starter content. |
| `PUT /pages/:pageId/sections/order` | `{ ids }`: every section of the page once. |
| `PATCH /sections/:sectionId`, `DELETE /sections/:sectionId` | `data` replaces the content; `visible` shows/hides. |
| `GET /menus`, `PUT /menus/:key` | `header` / `footer`. |

## Content collections API (implemented, BLOG-1..3)

Dashboard host (`apps/api/src/modules/content`). Any team member can read; changes need `content.manage` (owners always pass). Writing posts and post categories also needs the plan's `blog` feature (403 `PLAN_FEATURE_UNAVAILABLE`). Reading never does, so content survives a downgrade. Portfolio, services, testimonials, team and FAQs aren't feature-gated.

Each collection has the same six routes: `GET /<c>?cursor&limit`, `POST /<c>`, `PUT /<c>/order` (`{ ids }`: every item once), `GET /<c>/:id`, `PATCH /<c>/:id`, `DELETE /<c>/:id`.

| Collection | Notes |
|---|---|
| `/post-categories`, `/portfolio-categories` | Separate tables. List returns all (no paging). Deleting one leaves its items uncategorised. |
| `/posts` | Newest first (no `/order`). Filters `?status=draft\|published\|archived&categoryId=`. `publishedAt` is set on first publish and kept after that. `authorId` is the user who created it. **Hard-deleted**: DATA-MODEL keeps soft delete to tenants, products and orders, so `Post.deletedAt` is unused. |
| `/portfolio-items` | `imageIds` is the gallery in order (`PortfolioImage` rows, max 30); sending it replaces the gallery. |
| `/services` | Optional "from" price: `priceMinor` and `currency` are set together or both null. This is re-checked after a partial update. |
| `/testimonials`, `/team-members`, `/faqs` | `rating` is 1–5. Team `socials` take https links only. FAQ `answer` is rich text. |

Rules shared by all collections:
- **Slugs** (posts, portfolio, services, categories) default to one made from the title (accents stripped, `-2`, `-3`… until free). Asking for a taken slug returns 409.
- **References:** media ids must be live, non-failed assets of this tenant, and `categoryId` must be one of this tenant's categories of the right kind (400 otherwise).
- **PATCH** changes only the fields sent. Update schemas are built with `patchOf()` (`packages/shared/src/patch.ts`), because Zod's `.partial()` keeps `.default()`s and would reset unsent fields.
- **Rich text** uses the same allow-list as sections (see Rich text above).
- Nothing here changes the live site. Portfolio, services, testimonials, team and FAQs (with `isPublished: true`) go live on the next site publish; each post goes live through its own publish (see Draft vs live).

---

## Draft vs live

**Rule (decided 2026-12-10): the live site changes only after a successful publish.** Creating, editing, saving a draft or reordering never changes what visitors see and never triggers a revalidation.

- Editing changes the **draft** (the `Page`/`Section` rows and the content collection rows).
- **Preview** renders the draft at `app.brandloomia.com/preview/<siteId>/<pageSlug>` (authenticated, `noindex`).
- **Publish**:
  1. Validate every section against its schema.
  2. Build `liveSnapshot` = `{ templateKey, theme, menus, pages: [{ slug, seo, sections: [...visible only] }], content: { portfolio, portfolioCategories, services, testimonials, team, faqs } }`. `content` holds only `isPublished` items, in order, with their media resolved.
  3. Save to `Site.liveSnapshot`, set `publishedAt`; also write a `SiteVersion` row (keeps last 10 for rollback — v1.1).
  4. Enqueue `site.revalidate` → `revalidateTag('tenant:<id>')`.
- **Unpublish** sets `Site.status = unpublished`; public hosts show a neutral "coming soon" page.

**Blog posts publish one at a time** (decided 2026-12-10), not with the site:
- A post's Publish action copies its draft into the post's own live copy (title, slug, excerpt, content, cover, SEO, category) and revalidates only that post and the post list.
- Edits to a live post stay in draft until that post is published again. Unpublishing or archiving removes the live copy.
- `publishedAt` is set on the first publish and kept after that.
- Post categories and their order go live with the site publish. Post pages are still served only while the site itself is published.
- Stored in `Post.live` (the published copy, Zod `LivePost`) and `Post.liveSlug` (its public address, unique per tenant). `status` alone isn't enough, because a live post can have unpublished edits (`hasUnpublishedChanges` in the API).

Products are **not** in the snapshot: price and stock must be current, so they're read live (commerce step).

### Publishing API (implemented)

| Endpoint | Who | Notes |
|---|---|---|
| `POST /site/publish` `{ note? }` | `site.publish`, verified email | Builds and stores the snapshot, writes a `SiteVersion` (last 10 kept), audit `site.published`, then enqueues `site.revalidate`. 422 `BUSINESS_RULE` with `details.problems` (`{ where: { pageId?, sectionId?, menu?, field? }, message }`) when: no published home page, a section fails its schema, a section or menu links to an unpublished page, or an image is deleted, failed or still processing. 503 if images are used and storage isn't configured. |
| `POST /site/unpublish` | `site.publish` | Visitors see "coming soon". 409 if not published. |
| `GET /site/preview` | any member | The draft in the snapshot shape, including unpublished pages, plus the `problems` a publish would hit. Never fails on problems. |
| `GET /site/versions` | any member | Recent publishes. Rollback is v1.1. |
| `POST /posts/:id/publish` | `content.manage`, `blog` feature, verified email | Copies the draft into `Post.live`; revalidates that post and the list. 409 if another live post has the address; 422 for image problems. |
| `POST /posts/:id/unpublish`, `POST /posts/:id/archive` | `content.manage`, `blog` feature | Removes the live copy (status `draft` / `archived`); the draft is kept. |

What's frozen at publish: pages (published only, visible sections only, in order), menus, template, theme, settings, the published items of every collection plus both category lists, and a `media` map of every image used (`id → { url, alt, width, height, variants }`). Media library edits (alt text, deletes) don't change the live site until the next publish. `media.cleanup` keeps the files of deleted assets that the published site or a live post still uses.

What's applied when the site is read, not frozen (so plan changes don't need a republish, PLANS-AND-GATING.md#downgrades-and-expiry): sections whose plan feature is gone are left out, `showBranding` follows `removeBranding`, the blog is hidden without `blog`, and a tenant with no plan at all gets `unavailable`.

### What the public site reads (implemented)

Server-side only, over the internal network (`/internal/*` isn't routed by Caddy, SECURITY.md):

| Endpoint | Returns |
|---|---|
| `GET /internal/sites/resolve?host=` | `{ state: 'live', tenant, site: LiveSnapshot, publishedAt, showBranding, features }`, or `{ state: 'coming-soon' \| 'unavailable', tenant }`. Unknown, unverified or inactive host: plain 404. |
| `GET /internal/sites/posts?host=&cursor&limit&category=` | Live posts, newest first (no body). `category` is a post category slug as published with the site. 404 unless the site is live and the plan has `blog`. |
| `GET /internal/sites/posts/:slug?host=` | One live post by its live address. |

**Revalidation contract (Proposed; `web` side not built yet):** the worker's `site.revalidate` POSTs `{ "tags": [...] }` to `WEB_REVALIDATE_URL` with header `x-revalidate-secret: <REVALIDATE_SECRET>`. Web checks the secret and calls `revalidateTag` for each tag. Tag names come from `cacheTags` in `packages/shared/src/publishing.ts`. A non-2xx answer makes the job retry. With the variables unset, the job logs and skips, so local dev works without web.

---

## Publishing and caching

| Event | Revalidate |
|---|---|
| Site published | `tenant:<id>` (all pages) |
| Blog post published, unpublished or archived (not saved) | `tenant:<id>:posts`, `tenant:<id>:post:<postId>` |
| Product saved / stock change | `tenant:<id>:products`, `tenant:<id>:product:<productId>` |
| Domain change | `tenant:<id>` (theme changes are draft edits and go live with the site publish) |

Cart, customer account and checkout pages are **dynamic** (never cached).

### Storefront API (SHOP-1, SHOP-3; tenant from Host)

All answer 404 unless the store is open: an entitlement, the `ecommerce` feature and a published site. Responses carry `cache-control: no-store`; product pages are cached by `web` with the product tags above. Products are live data (not part of the snapshot): saving an **active** product revalidates its tags at once.

| Endpoint | Notes |
|---|---|
| `GET /storefront/categories` | Active categories with their images. |
| `GET /storefront/products?category&featured&q&cursor&limit` | Active products, newest first; `category` is a slug and includes its subcategories. Prices are what the customer pays now. |
| `GET /storefront/products/:slug` | One active product with its active variants. |
| `GET /storefront/cart`, `POST /storefront/cart/items`, `PATCH`/`DELETE /storefront/cart/items/:itemId` | Guest cart in the `bl_cart` cookie, re-priced on every read (PAYMENTS.md#implemented-tenant-commerce). |
| `GET /storefront/shipping-options?country&state` | Methods whose zone covers the address, priced for the current cart. |
| `POST /storefront/checkout` | Creates the pending order and returns the Paystack `redirectUrl`. |
| `GET /storefront/orders/:reference` | The order page after Paystack returns (the reference is the secret). Works on any active tenant host, even after the store closes. |
| `GET /storefront/account/orders` | The logged-in customer's orders (`bl_cust`). |

---

## SEO (SITE-5, SITE-10, SITE-11)

Per page: `title`, `description`, `ogImageId`, `canonical` (defaults to primary host + path).

Generated automatically:
- `<link rel="canonical">`, Open Graph and Twitter tags via Next.js `generateMetadata`.
- `/sitemap.xml` per tenant: published pages, active products, published posts.
- `/robots.txt` per tenant: allow all, point to sitemap. **Disallow everything** for unpublished sites and preview URLs.
- JSON-LD: `Organization` on home, `Product` on product pages, `BreadcrumbList` on nested pages.

---

## Performance rules for templates

- Server Components by default; client components only for interactive bits (slider, cart button, mobile menu).
- Images via `next/image` with explicit `width`/`height` (CLS), `priority` only on the hero image (LCP).
- Fonts: curated list, self-hosted via `next/font`, max 2 families per theme.
- No third-party scripts except tenant GA4/Pixel IDs (ANL-2), loaded after consent.
- Lighthouse CI budget: LCP < 2.5 s, CLS < 0.1, JS < 150 KB gzipped on the home page.

---

## Accessibility (WCAG 2.1 AA)

- Every template passes axe checks in CI.
- Image alt text field on every image in section forms (required for content images).
- Theme color picker warns when text/background contrast is below 4.5:1 and auto-picks a readable text color.

## Contact form

A contact section with `showForm` shows a form on published sites. `POST /storefront/contact-messages` saves a `ContactMessage` (5/hour per visitor, 60/hour per site, hidden-field bot check) and emails the owner's confirmed account address. The dashboard's Messages page reads them; staff need `content.manage`.
