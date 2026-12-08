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
      imageId: z.string().uuid().optional(),     // MediaAsset id, never a raw URL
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
| `blog-list` | latest N posts |
| `product-grid` | featured/category products — `requiresFeature: 'ecommerce'` |

### Adding a new section type (checklist)
1. Schema + defaults in `packages/shared/src/sections/`.
2. Register it in `sectionRegistry`.
3. Renderer in **each** template.
4. Editor form in `apps/web` dashboard (generated from schema where possible).
5. Test: schema accepts defaults; renders in each template without errors.

### Links inside sections

`LinkSchema` is either `{ kind: 'page', pageId }`, `{ kind: 'product', productId }` or `{ kind: 'url', url }` with `url` restricted to `https:`, `mailto:`, `tel:`. Internal links survive slug changes because they store IDs.

### Rich text

Stored as Tiptap JSON, rendered server-side through an allow-list of node types. Never store or render raw HTML from tenants.

---

## Draft vs live

- Editing changes the **draft** (the `Page`/`Section` rows).
- **Preview** renders the draft at `app.brandloomia.com/preview/<siteId>/<pageSlug>` (authenticated, `noindex`).
- **Publish**:
  1. Validate every section against its schema.
  2. Build `liveSnapshot` = `{ templateKey, theme, menus, pages: [{ slug, seo, sections: [...visible only] }] }`.
  3. Save to `Site.liveSnapshot`, set `publishedAt`; also write a `SiteVersion` row (keeps last 10 for rollback — v1.1).
  4. Enqueue `site.revalidate` → `revalidateTag('tenant:<id>')`.
- **Unpublish** sets `Site.status = unpublished`; public hosts show a neutral "coming soon" page.

Content that changes often and is **not** part of the snapshot (products, blog posts) is read live and cached with its own tags.

---

## Publishing and caching

| Event | Revalidate |
|---|---|
| Site published | `tenant:<id>` (all pages) |
| Blog post saved | `tenant:<id>:posts`, `tenant:<id>:post:<postId>` |
| Product saved / stock change | `tenant:<id>:products`, `tenant:<id>:product:<productId>` |
| Theme or domain change | `tenant:<id>` |

Cart, customer account and checkout pages are **dynamic** (never cached).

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
