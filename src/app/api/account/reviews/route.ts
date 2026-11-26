import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { connectDB } from "@/lib/mongodb";
import ProductReview from "@/models/ProductReview";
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

    // Items the customer can review (paid orders, with existing review status attached)
    const items = await getReviewableItemsForUser(customer.id);
    const toReview = items.filter((item) => !item.existingReview).map((item) => ({
      orderId: item.orderId,
      orderNumber: item.orderNumber,
      productId: item.productId,
      productName: item.productName,
      image: item.image,
      purchasedAt: item.purchasedAt,
    }));

    // The customer's own reviews with their current statuses
    const reviews = await ProductReview.find({ userId: customer.id })
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    const myReviews = (reviews as any[]).map(toCustomerReview);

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
