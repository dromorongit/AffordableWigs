import { NextRequest, NextResponse } from "next/server";

function shouldExcludePath(pathname: string): boolean {
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/images/") ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/static/")
  ) {
    return true;
  }

  if (pathname.startsWith("/api/")) {
    return true;
  }

  if (
    pathname.startsWith("/admin") ||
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

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (shouldExcludePath(pathname)) {
    return NextResponse.next();
  }

  try {
    const response = await fetch(`${request.nextUrl.origin}/api/maintenance-status`);
    if (response.ok) {
      const data = await response.json();
      if (data.maintenance) {
        const url = request.nextUrl.clone();
        url.pathname = "/maintenance";
        url.searchParams.set("from", request.nextUrl.pathname);
        return NextResponse.redirect(url, 302);
      }
    }
  } catch (error) {
    console.error("Failed to check maintenance mode:", error);
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/:path*",
};
