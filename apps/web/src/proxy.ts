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

function isDashboardPath(pathname: string): boolean {
  return dashboardPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function target(request: NextRequest, host: string, pathname: string, search: string): NextResponse {
  const url = request.nextUrl.clone();
  url.host = host;
  url.pathname = pathname;
  url.search = search;
  return NextResponse.redirect(url);
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = (request.headers.get("host") ?? "").toLowerCase();

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    // Make sure the API sees the browser's host even if the rewrite engine only
    // forwards the internal destination host.
    const headers = new Headers(request.headers);
    headers.set("x-forwarded-host", host);
    return NextResponse.next({ request: { headers } });
  }

  // Tenant sites: {slug}.<root> renders the published site.
  if (host.endsWith(`.${rootDomain}`) && host !== appHost && host !== `www.${rootDomain}`) {
    const url = request.nextUrl.clone();
    url.pathname = `/site/${host}${pathname === "/" ? "" : pathname}`;
    return NextResponse.rewrite(url);
  }

  // Matched only so tenant hosts get their own copies above.
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") return NextResponse.next();

  const onRoot = rootHosts.has(host);
  const onApp = host === appHost;
  const dashboardPath = isDashboardPath(pathname);

  if (onRoot && dashboardPath) return target(request, appHost, pathname, search);
  if (onApp && !dashboardPath) {
    return pathname === "/"
      ? target(request, appHost, "/dashboard", search)
      : target(request, rootDomain, pathname, search);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
