/**
 * Origin guard for cookie-authenticated, state-changing routes.
 *
 * Rejects POST/PUT/PATCH/DELETE requests that carry an `Origin` header which
 * does not match NEXT_PUBLIC_SITE_URL. In development, localhost origins are
 * allowed so the site can run against http://localhost:3000.
 *
 * Requests without an Origin header (same-origin navigations, server-side
 * calls, non-browser clients) are allowed.
 *
 * Do NOT apply this to the Paystack webhook: it is server-to-server and is
 * authenticated by its HMAC signature instead.
 */
import { NextResponse } from "next/server";

export function getSiteOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw) return null;
  return normalizeOrigin(raw);
}

// Normalize an origin so the comparison tolerates a trailing slash and
// www versus non-www for the same domain only. Other hosts (and http vs
// https, and port differences) are never treated as equal.
function normalizeOrigin(url: string): string | null {
  try {
    const parsed = new URL(url);
    let hostname = parsed.hostname.toLowerCase();
    if (hostname.startsWith("www.")) {
      hostname = hostname.slice(4);
    }
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    const port = parsed.port ? ":" + parsed.port : "";
    return `${parsed.protocol}//${hostname}${port}${pathname}`;
  } catch {
    return null;
  }
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export function cookieAuthOriginGuard(request: Request): NextResponse | null {
  const method = request.method;
  if (method !== "POST" && method !== "PUT" && method !== "PATCH" && method !== "DELETE") {
    return null;
  }

  const origin = request.headers.get("origin");
  if (!origin) return null;

  const expected = getSiteOrigin();
  const isDev = process.env.NODE_ENV === "development";
  const normalizedOrigin = normalizeOrigin(origin);

  const allowed =
    (expected !== null && normalizedOrigin !== null && expected === normalizedOrigin) ||
    (isDev && isLocalhostOrigin(origin));

  if (!allowed) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  }

  return null;
}
