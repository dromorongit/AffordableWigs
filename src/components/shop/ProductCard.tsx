"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { BRAND } from "@/constants";
import { StarRating } from "@/components/ui/StarRating";
import {
  getStockStatus,
  getStockLabel,
  getStockBadgeClass,
  getStockAvailabilityMessage,
  canAddToCart,
  LOW_STOCK_THRESHOLD,
} from "@/lib/inventory";

interface Product {
  _id: { toString(): string } | string;
  code?: string;
  name: string;
  slug: string;
  price: number;
  compareAtPrice?: number;
  mainImage: string;
  images?: string[];
  shortDescription?: string;
  category?: {
    name: string;
    slug: string;
  };
  isFeatured?: boolean;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  stockQuantity?: number;
  isCombo?: boolean;
  comboEndsAt?: Date | string;
  regularTotal?: number;
  savings?: number;
  availableQuantity?: number;
  components?: Array<{
    productId: string;
    name: string;
    slug: string;
    mainImage: string;
    price: number;
    quantity: number;
    stockQuantity: number;
  }>;
}

interface ProductCardProps {
  product: Product;
  reviewStats?: { average: number; count: number };
}

export function ProductCard({ product, reviewStats }: ProductCardProps) {
  const [imageError, setImageError] = useState(false);
  const {
    name,
    slug,
    price,
    compareAtPrice,
    mainImage,
    category,
    isFeatured,
    isBestSeller,
    isNewArrival,
    stockQuantity = 0,
  } = product;

  const stockStatus = getStockStatus(stockQuantity);
  const isOutOfStock = stockStatus === "out-of-stock";
  const isLowStock = stockStatus === "low-stock";
  const purchasable = canAddToCart(stockQuantity);
  const availabilityMsg = getStockAvailabilityMessage(stockQuantity);

  // Combo badge / offer-end state
  const comboEndsAt = product.comboEndsAt ? new Date(product.comboEndsAt) : null;
  const comboEndsInFuture = Boolean(comboEndsAt && comboEndsAt.getTime() > Date.now());
  const comboOfferEnds = comboEndsInFuture && comboEndsAt
    ? comboEndsAt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : null;

  // Combo products have no stock of their own; availability is computed from
  // the limiting component (floor(component stock / component quantity)).
  let displayIsOutOfStock = isOutOfStock;
  let displayPurchasable = purchasable;
  let displayAvailabilityMsg = availabilityMsg;
  if (product.isCombo) {
    const effectiveStock = product.availableQuantity ?? 0;
    const comboAvailable = canAddToCart(effectiveStock);
    displayIsOutOfStock = !comboAvailable;
    displayPurchasable = comboAvailable;
    displayAvailabilityMsg = getStockAvailabilityMessage(effectiveStock);
  }

  // Determine the badge to display
  const getBadge = () => {
    if (isNewArrival) return { text: "New", className: "bg-primary" };
    if (isBestSeller) return { text: "Best Seller", className: "bg-text-primary" };
    if (isFeatured) return { text: "Featured", className: "bg-text-secondary" };
    return null;
  };

  const badge = getBadge();

  return (
    <Link
      href={`/shop/${slug}`}
      className={`group block h-full ${!displayPurchasable ? "pointer-events-none" : ""}`}
    >
      <div
        className={`bg-background rounded-premium overflow-hidden shadow-card hover:shadow-card-hover transition-all duration-300 h-full flex flex-col ${
          displayIsOutOfStock ? "opacity-60 grayscale-[0.15]" : ""
        }`}
      >
        {/* Product Image */}
        <div className="relative aspect-[3/4] bg-gradient-to-br from-background-sand to-background-ivory overflow-hidden">
          {mainImage && !imageError ? (
            <Image
              src={mainImage}
              alt={name}
              fill
              sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className={`object-cover transition-transform duration-500 ${
                purchasable ? "group-hover:scale-105" : ""
              }`}
              onError={() => setImageError(true)}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <svg className="w-16 h-16 text-neutral-nude" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />
              </svg>
            </div>
          )}

          {/* Badges Row */}
          <div className="absolute top-3 left-3 flex flex-col gap-1.5">
            {/* Product badge (New / Best Seller / Featured) */}
            {badge && (
              <div className={`px-3 py-1 rounded-full ${badge.className}`}>
                <span className="text-xs font-medium text-white">{badge.text}</span>
              </div>
            )}

            {/* Low Stock badge */}
            {isLowStock && (
              <div className="px-3 py-1 rounded-full bg-amber-500">
                <span className="text-xs font-medium text-white">
                  Only {stockQuantity} left
                </span>
              </div>
            )}

            {/* Out of Stock badge */}
            {displayIsOutOfStock && (
              <div className="px-3 py-1 rounded-full bg-gray-800">
                <span className="text-xs font-medium text-white">Out of Stock</span>
              </div>
            )}

            {/* Combo badge */}
            {product.isCombo && (
              <div className="flex flex-col gap-1.5">
                <div className="px-3 py-1 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                  <span className="text-xs font-medium">
                    {comboEndsInFuture ? "Christmas Combo" : "Combo"}
                  </span>
                </div>
                {comboOfferEnds && (
                  <div className="px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
                    <span className="text-xs font-medium">Offer ends {comboOfferEnds}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Product Info */}
        <div className="p-4 flex flex-col flex-grow">
          <p className="text-xs text-neutral-taupe mb-1">
            {category?.name || "Uncategorized"}
          </p>
          {product.code && (
            <p className="text-xs text-text-light mb-1">Code: {product.code}</p>
          )}
          <h3 className="font-heading text-base text-text-primary group-hover:text-primary transition-colors line-clamp-2">
            {name}
          </h3>

          {/* Availability message */}
          {displayAvailabilityMsg && !displayIsOutOfStock && (
            <p
              className={`text-xs mt-1.5 font-medium ${
                isLowStock ? "text-amber-600" : "text-green-600"
              }`}
            >
              {availabilityMsg}
            </p>
          )}

          <div className="mt-auto pt-3 flex items-center gap-2">
            <span className="text-lg font-medium text-text-primary">
              {BRAND.currencySymbol}{price.toLocaleString()}
            </span>
            {product.isCombo && product.regularTotal && product.regularTotal > price && (
              <>
                <span className="text-sm text-neutral-taupe line-through">
                  {BRAND.currencySymbol}{product.regularTotal.toLocaleString()}
                </span>
                <span className="text-xs text-green-700 font-medium">
                  Save {BRAND.currencySymbol}{(product.regularTotal - price).toLocaleString()}
                </span>
              </>
            )}
            {compareAtPrice && compareAtPrice > price && (
              <span className="text-sm text-neutral-taupe line-through">
                {BRAND.currencySymbol}{compareAtPrice.toLocaleString()}
              </span>
            )}
          </div>

          {/* Customer rating */}
          {reviewStats && reviewStats.count > 0 && (
            <div className="mt-2">
              <StarRating rating={reviewStats.average} count={reviewStats.count} size="sm" showCount />
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

export default ProductCard;
