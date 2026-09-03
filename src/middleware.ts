import { NextRequest, NextResponse } from "next/server";
import { MongoClient } from "mongodb";

let maintenanceModeCache: { value: boolean; timestamp: number } | null = null;
const CACHE_DURATION = 30000;

let mongoClientPromise: Promise<MongoClient> | null = null;

async function getMaintenanceMode(): Promise<boolean> {
  const now = Date.now();

  if (maintenanceModeCache && (now - maintenanceModeCache.timestamp) < CACHE_DURATION) {
    return maintenanceModeCache.value;
  }

  try {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      return false;
    }

    if (!mongoClientPromise) {
      const client = new MongoClient(uri);
      mongoClientPromise = client.connect();
    }

    const client = await mongoClientPromise;
    const db = client.db();
    const doc = await db.collection("settings").findOne({ key: "maintenanceMode" });
    const value = doc ? Boolean(doc.value) : false;

    maintenanceModeCache = { value, timestamp: now };
    return value;
  } catch (error) {
    console.error("Failed to load maintenance mode:", error);
    // Reset connection on error to allow retry on next request
    mongoClientPromise = null;
    return false;
  }
}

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

  const isMaintenance = await getMaintenanceMode();

  if (isMaintenance) {
    const url = request.nextUrl.clone();
    url.pathname = "/maintenance";
    url.searchParams.set("from", request.nextUrl.pathname);
    return NextResponse.redirect(url, 302);
  }

  return NextResponse.next();
}

export const runtime = "nodejs";

export const config = {
  matcher: "/:path*",
};
