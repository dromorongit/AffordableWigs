import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import ProductReview from "@/models/ProductReview";
import { getCurrentAdmin } from "@/lib/auth";
import { Types } from "mongoose";
import { escapeRegex } from "@/lib/utils";

// Demo mode flag - no database configured
const DEMO_MODE = process.env.DEMO_MODE === "true" || !process.env.MONGODB_URI;

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

interface AdminReview {
  id: string;
  rating: number;
  title: string;
  comment: string;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  productId: string;
  productSlug?: string;
  productName?: string;
  orderId: string;
  orderNumber?: string;
  customerName: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  moderatedAt?: Date;
}

function toAdminReview(doc: any): AdminReview {
  return {
    id: doc._id.toString(),
    rating: doc.rating,
    title: doc.title || "",
    comment: doc.comment,
    status: doc.status,
    rejectionReason: doc.rejectionReason,
    productId: doc.productId,
    productSlug: doc.productSlug,
    productName: doc.productName,
    orderId: doc.orderId,
    orderNumber: doc.orderNumber,
    customerName: doc.customerName,
    userId: doc.userId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    moderatedAt: doc.moderatedAt,
  };
}

export async function GET(request: NextRequest) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (DEMO_MODE) {
      return NextResponse.json({
        reviews: [],
        pagination: { page: 1, limit: DEFAULT_LIMIT, total: 0, pages: 0 },
        counts: { pending: 0, approved: 0, rejected: 0, total: 0 },
      });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "pending";
    const search = (searchParams.get("search") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(searchParams.get("limit") || String(DEFAULT_LIMIT), 10)));

    const validStatuses = ["pending", "approved", "rejected", "all"];
    const activeStatus = validStatuses.includes(status) ? status : "pending";

    const match: any = {};
    if (activeStatus !== "all") {
      match.status = activeStatus;
    }

    if (search) {
      const regex = escapeRegex(search);
      match.$or = [
        { productName: regex },
        { customerName: regex },
        { orderNumber: regex },
        { comment: regex },
      ];
    }

    const skip = (page - 1) * limit;

    // Single aggregation for all status counts
    const countRows = await ProductReview.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]).exec();

    const counts = { pending: 0, approved: 0, rejected: 0, total: 0 };
    for (const row of countRows as Array<{ _id: string | null; count: number }>) {
      const key = row._id as "pending" | "approved" | "rejected";
      if (key in counts) {
        counts[key] = row.count;
      }
      counts.total += row.count;
    }

    const sortOrder = activeStatus === "pending" ? { createdAt: 1 } : { createdAt: -1 };

    const [reviews, total] = await Promise.all([
      ProductReview.find(match)
        .sort(sortOrder as any)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      ProductReview.countDocuments(match).exec(),
    ]);

    return NextResponse.json({
      reviews: (reviews as any[]).map(toAdminReview),
      pagination: {
        page,
        limit,
        total: total as number,
        pages: Math.ceil((total as number) / limit),
      },
      counts,
    });
  } catch (error) {
    console.error("Error fetching product reviews:", error);
    return NextResponse.json(
      { error: "Failed to fetch product reviews" },
      { status: 500 }
    );
  }
}
