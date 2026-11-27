import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import ProductReview from "@/models/ProductReview";
import { getCurrentAdmin } from "@/lib/auth";
import { validateInput, moderateProductReviewSchema } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { Types } from "mongoose";
import { cookieAuthOriginGuard } from "@/lib/originCheck";

// Demo mode flag - no database configured
const DEMO_MODE = process.env.DEMO_MODE === "true" || !process.env.MONGODB_URI;

interface ModeratedReview {
  id: string;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  moderatedAt?: Date;
  moderatedBy?: string;
  productSlug?: string;
}

function toModeratedReview(doc: any): ModeratedReview {
  return {
    id: doc._id.toString(),
    status: doc.status,
    rejectionReason: doc.rejectionReason,
    moderatedAt: doc.moderatedAt,
    moderatedBy: doc.moderatedBy,
    productSlug: doc.productSlug,
  };
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const originResponse = cookieAuthOriginGuard(request);
    if (originResponse) return originResponse;

    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (DEMO_MODE) {
      return NextResponse.json(
        { error: "Moderation is not available in demo mode (database not configured)" },
        { status: 503 }
      );
    }

    await connectDB();

    const { id: reviewId } = await params;

    if (!Types.ObjectId.isValid(reviewId)) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const validation = validateInput(moderateProductReviewSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", errors: validation.errors },
        { status: 400 }
      );
    }

    const review = await ProductReview.findById(reviewId).lean();
    if (!review) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    const { action, rejectionReason } = validation.data as {
      action: "approve" | "reject" | "unpublish";
      rejectionReason: string;
    };

    const now = new Date();
    const setFields: any = { moderatedAt: now, moderatedBy: admin.id };
    const unsetFields: any = {};

    if (action === "approve") {
      setFields.status = "approved";
      unsetFields.rejectionReason = "";
    } else if (action === "reject") {
      setFields.status = "rejected";
      setFields.rejectionReason = rejectionReason;
    } else {
      // unpublish - move an approved review back to pending
      setFields.status = "pending";
      unsetFields.rejectionReason = "";
    }

    const updated = await ProductReview.findByIdAndUpdate(
      reviewId,
      { $set: setFields, ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}) },
      { new: true }
    ).lean();

    if (!updated) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    // Product pages are ISR-cached (revalidate = 60s); purge them so the
    // change (and the updated average rating/count) shows immediately.
    revalidatePath("/shop");
    const productSlug = (updated as any).productSlug;
    if (typeof productSlug === "string" && productSlug) {
      revalidatePath(`/shop/${productSlug}`);
    }

    return NextResponse.json({ success: true, review: toModeratedReview(updated) });
  } catch (error: any) {
    console.error("Error moderating product review:", error);
    if (error.name === "CastError") {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Failed to moderate review" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const originResponse = cookieAuthOriginGuard(request);
    if (originResponse) return originResponse;

    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (DEMO_MODE) {
      return NextResponse.json(
        { error: "Deletion is not available in demo mode (database not configured)" },
        { status: 503 }
      );
    }

    await connectDB();

    const { id: reviewId } = await params;

    if (!Types.ObjectId.isValid(reviewId)) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    const review = await ProductReview.findById(reviewId);
    if (!review) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    const productSlug = review.productSlug;

    await ProductReview.findByIdAndDelete(reviewId);

    revalidatePath("/shop");
    if (typeof productSlug === "string" && productSlug) {
      revalidatePath(`/shop/${productSlug}`);
    }

    return NextResponse.json({ success: true, message: "Review deleted permanently" });
  } catch (error: any) {
    console.error("Error deleting product review:", error);
    if (error.name === "CastError") {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Failed to delete review" }, { status: 500 });
  }
}
