import { NextRequest, NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { connectDB } from "@/lib/mongodb";
import { Types } from "mongoose";
import Order from "@/models/Order";
import ProductReview from "@/models/ProductReview";
import { validateInput, createProductReviewSchema } from "@/lib/validation";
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

export async function POST(request: NextRequest) {
  const originResponse = cookieAuthOriginGuard(request);
  if (originResponse) return originResponse;

  try {
    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // Rate-limit review submission: 10 per hour per user id (falling back to IP)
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: "Invalid request body" }, { status: 400 });
    }

    const validation = validateInput(createProductReviewSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { message: "Validation failed", errors: validation.errors },
        { status: 400 }
      );
    }

    const { orderId, productId, rating, title, comment } = validation.data as {
      orderId: string;
      productId: string;
      rating: number;
      title: string;
      comment: string;
    };

    if (!Types.ObjectId.isValid(orderId)) {
      return NextResponse.json({ message: "Invalid order ID" }, { status: 403 });
    }

    await connectDB();

    // Eligibility is decided on the server only - never trust client ids/flags
    const order = await Order.findOne({
      _id: orderId,
      userId: customer.id,
      paymentStatus: "paid",
      orderStatus: { $ne: "Cancelled" },
    }).lean();

    if (!order) {
      return NextResponse.json(
        {
          message:
            "You can only review products from orders that belong to you and have been paid for.",
        },
        { status: 403 }
      );
    }

    const item = (order.items as any[]).find((i) => i.productId === productId);
    if (!item) {
      return NextResponse.json(
        { message: "This order does not contain that product." },
        { status: 403 }
      );
    }

    // Prevent duplicate reviews for the same user + product + order
    try {
      const existing = await ProductReview.findOne({
        userId: customer.id,
        productId,
        orderId,
      }).lean();

      if (existing) {
        return NextResponse.json(
          {
            message: "You have already submitted a review for this product from this order.",
          },
          { status: 409 }
        );
      }
    } catch (error: any) {
      if (error?.code === 11000) {
        // Race condition on the unique index
        return NextResponse.json(
          {
            message: "You have already submitted a review for this product from this order.",
          },
          { status: 409 }
        );
      }
      throw error;
    }

    const review = await ProductReview.create({
      userId: customer.id,
      productId,
      productSlug: item.slug,
      productName: item.name,
      orderId,
      orderNumber: order.orderNumber,
      customerName: order.customer.fullName,
      rating,
      title: title.trim() || undefined,
      comment: comment.trim(),
      status: "pending",
    });

    return NextResponse.json(
      { success: true, message: "Review submitted successfully and is pending approval", review: reviewToJson(review) },
      { status: 201 }
    );
  } catch (error: any) {
    if (error?.code === 11000) {
      return NextResponse.json(
        {
          message: "You have already submitted a review for this product from this order.",
        },
        { status: 409 }
      );
    }
    console.error("[Create Review] Error:", error);
    return NextResponse.json(
      { message: "An error occurred while creating the review" },
      { status: 500 }
    );
  }
}
