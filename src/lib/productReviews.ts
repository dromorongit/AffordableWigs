import { connectDB } from "@/lib/mongodb";
import ProductReview, { IProductReview } from "@/models/ProductReview";
import Order, { IOrder } from "@/models/Order";

export interface ProductReviewStats {
  average: number;
  count: number;
}

export interface ReviewRatingBreakdown {
  [star: number]: number;
}

export interface PublicProductReview {
  id: string;
  productId: string;
  rating: number;
  title: string;
  comment: string;
  reviewer: string;
  createdAt: Date;
  verifiedPurchase: true;
}

export interface CustomerReview {
  id: string;
  orderId: string;
  orderNumber: string;
  productId: string;
  productName: string;
  rating: number;
  title: string;
  comment: string;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewableItem {
  orderId: string;
  orderNumber: string;
  productId: string;
  productSlug: string;
  productName: string;
  image?: string;
  purchasedAt: Date;
  existingReview?: { id: string; status: string; rating: number };
}

let isConnected = false;

async function ensureConnection() {
  if (!isConnected) {
    try {
      await connectDB();
      isConnected = true;
    } catch {
      return false;
    }
  }
  return true;
}

function toPublicReview(doc: IProductReview): PublicProductReview {
  return {
    id: doc._id.toString(),
    productId: doc.productId,
    rating: doc.rating,
    title: doc.title || "",
    comment: doc.comment,
    reviewer: formatReviewerName(doc.customerName),
    createdAt: doc.createdAt,
    verifiedPurchase: true,
  };
}

export function toCustomerReview(doc: IProductReview): CustomerReview {
  return {
    id: doc._id.toString(),
    orderId: doc.orderId,
    orderNumber: doc.orderNumber || "",
    productId: doc.productId,
    productName: doc.productName || "",
    rating: doc.rating,
    title: doc.title || "",
    comment: doc.comment,
    status: doc.status,
    rejectionReason: doc.rejectionReason,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Format a customer's full name as "First L." for public display.
 * Never expose email or full name.
 */
export function formatReviewerName(fullName: string): string {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`;
}

/**
 * Fetch approved (public) reviews for a product, newest first, paginated.
 */
export async function getApprovedReviewsForProduct(
  productId: string,
  { page = 1, limit = 10 }: { page?: number; limit?: number } = {}
): Promise<{ reviews: PublicProductReview[]; total: number; page: number; totalPages: number }> {
  const connected = await ensureConnection();
  if (!connected) {
    return { reviews: [], total: 0, page: Math.max(1, page), totalPages: 0 };
  }
  const safePage = Math.max(1, page);
  const safeLimit = Math.max(1, Math.min(limit, 100));
  const skip = (safePage - 1) * safeLimit;

  const [reviews, total] = await Promise.all([
    ProductReview.find({ productId, status: "approved" })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean()
      .exec(),
    ProductReview.countDocuments({ productId, status: "approved" }).exec(),
  ]);

  return {
    reviews: (reviews as unknown as IProductReview[]).map(toPublicReview),
    total: total as number,
    page: safePage,
    totalPages: Math.ceil(total / safeLimit),
  };
}

/**
 * Average rating (1 decimal) and count of approved reviews for a product.
 */
export async function getProductReviewStats(productId: string): Promise<ProductReviewStats> {
  const connected = await ensureConnection();
  if (!connected) return { average: 0, count: 0 };

  const result = await ProductReview.aggregate([
    { $match: { productId, status: "approved" } },
    {
      $group: {
        _id: null,
        avg: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]).exec();

  if (!result || result.length === 0) return { average: 0, count: 0 };
  return {
    average: Math.round(((result[0] as any).avg as number) * 10) / 10,
    count: (result[0] as any).count as number,
  };
}

/**
 * Review stats for multiple products in a single aggregation (no N+1 on listing pages).
 * Returns a map of productId -> { average, count }.
 */
export async function getReviewStatsForProducts(productIds: string[]): Promise<Record<string, ProductReviewStats>> {
  const connected = await ensureConnection();
  if (!connected || productIds.length === 0) return {};

  const result = await ProductReview.aggregate([
    { $match: { productId: { $in: productIds }, status: "approved" } },
    {
      $group: {
        _id: "$productId",
        avg: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]).exec();

  const stats: Record<string, ProductReviewStats> = {};
  for (const row of result as any[]) {
    stats[row._id] = {
      average: Math.round(row.avg * 10) / 10,
      count: row.count,
    };
  }
  return stats;
}

/**
 * Count of approved reviews per star (1-5) for a product.
 */
export async function getReviewRatingBreakdown(productId: string): Promise<{ star: number; count: number }[]> {
  const connected = await ensureConnection();
  const empty = [1, 2, 3, 4, 5].map((star) => ({ star, count: 0 }));
  if (!connected) return empty;

  const result = await ProductReview.aggregate([
    { $match: { productId, status: "approved" } },
    { $group: { _id: "$rating", count: { $sum: 1 } } },
  ]).exec();

  const counts = new Map<number, number>();
  for (const row of result as any[]) {
    counts.set(Number(row._id), row.count);
  }
  return [1, 2, 3, 4, 5].map((star) => ({ star, count: counts.get(star) || 0 }));
}

/**
 * Reviewable items built from the user's PAID orders.
 * Each order item the customer bought can be reviewed once per order.
 */
export async function getReviewableItemsForUser(userId: string): Promise<ReviewableItem[]> {
  const connected = await ensureConnection();
  if (!connected) return [];

  const orders = await Order.find({
    userId,
    paymentStatus: "paid",
    orderStatus: { $ne: "Cancelled" },
  })
    .sort({ createdAt: -1 })
    .lean<{ _id: any; items: Array<{ productId: string; slug: string; name: string; mainImage?: string }>; orderNumber: string; createdAt: Date }[]>()
    .exec();

  if (!orders || orders.length === 0) return [];

  const orderIds = orders.map((o: { _id: any }) => o._id.toString());
  const reviews = await ProductReview.find({ userId, orderId: { $in: orderIds } })
    .lean()
    .exec();

  const reviewMap = new Map<string, { id: string; status: string; rating: number }>();
  for (const r of reviews as unknown as IProductReview[]) {
    reviewMap.set(`${r.orderId}:${r.productId}`, {
      id: r._id.toString(),
      status: r.status,
      rating: r.rating,
    });
  }

  const items: ReviewableItem[] = [];
  for (const order of orders) {
    for (const item of order.items) {
      const orderId = order._id.toString();
      const existingReview = reviewMap.get(`${orderId}:${item.productId}`);
      items.push({
        orderId,
        orderNumber: order.orderNumber,
        productId: item.productId,
        productSlug: item.slug,
        productName: item.name,
        image: item.mainImage || undefined,
        purchasedAt: order.createdAt,
        ...(existingReview ? { existingReview } : {}),
      });
    }
  }
  return items;
}
