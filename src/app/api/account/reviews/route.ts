import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { connectDB } from "@/lib/mongodb";
import ProductReview from "@/models/ProductReview";
import Product from "@/models/Product";
import { getReviewableItemsForUser, toCustomerReview } from "@/lib/productReviews";

// Demo mode flag - no database configured
const DEMO_MODE = process.env.DEMO_MODE === "true" || !process.env.MONGODB_URI;

export async function GET() {
  try {
    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    if (DEMO_MODE) {
      return NextResponse.json({
        success: true,
        toReview: [],
        myReviews: [],
      });
    }

    await connectDB();

    // Items the customer can review (paid, non-cancelled orders, with existing review status attached)
    const items = await getReviewableItemsForUser(customer.id);
    const toReview = items.map((item) => ({
      orderId: item.orderId,
      orderNumber: item.orderNumber,
      productId: item.productId,
      productSlug: item.productSlug,
      productName: item.productName,
      image: item.image,
      purchasedAt: item.purchasedAt,
      existingReview: item.existingReview,
    }));

    // The customer's own reviews with their current statuses
    const reviews = await ProductReview.find({ userId: customer.id })
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    // Attach product images (if available) in a single query - no N+1
    const productIds = Array.from(new Set((reviews as any[]).map((r) => r.productId)));
    const products = await Product.find(
      { _id: { $in: productIds } },
      { mainImage: 1, _id: 1 }
    ).lean();
    const productImages = new Map(
      (products as any[]).map((p) => [p._id.toString(), p.mainImage])
    );

    const myReviews = (reviews as any[]).map((review) => ({
      ...toCustomerReview(review),
      productSlug: review.productSlug,
      image: productImages.get(review.productId),
    }));

    return NextResponse.json({
      success: true,
      toReview,
      myReviews,
    });
  } catch (error: any) {
    console.error("[Get Account Reviews] Error:", error);
    return NextResponse.json(
      { message: "An error occurred while fetching your reviews" },
      { status: 500 }
    );
  }
}
