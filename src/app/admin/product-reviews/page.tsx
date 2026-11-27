"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { FiStar, FiTrash2, FiX, FiAlertCircle, FiRefreshCw, FiSearch } from "react-icons/fi";
import { Button, useToast } from "@/components/ui";
import { StarRating } from "@/components/ui/StarRating";

type Tab = "pending" | "approved" | "rejected" | "all";

interface AdminReview {
  id: string;
  rating: number;
  title: string;
  comment: string;
  status: Tab;
  rejectionReason?: string;
  productId: string;
  productSlug?: string;
  productName?: string;
  orderId: string;
  orderNumber?: string;
  customerName: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
  moderatedAt?: string;
}

interface ProductReviewsResponse {
  reviews: AdminReview[];
  pagination: { page: number; limit: number; total: number; pages: number };
  counts: { pending: number; approved: number; rejected: number; total: number };
}

const TABS: { key: Tab; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All" },
];

const LIMIT = 20;

function statusBadgeClass(status: Tab) {
  switch (status) {
    case "pending":
      return "bg-amber-100 border-amber-200 text-amber-800";
    case "approved":
      return "bg-green-100 border-green-200 text-green-800";
    case "rejected":
      return "bg-red-100 border-red-200 text-red-800";
    default:
      return "bg-gray-100 border-gray-200 text-gray-600";
  }
}

function statusLabel(status: Tab) {
  switch (status) {
    case "pending":
      return "Pending";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    default:
      return "All";
  }
}

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function renderStars(rating: number) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <FiStar
          key={star}
          className={`w-4 h-4 ${star <= rating ? "text-amber-400 fill-amber-400" : "text-gray-300"}`}
        />
      ))}
    </div>
  );
}

