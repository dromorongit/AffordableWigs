import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Settings from "@/models/Settings";
import { validateInput, settingsSchema } from "@/lib/validation";
import { getCurrentAdmin } from "@/lib/auth";

// GET: Retrieve maintenance mode setting
export async function GET(request: NextRequest) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    
    // Get the maintenance mode setting (default to false if not set)
    const maintenanceModeDoc = await Settings.findOne({ key: "maintenanceMode" });
    const maintenanceMode = maintenanceModeDoc ? maintenanceModeDoc.value : false;
    
    return NextResponse.json({ maintenanceMode });
  } catch (error) {
    console.error("Error fetching maintenance mode:", error);
    return NextResponse.json(
      { error: "Failed to fetch maintenance mode" },
      { status: 500 }
    );
  }
}

// POST: Update maintenance mode setting
export async function POST(request: NextRequest) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    
    const body = await request.json();
    const validation = validateInput(settingsSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.errors?.join(", ") || "Invalid input" },
        { status: 400 }
      );
    }

    const { maintenanceMode } = validation.data!;
    
    console.log(`[Settings API] Updating maintenanceMode to: ${maintenanceMode}`);
    // Update or create the maintenance mode setting
    const result = await Settings.findOneAndUpdate(
      { key: "maintenanceMode" },
      { value: maintenanceMode },
      { upsert: true, new: true }
    );
    console.log(`[Settings API] Update result:`, result ? `key=${result.key}, value=${result.value}` : 'null');
    
    return NextResponse.json({
      success: true,
      maintenanceMode
    });
  } catch (error) {
    console.error("Error updating maintenance mode:", error);
    return NextResponse.json(
      { error: "Failed to update maintenance mode" },
      { status: 500 }
    );
  }
}