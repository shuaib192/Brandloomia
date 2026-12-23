import { NextResponse, type NextRequest } from "next/server";

// Host-based routing (docs/engineering/MONOREPO.md, docs/architecture/AUTH.md).
// Marketing lives on the root host; dashboard + auth + onboarding live on app.<root>,
// where the host-only bl_session cookie is valid.
const rootDomain = (process.env.ROOT_DOMAIN ?? "localhost:3000").toLowerCase();
const appHost = `app.${rootDomain}`;
const port = rootDomain.includes(":") ? `:${rootDomain.split(":").pop()}` : "";

const rootHosts = new Set([rootDomain, `www.${rootDomain}`, `127.0.0.1${port}`]);

const dashboardPrefixes = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/onboarding",
  "/dashboard",
  "/billing",
  "/accept-invite",
  "/confirm-email-change",
  "/impersonate",
  "/preview",
];

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isDashboardPath(pathname: string): boolean {
  return dashboardPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Server-to-server routes are never public (docs/architecture/SECURITY.md). */
const INTERNAL = /^\/api\/+(?:internal|webhooks)(?:\/|$)/i;

function redirectTo(request: NextRequest, host: string, pathname: string, search: string, status = 307): NextResponse {
  // Built from the public address: behind Caddy, nextUrl holds the container's own scheme and port.
  const scheme = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ? "https" : "http";
  return NextResponse.redirect(new URL(`${pathname}${search}`, `${scheme}://${host}`), status);
}

const api = (process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

/**
 * Pages are streamed, so by the time one finds there's no website its "200 OK" has been sent.
 * Ask first. If the API can't answer, the page itself deals with it.
 */
async function hostAnswer(request: NextRequest, host: string): Promise<NextResponse | null> {
  const res = await fetch(`${api}/internal/sites/host?host=${encodeURIComponent(host)}`, { cache: "no-store" }).catch(() => null);
  if (res?.status === 404) {
    return new NextResponse(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>No website here</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><main><h1>There\'s no website here</h1><p>Check the address and try again.</p></main></body></html>',
      { status: 404, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
  if (!res?.ok) return null;
  const { movedTo } = (await res.json()) as { movedTo: string | null };
  if (!movedTo) return null;
  const moved = redirectTo(request, movedTo, request.nextUrl.pathname, request.nextUrl.search, 301);
  // Browsers keep a 301 forever otherwise, and an owner who changes back would send them in circles.
  moved.headers.set("cache-control", "no-cache");
  return moved;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = (request.headers.get("host") ?? "").toLowerCase();

  if (INTERNAL.test(decodeURIComponentSafe(pathname))) return new NextResponse(null, { status: 404 });
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    // Make sure the API sees the browser's host even if the rewrite engine only
    // forwards the internal destination host.
    const headers = new Headers(request.headers);
    headers.set("x-forwarded-host", host);
    return NextResponse.next({ request: { headers } });
  }

  // Tenant sites: {slug}.<root> renders the published site.
  if (host.endsWith(`.${rootDomain}`) && host !== appHost && host !== `www.${rootDomain}`) {
    const answer = await hostAnswer(request, host);
    if (answer) return answer;
    const url = request.nextUrl.clone();
    url.pathname = `/site/${host}${pathname === "/" ? "" : pathname}`;
    return NextResponse.rewrite(url);
  }

  // Matched only so tenant hosts get their own copies above.
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") return NextResponse.next();

  const onRoot = rootHosts.has(host);
  const onApp = host === appHost;
  const dashboardPath = isDashboardPath(pathname);

  if (onRoot && dashboardPath) return redirectTo(request, appHost, pathname, search);
  if (onApp && !dashboardPath) {
    return pathname === "/"
      ? redirectTo(request, appHost, "/dashboard", search)
      : redirectTo(request, rootDomain, pathname, search);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