export default function ProductReviewsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const [tab, setTab] = useState<Tab>("pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [counts, setCounts] = useState<Record<Tab, number>>({ pending: 0, approved: 0, rejected: 0, all: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: LIMIT, total: 0, pages: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingActions, setPendingActions] = useState<Record<string, boolean>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Reject modal
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReviewId, setRejectReviewId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [rejectLoading, setRejectLoading] = useState(false);

  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Initial tab from ?status query param
  useEffect(() => {
    const param = searchParams.get("status");
    if (param && TABS.some((t) => t.key === param)) {
      setTab(param as Tab);
    }
  }, [searchParams]);

  useEffect(() => {
    return () => {
      if (searchDebounce.current) clearTimeout(searchDebounce.current);
    };
  }, []);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("status", tab);
      params.set("page", String(page));
      params.set("limit", String(LIMIT));
      if (search) params.set("search", search);

      const response = await fetch(`/api/admin/product-reviews?${params}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("Failed to load reviews");
      }
      const data: ProductReviewsResponse = await response.json();
      setReviews(data.reviews);
      setCounts(data.counts as unknown as Record<Tab, number>);
      setPagination(data.pagination);
    } catch (err: any) {
      setError(err.message || "Failed to load reviews");
    } finally {
      setLoading(false);
    }
  }, [tab, search, page]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearch(value);
    setPage(1);
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
    searchDebounce.current = setTimeout(() => {
      fetchReviews();
    }, 300);
  };

  const handleTab = (key: Tab) => {
    setTab(key);
    setPage(1);
    router.replace(`/admin/product-reviews?status=${key}`, { scroll: false });
  };

  const isLoadingAction = (id: string) => Boolean(pendingActions[id]);

  const moderate = async (id: string, action: "approve" | "reject" | "unpublish", reason?: string) => {
    setPendingActions((prev) => ({ ...prev, [id]: true }));
    try {
      const response = await fetch(`/api/admin/product-reviews/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, rejectionReason: reason || "" }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Failed to ${action} review`);
      }
      showToast("success", `Review ${action}ed successfully`);
      setPendingActions((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      fetchReviews();
    } catch (err: any) {
      showToast("error", err.message || `Failed to ${action} review`);
      setPendingActions((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this review? It cannot be undone.")) return;
    setDeletingId(id);
    try {
      const response = await fetch(`/api/admin/product-reviews/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete review");
      }
      showToast("success", "Review deleted permanently");
      setDeletingId(null);
      fetchReviews();
    } catch (err: any) {
      showToast("error", err.message || "Failed to delete review");
      setDeletingId(null);
    }
  };

  const openReject = (id: string) => {
    setRejectReviewId(id);
    setRejectReason("");
    setRejectError(null);
    setRejectOpen(true);
  };

  const closeReject = () => {
    setRejectOpen(false);
    setRejectReviewId(null);
    setRejectReason("");
    setRejectError(null);
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectReviewId) return;
    if (rejectReason.trim().length < 5 || rejectReason.trim().length > 300) {
      setRejectError("Reason must be between 5 and 300 characters");
      return;
    }
    setRejectLoading(true);
    setRejectError(null);
    try {
      const response = await fetch(`/api/admin/product-reviews/${rejectReviewId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject", rejectionReason: rejectReason.trim() }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Failed to reject review");
      }
      showToast("success", "Review rejected");
      closeReject();
      fetchReviews();
    } catch (err: any) {
      setRejectError(err.message || "Failed to reject review");
    } finally {
      setRejectLoading(false);
    }
  };

  const emptyMessage = () => {
    switch (tab) {
      case "pending":
        return "No reviews waiting for approval.";
      case "approved":
        return "No approved reviews yet.";
      case "rejected":
        return "No rejected reviews.";
      default:
        return "No reviews found.";
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-serif font-bold text-gray-900">Product Reviews</h1>
          <p className="text-sm text-gray-500 mt-1">
            Moderate customer reviews before they appear on product pages. Only approved reviews are public.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-sm font-medium">
          <FiAlertCircle className="w-4 h-4 mr-1.5" />
          {counts.pending} pending approval
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg text-sm mb-2">
          {error}
        </div>
      )}

      {/* Tabs + Search */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          {TABS.map((t) => {
            const isActive = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => handleTab(t.key)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors border ${
                  isActive
                    ? "bg-[#800020] text-white border-[#800020]"
                    : counts[t.key] === 0
                    ? "bg-gray-50 text-gray-400 border-gray-200"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                {t.label}
                <span className={`ml-2 px-1.5 py-0.5 rounded text-xs font-semibold ${isActive ? "text-amber-200" : "text-gray-500"}`}>
                  {counts[t.key]}
                </span>
              </button>
            );
          })}
        </div>

          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search product, reviewer, order number or comment…"
            value={search}
            onChange={handleSearchChange}
            className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-1 focus:ring-[#800020] focus:border-[#800020] text-sm"
          />
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-500">
            <FiRefreshCw className="w-6 h-6 animate-spin mb-2" /> Loading…
          </div>
        ) : reviews.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            <p>{emptyMessage()}</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {reviews.map((review) => (
              <div key={review.id} className="p-5 hover:bg-gray-50">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-3 mb-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusBadgeClass(review.status)}`}
                      >
                        {statusLabel(review.status)}
                      </span>
                      {renderStars(review.rating)}
                      {review.moderatedAt && (
                        <span className="text-xs text-gray-500">moderated {formatDate(review.moderatedAt)}</span>
                      )}
                    </div>
                    {review.title ? (
                      <h3 className="text-base font-semibold text-gray-900 mb-1">{review.title}</h3>
                    ) : null}
                    <p className="text-gray-700 whitespace-pre-line break-words">{review.comment}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                      <span className="font-medium">{review.customerName}</span>
                      {review.orderNumber && <span>• Order #{review.orderNumber}</span>}
                      <span>• {formatDate(review.createdAt)}</span>
                    </div>
                    <div className="mt-2">
                      {review.productSlug && review.productName ? (
                        <Link
                          href={`/shop/${review.productSlug}`}
                          className="text-sm text-[#800020] hover:underline hover:text-[#800020] inline-flex items-center gap-1"
                        >
                          View on product page
                        </Link>
                      ) : (
                        <span className="text-sm text-gray-500">{review.productName || "Unknown product"}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex sm:items-end gap-1 w-full sm:w-auto">
                    {review.status === "pending" ? (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => moderate(review.id, "approve")}
                          disabled={isLoadingAction(review.id)}
                          className="text-xs px-3 py-2 bg-green-600 text-white hover:bg-green-700 disabled:opacity-50"
                        >
                          {isLoadingAction(review.id) ? "…" : "Approve"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openReject(review.id)}
                          disabled={isLoadingAction(review.id)}
                          className="text-xs px-3 py-2 text-red-600 border-red-200 hover:bg-red-50 disabled:opacity-50"
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(review.id)}
                          disabled={deletingId === review.id || isLoadingAction(review.id)}
                          className="text-xs px-3 py-2 text-gray-600 hover:bg-red-50 text-red-600 disabled:opacity-50"
                        >
                          Delete
                        </Button>
                      </>
                    ) : review.status === "rejected" ? (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => moderate(review.id, "approve")}
                          disabled={isLoadingAction(review.id)}
                          className="text-xs px-3 py-2 bg-[#800020] text-white hover:bg-[#800020] disabled:opacity-50"
                        >
                          {isLoadingAction(review.id) ? "…" : "Approve"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(review.id)}
                          disabled={deletingId === review.id || isLoadingAction(review.id)}
                          className="text-xs px-3 py-2 text-gray-600 hover:bg-red-50 text-red-600 disabled:opacity-50"
                        >
                          Delete
                        </Button>
                      </>
                    ) : (
                      // approved
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => moderate(review.id, "unpublish")}
                          disabled={isLoadingAction(review.id)}
                          className="text-xs px-3 py-2 text-amber-700 border-amber-200 hover:bg-amber-50 disabled:opacity-50"
                        >
                          {isLoadingAction(review.id) ? "…" : "Unpublish"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(review.id)}
                          disabled={deletingId === review.id || isLoadingAction(review.id)}
                          className="text-xs px-3 py-2 text-gray-600 hover:bg-red-50 text-red-600 disabled:opacity-50"
                        >
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {pagination.total > 0 && (
          <div className="border-t border-gray-100 bg-gray-50 px-5 py-3 flex sm:flex-row items-center justify-between gap-2">
            <p className="text-xs text-gray-500">
              Showing {reviews.length} of {pagination.total} reviews
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => page > 1 && setPage(page - 1)}
                disabled={page === 1 || loading}
                className="px-3 py-2 text-sm"
              >
                Prev
              </Button>
              <span className="text-xs text-gray-600 font-medium">
                Page {pagination.page} of {pagination.pages}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => page < pagination.pages && setPage(page + 1)}
                disabled={page === pagination.pages || loading}
                className="px-3 py-2 text-sm"
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Reject modal */}
      {rejectOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 sm:p-6">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">Reject review</h2>
              <button
                onClick={closeReject}
                className="p-2 text-gray-400 hover:text-gray-600"
              >
                <FiX className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="p-6 space-y-4">
              <p className="text-sm text-gray-600">
                This reason will be shown to the customer on their &quot;My reviews&quot; page.
              </p>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">
                  Rejection reason *
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={4}
                  minLength={5}
                  maxLength={300}
                  required
                  className={`w-full px-4 py-2 border rounded-lg text-sm focus:ring-1 focus:ring-[#800020] focus:border-[#800020] ${
                    rejectError ? "border-red-300" : "border-gray-300"
                  }`}
                />
                <div className="flex justify-end">
                  <span className="text-xs text-gray-500">
                    {rejectReason.trim().length}/300
                  </span>
                </div>
                {rejectError && (
                  <p className="text-sm text-red-600 flex items-center gap-1">
                    <FiAlertCircle className="w-4 h-4" /> {rejectError}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeReject}
                  disabled={rejectLoading}
                  className="text-sm"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="text-sm"
                  disabled={rejectLoading || rejectReason.trim().length < 5}
                >
                  {rejectLoading ? "Rejecting…" : "Reject review"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
