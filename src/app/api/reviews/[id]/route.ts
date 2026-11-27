import { NextRequest, NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { connectDB } from "@/lib/mongodb";
import { Types } from "mongoose";
import ProductReview from "@/models/ProductReview";
import { validateInput, updateProductReviewSchema } from "@/lib/validation";
import { rateLimit, RATE_LIMITS, getClientIP } from "@/lib/rateLimit";
import { cookieAuthOriginGuard } from "@/lib/originCheck";

// Demo mode flag - no database configured
const DEMO_MODE = process.env.DEMO_MODE === "true" || !process.env.MONGODB_URI;

function reviewToJson(review: any) {
  return {
    id: review._id.toString(),
    userId: review.userId,
    productId: review.productId,
    productSlug: review.productSlug,
    productName: review.productName,
    orderId: review.orderId,
    orderNumber: review.orderNumber,
    customerName: review.customerName,
    rating: review.rating,
    title: review.title,
    comment: review.comment,
    status: review.status,
    rejectionReason: review.rejectionReason,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const originResponse = cookieAuthOriginGuard(request);
    if (originResponse) return originResponse;

    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // Rate-limit review updates: 10 per hour per user id (falling back to IP)
    const reviewIp = getClientIP(request.headers);
    const reviewLimit = rateLimit(customer.id || reviewIp, RATE_LIMITS.REVIEW_SUBMIT);
    if (!reviewLimit.allowed) {
      return NextResponse.json(
        {
          message:
            "You are submitting reviews too quickly. Please try again later.",
          retryAfter: Math.ceil(reviewLimit.resetIn / 1000),
        },
        {
          status: 429,
          headers: {
            "Retry-After": Math.ceil(reviewLimit.resetIn / 1000).toString(),
          },
        }
      );
    }

    if (DEMO_MODE) {
      return NextResponse.json(
        { message: "Reviews are not available in demo mode (database not configured)" },
        { status: 503 }
      );
    }

    const { id: reviewId } = await params;

    if (!Types.ObjectId.isValid(reviewId)) {
      return NextResponse.json({ message: "Review not found" }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: "Invalid request body" }, { status: 400 });
    }

    const validation = validateInput(updateProductReviewSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { message: "Validation failed", errors: validation.errors },
        { status: 400 }
      );
    }

    await connectDB();

    const review = await ProductReview.findById(reviewId).lean();
    if (!review) {
      return NextResponse.json({ message: "Review not found" }, { status: 404 });
    }

    if (review.userId !== customer.id) {
      return NextResponse.json(
        { message: "You can only edit your own reviews" },
        { status: 403 }
      );
    }

    if (review.status === "approved") {
      return NextResponse.json(
        { message: "Approved reviews cannot be edited" },
        { status: 403 }
      );
    }

    const { rating, title, comment } = validation.data as {
      rating?: number;
      title?: string;
      comment?: string;
    };

    const update: any = {};
    if (rating !== undefined) update.rating = rating;
    if (title !== undefined) update.title = title.trim() || undefined;
    if (comment !== undefined) update.comment = comment.trim();

    // Any edit resets the review to pending for moderation
    update.status = "pending";
    update.rejectionReason = undefined;
    update.moderatedAt = undefined;
    update.moderatedBy = undefined;

    const updated = await ProductReview.findByIdAndUpdate(reviewId, update, {
      new: true,
    }).lean();

    return NextResponse.json({
      success: true,
      message: "Review updated successfully and is pending approval",
      review: reviewToJson(updated),
    });
  } catch (error: any) {
    console.error("[Update Review] Error:", error);
    return NextResponse.json(
      { message: "An error occurred while updating the review" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const originResponse = cookieAuthOriginGuard(request);
    if (originResponse) return originResponse;

    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    if (DEMO_MODE) {
      return NextResponse.json(
        { message: "Reviews are not available in demo mode (database not configured)" },
        { status: 503 }
      );
    }

    const { id: reviewId } = await params;

    if (!Types.ObjectId.isValid(reviewId)) {
      return NextResponse.json({ message: "Review not found" }, { status: 404 });
    }

    await connectDB();

    const review = await ProductReview.findById(reviewId).lean();
    if (!review) {
      return NextResponse.json({ message: "Review not found" }, { status: 404 });
    }

    if (review.userId !== customer.id) {
      return NextResponse.json(
        { message: "You can only delete your own reviews" },
        { status: 403 }
      );
    }

    if (review.status === "approved") {
      return NextResponse.json(
        { message: "Approved reviews cannot be deleted" },
        { status: 403 }
      );
    }

    await ProductReview.findByIdAndDelete(reviewId);

    return NextResponse.json({ success: true, message: "Review deleted successfully" });
  } catch (error: any) {
    console.error("[Delete Review] Error:", error);
    return NextResponse.json(
      { message: "An error occurred while deleting the review" },
      { status: 500 }
    );
  }
}
