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
    mongoClientPromise = null;
    return false;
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
