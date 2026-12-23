# Domains & TLS

## DNS setup for the platform

At the DNS provider (Cloudflare proposed):

| Record | Name | Value | Proxy |
|---|---|---|---|
| A | `brandloomia.com` | VPS IP | DNS only |
| A | `*.brandloomia.com` | VPS IP | DNS only |
| A | `customers.brandloomia.com` | VPS IP | DNS only — the CNAME target we give tenants |
| CNAME | `media.brandloomia.com` | Object storage public bucket (R2 custom domain) | Proxied — an explicit record overrides the wildcard. See [MEDIA-STORAGE.md](./MEDIA-STORAGE.md) |
| TXT / MX | email records | per email provider (SPF, DKIM, DMARC) | — |

> Keep these **DNS only** (grey cloud) while Caddy terminates TLS. Putting Cloudflare's proxy in front changes how TLS works and needs separate planning (Cloudflare for SaaS).

---

## Subdomains (`{slug}.brandloomia.com`)

- One **wildcard certificate** for `*.brandloomia.com`, issued by Caddy via the **DNS-01 challenge** (wildcards require it).
- Needs a Caddy build with the DNS provider plugin (e.g. `caddy-dns/cloudflare`) and an API token limited to editing DNS for `brandloomia.com`.
- No per-tenant certificate work: a new tenant is live as soon as its `Domain` row exists.

### Slug rename (TEN-3)

Owners do this in Settings (`PATCH /tenants/slug`, 3 changes a day). `web` asks `GET /internal/sites/host` before rendering a tenant page, to answer 301 or 404.

1. Update `Tenant.slug` and the subdomain `Domain.host`.
2. Insert `SlugRedirect(oldSlug → tenantId, expiresAt = now + 90 days)`.
3. Requests to the old host get a **301** to the same path on the new host.
4. The old slug can't be claimed by another tenant until the redirect expires.

---

## Custom domains (TEN-4, v1.1)

### Tenant flow

1. Tenant enters `adabakery.com` (and optionally `www.adabakery.com`) in the dashboard.
2. We create `Domain(host, type=custom, status=pending, verificationToken)` and show instructions:

   | Type | Name | Value |
   |---|---|---|
   | TXT | `_brandloomia.adabakery.com` | `brandloomia-verify=<token>` |
   | CNAME | `www` | `customers.brandloomia.com` |
   | A | `@` (apex) | VPS IP *(apex can't be a CNAME at most DNS providers)* |

3. Tenant clicks **Verify** (and the `domain.recheck` job retries hourly for 7 days).
4. Verification checks: TXT token matches **and** the host resolves to our IP.
5. `status = verified` (or `pending_approval` if ADM-4 manual approval is on).
6. First HTTPS request → Caddy asks our API → API says yes → Caddy gets a certificate from Let's Encrypt. Done.

### Primary domain

A tenant with a verified custom domain chooses its **primary** host. Other hosts (subdomain, `www` vs apex) 301 to the primary, and canonical URLs use it.

---

## Caddy on-demand TLS

Background: [ADR-0005](../adr/0005-caddy-on-demand-tls.md).

```caddyfile
{
	email ops@brandloomia.com
	on_demand_tls {
		ask http://api:4000/internal/tls/allow
	}
}

# Platform hosts + all subdomains (wildcard cert via DNS challenge)
brandloomia.com, *.brandloomia.com {
	tls {
		dns cloudflare {env.CLOUDFLARE_API_TOKEN}
	}
	encode zstd gzip

	# Admin panel
	@admin host admin.brandloomia.com
	handle @admin {
		reverse_proxy admin:3001
	}

	# Payment gateway webhooks go straight to the API
	@hooks host api-hooks.brandloomia.com
	handle @hooks {
		handle /webhooks/* {
			reverse_proxy api:4000
		}
		respond 404
	}

	# Marketing, dashboard and tenant subdomains
	handle {
		reverse_proxy web:3000
	}
}

# Every other hostname = a tenant custom domain
https:// {
	tls {
		on_demand
	}
	reverse_proxy web:3000
	encode zstd gzip
}
```

> This is a starting point. **Run `caddy validate` on the final Caddyfile** and test each host before deploying. To restrict the admin panel to known IPs, add a `remote_ip` matcher inside the `@admin` handler.

### The `ask` endpoint (critical)

`GET /internal/tls/allow?domain=<host>` must:

- return **200** only if `host` is a `Domain` with `type = custom` and `status = verified`, and the tenant is active;
- return **404** otherwise;
- be reachable only on the internal Docker network (not routed by Caddy);
- be fast (indexed lookup, cached for a short time).

Without this check, anyone could point domains at our IP and make Caddy request unlimited certificates, hitting Let's Encrypt rate limits for the whole platform.

### Certificate storage

Caddy stores certificates in its data volume (`caddy_data`). **Back it up** or at least keep it on a persistent volume: losing it means re-issuing every certificate at once, which can hit rate limits.

---

## Failure cases

| Problem | What the tenant sees | Fix |
|---|---|---|
| TXT missing/wrong | "Verification pending" with the exact record to add | Tenant fixes DNS |
| Domain points elsewhere | "Domain isn't pointing to Brandloomia yet" | Tenant fixes A/CNAME |
| Cloudflare proxy (orange cloud) on tenant side | Certificate errors | Tell tenant to set DNS-only, or document Cloudflare SSL "Full" mode |
| Let's Encrypt rate limit | Certificate delayed | Caddy retries; check logs; don't loop deletes/adds |
| Tenant removes domain | Site 404s on that host | `Domain` deleted → `ask` returns 404 → no renewal |
