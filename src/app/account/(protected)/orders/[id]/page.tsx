"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { BRAND } from "@/constants";
import { Container, Section } from "@/components/ui";
import { FiStar } from "react-icons/fi";

interface OrderDetailItem {
  productId: string;
  name: string;
  code?: string;
  slug: string;
  price: number;
  quantity: number;
  mainImage?: string;
  stylingType: string;
  stylingName: string;
  stylingPrice: number;
  stylingInstructions?: string;
  estimatedDuration?: string;
  isCombo: boolean;
  components: { productId: string; name: string; slug: string; price: number; quantity: number }[];
}

interface OrderDetail {
  _id: string;
  orderNumber: string;
  subtotal: number;
  stylingTotal: number;
  shipping: number;
  total: number;
  currency: string;
  paymentStatus: string;
  orderStatus: string;
  paymentReference?: string;
  createdAt: string;
  updatedAt: string;
  items: OrderDetailItem[];
  customer: {
    fullName: string;
    phone: string;
    email: string;
    deliveryAddress: string;
    cityOrTown: string;
    regionOrArea: string;
    orderNotes?: string;
  };
}

interface CustomerReview {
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

function OrderDetailContent({ orderId }: { orderId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paid = searchParams.get("paid");
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imageErrors, setImageErrors] = useState<Set<string>>(new Set());
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        const response = await fetch(`/api/account/orders/${orderId}`);
        const data = await response.json();

        if (data.success && data.order) {
          setOrder(data.order);

          // Load the customer's reviews so we can show per-item review actions
          try {
            setReviewsLoading(true);
            const reviewsResponse = await fetch("/api/account/reviews", {
              cache: "no-store",
            });
            const reviewsData = await reviewsResponse.json();
            if (reviewsData.success && Array.isArray(reviewsData.myReviews)) {
              setReviews(reviewsData.myReviews);
            }
          } catch (error) {
            console.error("Failed to load reviews:", error);
          } finally {
            setReviewsLoading(false);
          }
        } else {
          setError(data.message || "Order not found");
        }
      } catch (error) {
        console.error("Failed to fetch order:", error);
        setError("Failed to load order details");
      } finally {
        setIsLoading(false);
      }
    };

    fetchOrder();
  }, [orderId]);

  const handleImageError = (productId: string) => {
    setImageErrors((prev) => new Set(prev).add(productId));
  };

  const itemReviewFor = (productId: string) => {
    if (order?.paymentStatus !== "paid" || order.orderStatus === "Cancelled") {
      return undefined;
    }
    return reviews.find((r) => r.orderId === orderId && r.productId === productId);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Delivered":
        return "bg-green-100 text-green-800 border-green-200";
      case "Shipped":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "Paid":
      case "Processing":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "Cancelled":
      case "failed":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getReviewStatusColor = (status: string) => {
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
  };

  const getTrackingSteps = (orderStatus: string) => {
    const steps = [
      { status: "Processing", label: "Order Placed", completed: true },
      { status: "Paid", label: "Payment Confirmed", completed: ["Paid", "Shipped", "Delivered"].includes(orderStatus) },
      { status: "Shipped", label: "Shipped", completed: ["Shipped", "Delivered"].includes(orderStatus) },
      { status: "Delivered", label: "Delivered", completed: orderStatus === "Delivered" },
    ];

    if (orderStatus === "Cancelled") {
      return [
        { status: "Processing", label: "Order Placed", completed: true },
        { status: "Cancelled", label: "Order Cancelled", completed: true, isCancelled: true },
      ];
    }

    return steps;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const calculateStylingTotal = (items: OrderDetailItem[]) => {
    return items.reduce((sum, item) => sum + (item.stylingPrice * item.quantity), 0);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <svg className="w-8 h-8 animate-spin text-primary" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="text-center py-16">
        <p className="text-text-light mb-6">{error || "Order not found"}</p>
        <Link
          href="/account/orders"
          className="inline-block px-6 py-3 bg-primary text-white rounded-premium font-medium hover:bg-primary-700 transition-colors"
        >
          Back to Orders
        </Link>
      </div>
    );
  }

  const trackingSteps = getTrackingSteps(order.orderStatus);
  const stylingTotal = calculateStylingTotal(order.items);
  const showPaymentBanner = paid === "1";

  return (
    <div>
      {showPaymentBanner && (
        <div className="mb-6 p-4 rounded-premium bg-green-50 border border-green-200 text-green-700 flex items-center gap-3">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <div>
            <p className="font-medium">Payment confirmed!</p>
            <p className="text-sm opacity-90">Your order has been placed successfully.</p>
          </div>
        </div>
      )}

      {showPaymentBanner && order.paymentStatus === "paid" && (
        <div className="mb-6 p-4 rounded-premium bg-primary-50 border border-primary-200 text-primary-900 flex items-center gap-3">
          <FiStar className="w-5 h-5 fill-current" />
          <div>
            <p className="font-medium">Loved your purchase?</p>
            <p className="text-sm opacity-90">Loved your purchase? Share a review of your items from your reviews page.</p>
          </div>
          <Link
            href="/account/reviews"
            className="ml-auto text-primary font-medium hover:underline text-sm"
          >
            Review your items &rarr;
          </Link>
        </div>
      )}

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-text-light mb-4">
        <Link href="/account" className="hover:text-text-primary">Account</Link>
        <span>/</span>
        <Link href="/account/orders" className="hover:text-text-primary">Orders</Link>
        <span>/</span>
        <span className="text-text-primary">{order.orderNumber}</span>
      </div>

      <h1 className="font-heading text-2xl md:text-3xl text-text-primary mb-6">
        Order {order.orderNumber}
      </h1>

      {/* Status Banner */}
      <div className={`rounded-premium p-4 mb-8 border ${getStatusColor(order.orderStatus)}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="font-medium">
              Status: <span className="font-bold">{order.orderStatus}</span>
            </p>
            <p className="text-sm opacity-80">
              Payment: <span className="font-medium capitalize">{order.paymentStatus}</span>
            </p>
          </div>
          <p className="text-sm">
            Placed on {formatDate(order.createdAt)}
          </p>
        </div>
      </div>

      {/* Tracking Timeline */}
      <div className="bg-background rounded-premium p-6 border border-neutral-light mb-8">
        <h2 className="font-heading text-xl text-text-primary mb-6">Order Tracking</h2>
        <div className="relative">
          <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-neutral-light" />
          <div className="space-y-6">
            {trackingSteps.map((step) => (
              <div key={step.status} className="relative flex items-start gap-4 pl-8">
                <div className={`absolute left-2.5 w-3 h-3 rounded-full mt-1.5 ${
                  step.isCancelled
                    ? "bg-red-500"
                    : step.completed
                      ? "bg-green-500"
                      : "bg-neutral-light"
                }`} />
                <div>
                  <p className={`font-medium ${step.isCancelled ? "text-red-600" : step.completed ? "text-text-primary" : "text-text-light"}`}>
                    {step.label}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Order Items */}
        <div className="lg:col-span-2">
          <div className="bg-background rounded-premium p-6 border border-neutral-light">
            <h2 className="font-heading text-xl text-text-primary mb-4">Order Items</h2>
            <div className="space-y-4">
              {order.items.map((item, index) => {
                const review = itemReviewFor(item.productId);

                let reviewAction: JSX.Element | null = null;
                if (
                  order.paymentStatus === "paid" &&
                  order.orderStatus !== "Cancelled" &&
                  !reviewsLoading
                ) {
                  if (review) {
                    reviewAction = (
                      <div className="flex-shrink-0 flex flex-col gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${getReviewStatusColor(review.status)}`}
                        >
                          {review.status === "approved"
                            ? "Published"
                            : review.status === "rejected"
                              ? "Rejected"
                              : "Pending approval"}
                        </span>
                        {review.status === "approved" ? (
                          <Link
                            href={`/product/${item.slug}`}
                            className="text-xs text-primary hover:underline"
                          >
                            View on product page
                          </Link>
                        ) : (
                          <Link
                            href={`/account/reviews?orderId=${orderId}&productId=${item.productId}&reviewId=${review.id}`}
                            className="text-xs text-primary hover:underline"
                          >
                            Edit review
                          </Link>
                        )}
                      </div>
                    );
                  } else {
                    reviewAction = (
                      <Link
                        href={`/account/reviews?orderId=${orderId}&productId=${item.productId}`}
                        className="text-xs text-primary hover:underline"
                      >
                        Write a review
                      </Link>
                    );
                  }
                }

                return (
                  <div
                    key={index}
                    className="flex items-center gap-4 pb-4 border-b border-neutral-light last:border-0"
                  >
                    <div className="relative w-20 h-24 bg-neutral-light rounded-md overflow-hidden flex-shrink-0">
                      {item.mainImage && !imageErrors.has(item.productId) ? (
                        <Image
                          src={item.mainImage}
                          alt={item.name}
                          fill
                          sizes="80px"
                          className="object-cover"
                          onError={() => handleImageError(item.productId)}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <svg className="w-8 h-8 text-neutral-nude" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M20 6h-2.18c.11-.31.18-.65.18-1 0-1.66-1.34-3-3-3-1.05 0-1.96.54-2.5 1.35l-.5.67-.5-.68C10.96 2.54 10.05 2 9 2 7.34 2 6 3.34 6 5c0 .35.07.69.18 1H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-5-2c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zM9 4c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm11 15H4v-2h16v2zm0-5H4V8h5.08L7 10.83 8.62 12 11 8.76l1-1.36 1 1.36L15.38 12 17 10.83 14.92 8H20v6z"/>
                          </svg>
                        </div>
                      )}
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-text-primary line-clamp-1">
                        {item.name}{item.code && (
                          <span className="ml-2 text-xs text-text-light">
                            Code: {item.code}
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-text-light">Qty: {item.quantity}</p>
                      {item.stylingType !== "none" && (
                        <>
                          <p className="text-sm text-primary font-medium">
                            {item.stylingName}: +{BRAND.currencySymbol}{item.stylingPrice.toLocaleString()}
                          </p>
                          {item.estimatedDuration && (
                            <p className="text-xs text-gray-500">Est. Duration: {item.estimatedDuration}</p>
                          )}
                          {item.stylingInstructions && (
                            <p className="text-xs text-gray-500 italic mt-0.5">Instructions: {item.stylingInstructions}</p>
                          )}
                        </>
                      )}

                      {/* Combo components */}
                      {item.isCombo && item.components && item.components.length > 0 && (
                        <div className="mt-2 p-2 bg-orange-50 rounded border border-orange-100">
                          <p className="text-xs font-medium text-orange-800 mb-1">This combo includes</p>
                          <div className="space-y-1">
                            {item.components.map((comp: { productId: string; name: string; slug: string; price: number; quantity: number }) => (
                              <div key={comp.productId} className="flex items-center gap-2 text-xs">
                                <span className="text-orange-700">{comp.quantity}×</span>
                                <Link
                                  href={`/shop/${comp.slug}`}
                                  className="text-text-primary hover:underline"
                                >
                                  {comp.name}
                                </Link>
                                <span className="ml-auto text-text-primary">
                                  {BRAND.currencySymbol}{(comp.price * comp.quantity).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <p className="text-sm font-medium text-text-primary mt-1">
                        {BRAND.currencySymbol}{((item.price + item.stylingPrice) * item.quantity).toLocaleString()}
                      </p>
                    </div>
                    {reviewAction}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Order Summary */}
          <div className="mt-6 pt-4 border-t border-neutral-light">
            <div className="flex justify-between py-2">
              <span className="text-text-light">Subtotal</span>
              <span className="text-text-primary">{BRAND.currencySymbol}{order.subtotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-text-light">Styling Total</span>
              <span className="text-text-primary">{BRAND.currencySymbol}{stylingTotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-text-light">Delivery fee: To be confirmed</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="font-medium text-text-primary">Total</span>
              <span className="text-lg font-bold text-text-primary">{BRAND.currencySymbol}{order.total.toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* Delivery Details */}
        <div className="lg:col-span-1">
          <div className="bg-background rounded-premium p-6 border border-neutral-light">
            <h2 className="font-heading text-xl text-text-primary mb-4">Delivery Details</h2>
            <div className="space-y-4">
              <div>
                <p className="text-sm text-text-light mb-1">Full Name</p>
                <p className="text-text-primary font-medium">{order.customer.fullName}</p>
              </div>
              <div>
                <p className="text-sm text-text-light mb-1">Phone</p>
                <p className="text-text-primary">{order.customer.phone}</p>
              </div>
              <div>
                <p className="text-sm text-text-light mb-1">Email</p>
                <p className="text-text-primary">{order.customer.email}</p>
              </div>
              <div>
                <p className="text-sm text-text-light mb-1">Delivery Address</p>
                <p className="text-text-primary">
                  {order.customer.deliveryAddress}<br />
                  {order.customer.cityOrTown}, {order.customer.regionOrArea}
                </p>
              </div>
              {order.customer.orderNotes && (
                <div>
                  <p className="text-sm text-text-light mb-1">Order Notes</p>
                  <p className="text-text-primary">{order.customer.orderNotes}</p>
                </div>
              )}
              {order.paymentReference && (
                <div className="pt-4 border-t border-neutral-light">
                  <p className="text-sm text-text-light mb-1">Payment Reference</p>
                  <p className="text-text-primary font-mono text-sm">{order.paymentReference}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OrderDetailPage() {
  const params = useParams();

  if (!params.id) {
    return null;
  }

  const orderId = Array.isArray(params.id) ? params.id[0] : params.id;

  return (
    <Suspense fallback={
      <div className="flex items-center justify-center py-20">
        <svg className="w-8 h-8 animate-spin text-primary" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
      </div>
    }>
      <OrderDetailContent orderId={orderId} />
    </Suspense>
  );
}
