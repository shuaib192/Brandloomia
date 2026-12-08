# Glossary

| Term | Meaning |
|---|---|
| **Platform** | Brandloomia itself: the marketing site, the admin panel, and the shared infrastructure. |
| **Platform Admin** | A Brandloomia staff member. Logs into the admin panel. Can manage every tenant. |
| **Tenant** | One business account (e.g. "Ada's Bakery"). Owns a site, content, products, customers, etc. All tenant data is isolated. |
| **Tenant Owner** | The user who created the tenant. Has full control over it, including billing. |
| **Tenant Staff** | A user invited by the owner with limited permissions. See [AUTH.md](./architecture/AUTH.md#tenant-staff-permissions). |
| **End Customer** | A visitor to a tenant's site who buys, books, enrolls or donates. Belongs to **one** tenant. Not a platform `User`. |
| **User** | A login on the platform (owner, staff or admin). Stored in the `User` table. |
| **Customer** | An end customer account, scoped to a tenant. Stored in the `Customer` table. |
| **Slug** | A tenant's short unique name, used in its subdomain: `{slug}.brandloomia.com`. |
| **Subdomain** | The free address every tenant gets: `ada-bakery.brandloomia.com`. |
| **Custom domain** | A domain the tenant owns (`adabakery.com`) pointed at Brandloomia and verified. |
| **Plan** | A product tier (e.g. Starter, Business). Defines price, features and limits. Called "Package" in the legacy app. |
| **Membership** | A tenant's subscription to a plan, with a status and an expiry date. |
| **Feature flag** | A boolean on a plan that turns a module on/off (e.g. `ecommerce`). |
| **Limit** | A number on a plan that caps usage (e.g. `products: 50`). |
| **Template** | A pre-designed site layout and visual style a tenant chooses. |
| **Page** | One URL on a tenant site (`/`, `/about`, `/shop`). |
| **Section** | One content block on a page (Hero, Services, FAQ…). Has a `type` and validated `data`. |
| **Draft / Live** | Every site has an editable draft and a published live version. Publishing copies draft → live. |
| **ISR** | Incremental Static Regeneration (Next.js). Pages are cached and regenerated when content is published. |
| **Tenant scoping** | The rule that every database query on tenant data is filtered by `tenantId`. |
| **RLS** | Row-Level Security: a Postgres feature that enforces tenant scoping inside the database as a second line of defense. |
| **On-demand TLS** | Caddy issuing an HTTPS certificate for a custom domain automatically on its first request. |
| **Gateway** | A payment provider integration (Paystack, Flutterwave, Stripe, PayPal). |
| **Minor units** | Money stored as integers in the smallest unit (kobo, cents). ₦1,500.00 → `150000`. |
| **ADR** | Architecture Decision Record. A short doc explaining one technical decision. |
| **MVP** | The first release that meets the acceptance criteria in [MVP-SCOPE.md](./product/MVP-SCOPE.md). |
