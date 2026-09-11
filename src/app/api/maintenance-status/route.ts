import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Settings from "@/models/Settings";

let maintenanceModeCache: { value: boolean; timestamp: number } | null = null;
const CACHE_DURATION = 30000;

async function getMaintenanceMode(): Promise<boolean> {
  const now = Date.now();

  if (maintenanceModeCache && (now - maintenanceModeCache.timestamp) < CACHE_DURATION) {
    return maintenanceModeCache.value;
  }

  try {
    if (!process.env.MONGODB_URI) {
      return false;
    }

    // Reuse the single shared Mongoose connection (see src/lib/mongodb.ts)
    // instead of maintaining a second, independent MongoDB connection pool.
    await connectDB();
    const doc = await Settings.findOne({ key: "maintenanceMode" }).lean();
    const value = doc ? Boolean((doc as any).value) : false;

    maintenanceModeCache = { value, timestamp: now };
    return value;
  } catch (error) {
    console.error("Failed to load maintenance mode:", error);
    return maintenanceModeCache?.value ?? false;
  }
}

export async function GET() {
  const isMaintenance = await getMaintenanceMode();
  return NextResponse.json(
    { maintenance: isMaintenance },
    {
      headers: {
        "Cache-Control": "s-maxage=30, stale-while-revalidate",
      },
    }
  );
}
