import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Settings from "@/models/Settings";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function getMaintenanceMode(): Promise<boolean> {
  try {
    if (!process.env.MONGODB_URI) {
      return false;
    }

    // Reuse the single shared Mongoose connection (see src/lib/mongodb.ts)
    // instead of maintaining a second, independent MongoDB connection pool.
    await connectDB();
    const doc = await Settings.findOne({ key: "maintenanceMode" }).lean();
    return doc ? Boolean((doc as any).value) : false;
  } catch (error) {
    console.error("Failed to load maintenance mode:", error);
    return false;
  }
}

export async function GET() {
  const isMaintenance = await getMaintenanceMode();
  return NextResponse.json(
    { maintenance: isMaintenance },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
