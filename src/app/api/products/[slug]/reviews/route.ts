import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Product from "@/models/Product";
import {
  getApprovedReviewsForProduct,
  getProductReviewStats,
  getReviewRatingBreakdown,
} from "@/lib/productReviews";

// Demo mode flag - no database configured
const DEMO_MODE = process.env.DEMO_MODE === "true" || !process.env.MONGODB_URI;

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    if (DEMO_MODE) {
      return NextResponse.json(
        {
          success: true,
          reviews: [],
          stats: { average: 0, count: 0 },
          breakdown: [],
          page: 1,
          totalPages: 0,
          total: 0,
        },
        { status: 200, ...noStore }
      );
    }

    await connectDB();

    const product = await Product.findOne({ slug }).lean();
    if (!product) {
      return NextResponse.json(
        { message: "Product not found" },
        { status: 404, ...noStore }
      );
    }

    const productId = product._id.toString();

    const url = new URL(request.url);
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "10", 10)));

    const [reviewsResult, stats, breakdown] = await Promise.all([
      getApprovedReviewsForProduct(productId, { page, limit }),
      getProductReviewStats(productId),
      getReviewRatingBreakdown(productId),
    ]);

    return NextResponse.json(
      {
        success: true,
        reviews: reviewsResult.reviews,
        stats,
        breakdown,
        page: reviewsResult.page,
        totalPages: reviewsResult.totalPages,
        total: reviewsResult.total,
      },
      { status: 200, ...noStore }
    );
  } catch (error: any) {
    console.error("[Get Product Reviews] Error:", error);
    return NextResponse.json({ message: "Failed to load reviews" }, { status: 500, ...noStore });
  }
}
