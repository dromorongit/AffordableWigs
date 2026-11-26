"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { FiAlertCircle, FiEdit, FiTrash2, FiExternalLink, FiArrowLeft } from "react-icons/fi";
import { Button } from "@/components/ui";
import { StarRating } from "@/components/ui/StarRating";
import ReviewForm from "@/components/account/ReviewForm";
import { useToast } from "@/components/ui";

interface ToReviewItem {
  orderId: string;
  orderNumber: string;
  productId: string;
  productSlug: string;
  productName: string;
  image?: string;
  purchasedAt: string;
  existingReview?: { id: string; status: string; rating: number };
}

interface MyReview {
  id: string;
  orderId: string;
  orderNumber: string;
  productId: string;
  productSlug: string;
  productName: string;
  image?: string;
  rating: number;
  title: string;
  comment: string;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

interface ReviewsData {
  toReview: ToReviewItem[];
  myReviews: MyReview[];
}

const TABS: { key: "toreview" | "myreviews"; label: string }[] = [
  { key: "toreview", label: "To review" },
  { key: "myreviews", label: "My reviews" },
];

const EMPTY_TO_REVIEW =
  "Nothing to review yet - your purchased items will appear here once your order is paid.";
const EMPTY_MY_REVIEWS =
  "You haven't written any reviews yet. Start by reviewing a purchased item.";

function statusBadge(status: string) {
  switch (status) {
    case "pending":
      return "bg-amber-100 border-amber-200 text-amber-800";
    case "approved":
      return "bg-green-100 border-green-200 text-green-800";
    case "rejected":
      return "bg-red-100 border-red-200 text-red-800";
    default:
      return "bg-gray-100 border-gray-200 text-gray-800";
  }
}

function statusLabel(status: string) {
  switch (status) {
    case "pending":
      return "Pending approval";
    case "approved":
      return "Published";
    case "rejected":
      return "Rejected";
    default:
      return status;
  }
}

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function skeleton() {
  return (
    <div className="bg-neutral-light rounded-premium h-4 mb-2 w-full animate-pulse"></div>
  );
}

export default function ReviewsPage() {
  const { showToast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [data, setData] = useState<ReviewsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [tab, setTab] = useState<"toreview" | "myreviews">("toreview");
  const [openItem, setOpenItem] = useState<{
    orderId: string;
    productId: string;
    review?: MyReview;
  } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const response = await fetch("/api/account/reviews", {
        cache: "no-store",
      });
      const result = await response.json();
      if (!result || !result.success) {
        throw new Error(result?.message || "Failed to load reviews");
      }
      setData({
        toReview: result.toReview || [],
        myReviews: result.myReviews || [],
      });
    } catch (error: any) {
      setFetchError(error.message || "Failed to load your reviews. Try again.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRetry = () => {
    fetchData();
  };

  // Deep link: /account/reviews?orderId=...&productId=...[&reviewId=...]
  useEffect(() => {
    if (!data || openItem) return;
    const orderId = searchParams.get("orderId");
    const productId = searchParams.get("productId");
    if (!orderId || !productId) return;

    const toReviewItem = data.toReview.find(
      (i) => i.orderId === orderId && i.productId === productId
    );
    const myReviewItem = data.myReviews.find(
      (r) => r.orderId === orderId && r.productId === productId
    );

    if (toReviewItem && !toReviewItem.existingReview) {
      setOpenItem({ orderId: toReviewItem.orderId, productId: toReviewItem.productId });
    } else if (myReviewItem) {
      setOpenItem({
        orderId: myReviewItem.orderId,
        productId: myReviewItem.productId,
        review: myReviewItem,
      });
    } else if (toReviewItem?.existingReview) {
      setOpenItem({
        orderId: toReviewItem.orderId,
        productId: toReviewItem.productId,
        review: {
          id: toReviewItem.existingReview.id,
          orderId: toReviewItem.orderId,
          orderNumber: toReviewItem.orderNumber,
          productId: toReviewItem.productId,
          productSlug: toReviewItem.productSlug,
          productName: toReviewItem.productName,
          image: toReviewItem.image,
          rating: toReviewItem.existingReview.rating,
          title: "",
          comment: "",
          status: toReviewItem.existingReview.status as any,
          createdAt: toReviewItem.purchasedAt,
          updatedAt: toReviewItem.purchasedAt,
        },
      });
    }
  }, [data, openItem, searchParams]);

  const handleEdit = (review: MyReview) => {
    setOpenItem({ orderId: review.orderId, productId: review.productId, review });
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this review? It cannot be undone.")) return;
    setDeletingId(id);
    try {
      const response = await fetch(`/api/reviews/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        showToast("error", data.message || "Failed to delete review");
        setDeletingId(null);
        return;
      }
      setDeletingId(null);
      fetchData();
      showToast("success", "Review deleted successfully");
    } catch {
      setDeletingId(null);
      showToast("error", "Failed to delete review");
    }
  };

  const handleReviewSaved = () => {
    setOpenItem(null);
    fetchData();
    showToast("success", "Review saved successfully");
  };

  const activeTab = tab;
  const toReviewCount = data?.toReview.length ?? 0;
  const myReviewsCount = data?.myReviews.length ?? 0;

  if (isLoading) {
    return (
      <div className="py-10">
        <div className="max-w-2xl mx-auto">
          <h1 className="font-heading text-2xl text-text-primary mb-6">My Reviews</h1>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-6 bg-neutral-light rounded-premium h-96 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (fetchError && !data) {
    return (
      <div className="py-10 text-center">
        <div className="max-w-2xl mx-auto bg-background rounded-premium border border-neutral-light p-10">
          <FiAlertCircle className="w-10 h-10 mx-auto text-red-600 mb-4" />
          <h2 className="font-heading text-lg text-text-primary mb-2">
            Could not load reviews
          </h2>
          <p className="text-text-light mb-6">{fetchError}</p>
          <Button onClick={handleRetry}>Try again</Button>
        </div>
      </div>
    );
  }

  // Review form overlay (edit / write)
  if (openItem) {
    const reviewForEdit = openItem.review;
    let productForEdit: { name: string; image?: string; slug?: string };
    if (reviewForEdit) {
      productForEdit = {
        name: reviewForEdit.productName,
        image: reviewForEdit.image,
        slug: reviewForEdit.productSlug,
      };
    } else {
      const item = data?.toReview.find(
        (i) => i.orderId === openItem.orderId && i.productId === openItem.productId
      );
      productForEdit = item
        ? { name: item.productName, image: item.image, slug: item.productSlug }
        : { name: "this product" };
    }

    return (
      <div className="py-6">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center gap-2 mb-6">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setOpenItem(null);
                router.replace("/account/reviews");
              }}
            >
              <FiArrowLeft className="w-4 h-4 mr-2" /> Back
            </Button>
            <h2 className="font-heading text-lg text-text-primary">
              {reviewForEdit ? "Edit your review" : "Write a review"}
            </h2>
          </div>
          <ReviewForm
            product={{
              name: productForEdit?.name ?? "this product",
              image: productForEdit?.image,
              slug: productForEdit?.slug,
            }}
            orderId={openItem.orderId}
            productId={openItem.productId}
            existingReview={reviewForEdit
              ? {
                  id: reviewForEdit.id,
                  rating: reviewForEdit.rating,
                  title: reviewForEdit.title,
                  comment: reviewForEdit.comment,
                }
              : undefined}
            onSuccess={handleReviewSaved}
            onCancel={() => setOpenItem(null)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="py-10">
      <div className="max-w-4xl mx-auto">
        <h1 className="font-heading text-2xl md:text-3xl text-text-primary mb-2">
          My Reviews
        </h1>
        <p className="text-text-light mb-8">
          Write reviews for your purchases or manage your existing reviews.
        </p>

        {/* Tabs */}
        <div className="flex border-b border-neutral-light mb-8">
          {TABS.map((t) => {
            const count = t.key === "toreview" ? toReviewCount : myReviewsCount;
            const isActive = activeTab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-2 px-0 py-4 mb-2 border-b-2 font-medium transition-colors ${
                  isActive
                    ? "border-primary text-text-primary"
                    : "border-transparent text-text-light hover:text-text-primary"
                }`}
              >
                {t.label}
                <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs font-semibold bg-neutral-light text-text-muted">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {activeTab === "toreview" ? (
          <ToReviewSection
            items={data?.toReview ?? []}
            onWriteReview={(item) =>
              setOpenItem({ orderId: item.orderId, productId: item.productId })
            }
          />
        )
        : (
          <MyReviewsSection
            reviews={data?.myReviews ?? []}
            onEdit={handleEdit}
            onDelete={handleDelete}
            deletingId={deletingId}
          />
        )}
      </div>
    </div>
  );
}

function ToReviewSection({
  items,
  onWriteReview,
}: {
  items: ToReviewItem[];
  onWriteReview: (item: ToReviewItem) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="bg-background rounded-premium border border-neutral-light p-12 text-center">
        <div className="w-16 h-16 mx-auto text-neutral-taupe mb-4 flex items-center justify-center rounded-full bg-neutral-light/50">
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
        </div>
        <h3 className="font-heading text-lg text-text-primary mb-2">
          Nothing to review yet
        </h3>
        <p className="text-text-light mb-6">
          {EMPTY_TO_REVIEW}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {items.map((item) => (
        <div
          key={`${item.orderId}-${item.productId}`}
          className="bg-background rounded-premium border border-neutral-light p-5 flex flex-col md:flex-row md:items-center gap-4"
        >
          <div className="w-20 h-24 flex-shrink-0 rounded-premium overflow-hidden bg-neutral-light">
            {item.image ? (
              <Image
                src={item.image}
                alt={item.productName}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 80px, 160px"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <svg className="w-8 h-8 text-neutral-taupe" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M20 6h-2.18c.11-.31.18-.65.18-1 0-1.66-1.34-3-3-3-1.05 0-1.96.54-2.5 1.35l-.5.67-.5-.68C10.96 2.54 10.05 2 9 2 7.34 2 6 3.34 6 5c0 .35.07.69.18 1H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-5-2c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zM9 4c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm11 15H4v-2h16v2zm0-5H4V8h5.08L7 10.83 8.62 12 11 8.76l1-1.36 1 1.36L15.38 12 17 10.83 14.92 8H20v6z"/>
                </svg>
              </div>
            )}
          </div>
          <div className="flex-1">
            <p className="font-medium text-text-primary line-clamp-1">
              {item.productName}
            </p>
            <p className="text-sm text-text-light">
              Order #{item.orderNumber} &bull;
              {formatDate(item.purchasedAt)}
            </p>
          </div>
          <div className="md:ml-auto">
            <Button
              onClick={() => onWriteReview(item)}
              className="w-full sm:w-auto"
            >
              Write a review
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

function MyReviewsSection({
  reviews,
  onEdit,
  onDelete,
  deletingId,
}: {
  reviews: MyReview[];
  onEdit: (review: MyReview) => void;
  onDelete: (id: string) => void;
  deletingId: string | null;
}) {
  if (reviews.length === 0) {
    return (
      <div className="bg-background rounded-premium border border-neutral-light p-12 text-center">
        <div className="w-16 h-16 mx-auto text-neutral-taupe mb-4 flex items-center justify-center rounded-full bg-neutral-light/50">
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 018.618 3.047A6.006 6.006 0 0020.985 10a5.998 5.998 0 00-5.357-2.075M16.658 14.688A5.99 5.99 0 0016 14c0-.384-.047-.762-.13-1.131M8 14c0-.384.047-.762.13-1.131M8 10a6.006 6.006 0 00-5.357 2.075A11.955 11.955 0 013.382 6.047c.89-.842 1.875-1.584 2.956-2.143M16 10a6.006 6.006 0 015.357-2.075 11.945 11.945 0 00-2.956 2.143M12 14a6 6 0 01-6-6v2a6 6 0 006 6zM12 12a6 6 0 006-6v2a6 6 0 01-6 6z" />
          </svg>
        </div>
        <h3 className="font-heading text-lg text-text-primary mb-2">
          You have not written any reviews yet
        </h3>
        <p className="text-text-light mb-6">{EMPTY_MY_REVIEWS}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {reviews.map((review) => {
        const isEditable =
          review.status === "pending" || review.status === "rejected";
        return (
          <div
            key={review.id}
            className="bg-background rounded-premium border border-neutral-light p-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
              <div className="flex-1">
                <div className="flex items-start gap-2">
                  <StarRating rating={review.rating} size="md" showCount={false} />
                </div>
                {review.title && (
                  <p className="font-medium text-text-primary mt-1 line-clamp-1">
                    {review.title}
                  </p>
                )}
                <p className="text-text-light mt-2 whitespace-pre-line break-words">
                  {review.comment}
                </p>
                <p className="text-xs text-text-muted mt-3">
                  {formatDate(review.createdAt)}
                  {review.orderNumber && (
                    <span className="ml-2">&bull; Order #{review.orderNumber}</span>
                  )}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusBadge(review.status)}`}>
                  {statusLabel(review.status)}
                </span>
                {review.status === "rejected" && review.rejectionReason && (
                  <p className="text-xs text-red-700 bg-red-50 rounded px-2.5 py-1 border border-red-100">
                    <span className="font-semibold">Reason:</span>{" "}
                    {review.rejectionReason}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-neutral-light">
              {isEditable && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onEdit(review)}
                  disabled={deletingId === review.id}
                >
                  Edit and resubmit
                </Button>
              )}
              {isEditable && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onDelete(review.id)}
                  disabled={deletingId === review.id}
                  className="text-red-600 hover:bg-red-50"
                >
                  Delete
                </Button>
              )}
              {!isEditable && (
                <Link
                  href={`/product/${review.productSlug}`}
                  className="text-sm font-medium text-primary hover:underline inline-flex items-center gap-1"
                >
                  View on product page <FiExternalLink className="w-3 h-3" />
                </Link>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
