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
  return raw.replace(/\/+$/, "");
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

  const allowed =
    (expected !== null && origin === expected) ||
    (isDev && isLocalhostOrigin(origin));

  if (!allowed) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  }

  return null;
}
