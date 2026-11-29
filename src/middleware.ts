import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { getAdminJwtSecret } from "@/lib/auth";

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

function verifyAdminToken(token: string): boolean {
  try {
    const decoded = jwt.verify(token, getAdminJwtSecret()) as { role?: string };
    return decoded.role === "admin";
  } catch {
    return false;
  }
}

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

// Cache the maintenance-mode check at the middleware level.
// Without this, every single page view triggered a real outbound HTTP
// round-trip (through Railway's proxy) back into this same app just to
// read a boolean that almost never changes - doubling request volume
// and network egress for zero benefit.
interface MaintenanceCache {
  value: boolean;
  timestamp: number;
  pending: Promise<boolean> | null;
}

const MAINTENANCE_CACHE_TTL = 30000; // 30s - matches the API route's own cache
const maintenanceCache: MaintenanceCache = { value: false, timestamp: 0, pending: null };

async function getCachedMaintenanceStatus(origin: string): Promise<boolean> {
  const now = Date.now();

  if (now - maintenanceCache.timestamp < MAINTENANCE_CACHE_TTL) {
    return maintenanceCache.value;
  }

  // Avoid stampeding requests all firing their own fetch while one is already in flight
  if (maintenanceCache.pending) {
    return maintenanceCache.pending;
  }

  maintenanceCache.pending = (async () => {
    try {
      const response = await fetch(`${origin}/api/maintenance-status`);
      const data = response.ok ? await response.json() : { maintenance: false };
      maintenanceCache.value = Boolean(data.maintenance);
      maintenanceCache.timestamp = Date.now();
      return maintenanceCache.value;
    } catch (error) {
      console.error("Failed to check maintenance mode:", error);
      // Keep serving the last known value rather than hammering the network on every failure
      maintenanceCache.timestamp = Date.now();
      return maintenanceCache.value;
    } finally {
      maintenanceCache.pending = null;
    }
  })();

  return maintenanceCache.pending;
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

  // Admin area: every /admin route except /admin/login requires a valid
  // admin_token. A missing, expired, or malformed token redirects to
  // /admin/login; a present but invalid cookie is cleared so the admin is
  // not stuck in a bad state. The server layout repeats this gate so no
  // /admin page ever renders children bare.
  if (isAdminPath(pathname)) {
    const token = request.cookies.get(COOKIE_NAME)?.value || null;

    if (pathname === "/admin/login") {
      if (token && !verifyAdminToken(token)) {
        const response = NextResponse.next();
        response.cookies.delete({ name: COOKIE_NAME, path: "/" });
        return response;
      }
      return NextResponse.next();
    }

    if (!token || !verifyAdminToken(token)) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/login";
      const response = NextResponse.redirect(url, 302);
      if (token) {
        response.cookies.delete({ name: COOKIE_NAME, path: "/" });
      }
      return response;
    }
  }

  const isMaintenance = await getCachedMaintenanceStatus(request.nextUrl.origin);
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
