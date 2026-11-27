import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import StylingService from "@/models/StylingService";
import { getCurrentAdmin } from "@/lib/auth";
import { cookieAuthOriginGuard } from "@/lib/originCheck";
import { validateInput, stylingServiceSchema } from "@/lib/validation";

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const service = await StylingService.findById(params.id).lean();

    if (!service) {
      return NextResponse.json({ error: "Styling service not found" }, { status: 404 });
    }

    return NextResponse.json({ service });
  } catch (error) {
    console.error("Error fetching styling service:", error);
    return NextResponse.json(
      { error: "Failed to fetch styling service" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const originResponse = cookieAuthOriginGuard(request);
    if (originResponse) return originResponse;

    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const body = await request.json();
    const validation = validateInput(stylingServiceSchema.partial(), body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.errors?.join(", ") || "Invalid input" },
        { status: 400 }
      );
    }

    const data = validation.data!;

    // Build update object from schema-declared fields only (no mass assignment).
    // Omit undefined so Mongoose defaults are not overridden.
    const updateData: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        updateData[key] = value;
      }
    }

    if (data.slug !== undefined) {
      const slug = data.slug
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, "-");
      const existing = await StylingService.findOne({ slug, _id: { $ne: params.id } });
      if (existing) {
        return NextResponse.json(
          { error: "A styling service with this slug already exists" },
          { status: 400 }
        );
      }
      updateData.slug = slug;
    }

    const service = await StylingService.findByIdAndUpdate(
      params.id,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!service) {
      return NextResponse.json({ error: "Styling service not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, service });
  } catch (error: any) {
    console.error("Error updating styling service:", error);

    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e: any) => e.message);
      return NextResponse.json(
        { error: messages.join(", ") },
        { status: 400 }
      );
    }

    if (error.code === 11000) {
      return NextResponse.json(
        { error: "A styling service with this slug already exists" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Failed to update styling service" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const originResponse = cookieAuthOriginGuard(request);
    if (originResponse) return originResponse;

    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const service = await StylingService.findByIdAndDelete(params.id);

    if (!service) {
      return NextResponse.json({ error: "Styling service not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Styling service deleted successfully" });
  } catch (error) {
    console.error("Error deleting styling service:", error);
    return NextResponse.json(
      { error: "Failed to delete styling service" },
      { status: 500 }
    );
  }
}
