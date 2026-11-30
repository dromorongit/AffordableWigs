import { NextRequest, NextResponse } from "next/server";

const COOKIE_NAME = "admin_token";

function shouldExcludePath(pathname: string): boolean {
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/images/") ||
    pathname.startsWith("/videos/") ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/static/")
  ) {
    return true;
  }

  if (pathname.startsWith("/api/")) {
    return true;
  }

  if (
    pathname.startsWith("/account/login") ||
    pathname.startsWith("/account/register")
  ) {
    return true;
  }

  if (pathname === "/maintenance" || pathname.startsWith("/maintenance/")) {
    return true;
  }

  if (
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/manifest.json" ||
    pathname.startsWith("/_next/")
  ) {
    return true;
  }

  if (pathname.startsWith("/api/webhook")) {
    return true;
  }

  return false;
}

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

// Maintenance-mode status is fetched from the app's own internal address so it
// works inside the Railway container, where the server listens on plain HTTP
// while the public origin is https. A failing or slow status check fails open:
// the site stays up. The last SUCCESSFUL result is cached for 5 seconds so a
// busy site does not hit the database on every request, while a toggle still
// takes effect within about 5 seconds. Failures are logged at most once per
// minute instead of on every request.
const MAINTENANCE_STATUS_TIMEOUT_MS = 3000;
const MAINTENANCE_CACHE_MS = 5000;
const MAINTENANCE_LOG_INTERVAL_MS = 60000;

interface MaintenanceCacheEntry {
  value: boolean;
  expiresAt: number;
}

let maintenanceCache: MaintenanceCacheEntry | null = null;
let lastMaintenanceLogTime = 0;

function internalBaseUrl(): string {
  if (process.env.INTERNAL_BASE_URL) {
    return process.env.INTERNAL_BASE_URL.replace(/\/$/, "");
  }
  return `http://127.0.0.1:${process.env.PORT || 3000}`;
}

function shouldLogMaintenanceFailure(): boolean {
  const now = Date.now();
  if (now - lastMaintenanceLogTime >= MAINTENANCE_LOG_INTERVAL_MS) {
    lastMaintenanceLogTime = now;
    return true;
  }
  return false;
}

async function getMaintenanceStatus(): Promise<boolean> {
  const now = Date.now();
  if (maintenanceCache && maintenanceCache.expiresAt > now) {
    return maintenanceCache.value;
  }

  let controller: AbortController | null = null;
  try {
    controller = new AbortController();
    const timeoutId = setTimeout(() => controller?.abort(), MAINTENANCE_STATUS_TIMEOUT_MS);
    const response = await fetch(`${internalBaseUrl()}/api/maintenance-status`, {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!response.ok) {
      return false;
    }
    const data = await response.json();
    const value = Boolean(data.maintenance);
    maintenanceCache = { value, expiresAt: Date.now() + MAINTENANCE_CACHE_MS };
    return value;
  } catch (error) {
    // Fail open: if we cannot confirm maintenance mode, keep the site up.
    if (shouldLogMaintenanceFailure()) {
      console.error("Failed to check maintenance mode:", error);
    }
    return false;
  } finally {
    controller?.abort();
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Require authentication for checkout (guest orders are not allowed).
  // /checkout/success and /checkout/failed are intentionally excluded so
  // Paystack can redirect back after payment.
  if (pathname === "/checkout") {
    const token = request.cookies.get("customer_token");
    if (!token) {
      const url = request.nextUrl.clone();
      url.pathname = "/account/login";
      url.searchParams.set("callback", "/checkout");
      return NextResponse.redirect(url, 302);
    }
  }

  if (shouldExcludePath(pathname)) {
    return NextResponse.next();
  }

  // Admin area (Layer 1 - coarse presence gate). Every /admin route except
  // /admin/login requires the admin_token cookie; an absent cookie redirects
  // to /admin/login. Token validity is never checked at the edge - that is
  // Layer 2's job (the server layout and every admin API route verify the
  // token, including that the admin record still exists). /admin/login
  // itself never redirects, so there is no redirect loop.
  if (isAdminPath(pathname)) {
    const token = request.cookies.get(COOKIE_NAME)?.value || null;

    if (pathname === "/admin/login") {
      return NextResponse.next();
    }

    if (!token) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/login";
      return NextResponse.redirect(url, 302);
    }

    return NextResponse.next();
  }

  const isMaintenance = await getMaintenanceStatus();
  if (isMaintenance) {
    const url = request.nextUrl.clone();
    url.pathname = "/maintenance";
    url.searchParams.set("from", request.nextUrl.pathname);
    return NextResponse.redirect(url, 302);
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/:path*",
};
