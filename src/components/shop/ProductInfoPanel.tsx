"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/context/CartContext";
import { useAddToCart } from "@/hooks/useAddToCart";
import { CartItemProduct } from "@/types/cart";
import { IProductPopulated } from "@/types/product";
import { BRAND, CONTACT } from "@/constants";
import { Button } from "@/components/ui";
import { StylingSelector } from "@/components/cart/StylingSelector";
import { FiCheck, FiMessageCircle, FiShoppingBag, FiAlertTriangle } from "react-icons/fi";
import { StarRating } from "@/components/ui/StarRating";
import {
  getStockStatus,
  getStockLabel,
  getStockBadgeClass,
  getStockAvailabilityMessage,
  canAddToCart,
  getMaxQuantity,
  LOW_STOCK_THRESHOLD,
} from "@/lib/inventory";

interface ProductInfoPanelProps {
  product: IProductPopulated;
  reviewStats?: { average: number; count: number };
}

// Convert IProductPopulated to CartItemProduct
function convertToCartProduct(product: IProductPopulated): CartItemProduct {
  return {
    _id: product._id.toString(),
    name: product.name,
    slug: product.slug,
    price: product.price,
    mainImage: product.mainImage,
    shortDescription: product.shortDescription,
    category: product.category ? {
      name: product.category.name,
      slug: product.category.slug,
    } : undefined,
    stockQuantity: product.stockQuantity,
    isCombo: product.isCombo,
    components: product.components,
    comboEndsAt: product.comboEndsAt,
  };
}

export function ProductInfoPanel({ product, reviewStats }: ProductInfoPanelProps) {
  const { addToCart: addToCartWithAuth, isLoading: isAuthLoading, isAuthenticated } = useAddToCart();
  const { setIsCartOpen } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const [stylingType, setStylingType] = useState("none");
  const [stylingName, setStylingName] = useState("No Styling");
  const [stylingPrice, setStylingPrice] = useState(0);

  const {
    name,
    code,
    price,
    compareAtPrice,
    category,
    shortDescription,
    description,
    stockQuantity,
    isNewArrival,
    isBestSeller,
    isFeatured,
    tags,
    length,
    texture,
    capSize,
    laceType,
    density,
  } = product;

  const stockStatus = getStockStatus(stockQuantity);
  const isOutOfStock = stockStatus === "out-of-stock";
  const isLowStock = stockStatus === "low-stock";
  const purchasable = canAddToCart(stockQuantity);
  const maxQty = getMaxQuantity(stockQuantity);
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
  let displayMaxQty = maxQty;
  let displayAvailabilityMsg = availabilityMsg;
  if (product.isCombo) {
    const effectiveStock = product.availableQuantity ?? 0;
    const comboAvailable = canAddToCart(effectiveStock);
    displayIsOutOfStock = !comboAvailable;
    displayPurchasable = comboAvailable;
    displayMaxQty = comboAvailable ? effectiveStock : 0;
    displayAvailabilityMsg = getStockAvailabilityMessage(effectiveStock);
  }

  // Determine badges
  const badges: { text: string; className: string }[] = [];
  if (isNewArrival) badges.push({ text: "New Arrival", className: "bg-primary text-white" });
  if (isBestSeller) badges.push({ text: "Best Seller", className: "bg-text-primary text-white" });
  if (isFeatured) badges.push({ text: "Featured", className: "bg-text-secondary text-white" });
  if (product.isCombo) {
    badges.push({
      text: comboEndsInFuture ? "Christmas Combo" : "Combo",
      className: "bg-orange-100 text-orange-800 border border-orange-200 text-xs font-medium",
    });
  }

  const whatsAppMessage = encodeURIComponent(
    `Hi Affordable Wigs Gh, I'm interested in "${name}". Is it available?`
  );
  const whatsAppLink = `${CONTACT.whatsappLink}?text=${whatsAppMessage}`;

  const handleAddToCart = () => {
    if (!displayPurchasable || isAuthLoading) return;

    setIsAdding(true);
    const cartProduct = convertToCartProduct(product);
    addToCartWithAuth(cartProduct, quantity, stylingType, stylingName, stylingPrice);

    if (isAuthenticated) {
      setTimeout(() => {
        setIsAdding(false);
        setIsCartOpen(true);
      }, 500);
    } else {
      setIsAdding(false);
    }
  };

  // Clamp quantity to max allowed whenever stockQuantity changes
  const safeQuantity = Math.min(quantity, maxQty);
  const effectiveQuantity = purchasable ? safeQuantity : 0;

  return (
    <div className="space-y-6">
      {/* Category */}
      {category && (
        <Link
          href={`/shop?category=${category.slug}`}
          className="text-sm text-primary hover:underline"
        >
          {category.name}
        </Link>
      )}

      {/* Product Name */}
      <h1 className="font-heading text-3xl md:text-4xl text-text-primary">
        {name}
      </h1>
      {code && <p className="text-xs text-text-light">Code: {code}</p>}

      {/* Customer rating */}
      {reviewStats && reviewStats.count > 0 && (
        <div className="flex items-center gap-2">
          <StarRating rating={reviewStats.average} count={reviewStats.count} size="md" showCount />
        </div>
      )}

      {/* Badges */}
      {badges.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {badges.map((badge, index) => (
            <span
              key={index}
              className={`px-3 py-1 rounded-full text-xs font-medium border ${badge.className}`}
            >
              {badge.text}
            </span>
          ))}
        </div>
      )}

      {product.isCombo && comboOfferEnds && (
        <p className="text-xs text-orange-700 font-medium">
          Offer ends {comboOfferEnds}
        </p>
      )}

      {/* Short Description */}
      {shortDescription && (
        <p className="text-text-light text-lg">{shortDescription}</p>
      )}

      {/* Price */}
      <div className="flex items-center gap-3">
        <span className="text-3xl font-medium text-text-primary">
          {BRAND.currencySymbol}{price.toLocaleString()}
        </span>
        {compareAtPrice && compareAtPrice > price && (
          <span className="text-xl text-neutral-taupe line-through">
            {BRAND.currencySymbol}{compareAtPrice.toLocaleString()}
          </span>
        )}
        {product.isCombo && product.regularTotal && product.regularTotal > price && (
          <span className="text-xl text-neutral-taupe line-through">
            {BRAND.currencySymbol}{product.regularTotal.toLocaleString()}
          </span>
        )}
        {compareAtPrice && compareAtPrice > price && (
          <span className="px-2 py-1 bg-primary text-white text-xs font-medium rounded">
            Save {BRAND.currencySymbol}{(compareAtPrice - price).toLocaleString()}
          </span>
        )}
        {product.isCombo && product.savings && product.savings > 0 && (
          <span className="px-2 py-1 bg-green-100 text-green-800 text-xs font-medium rounded">
            Save {BRAND.currencySymbol}{product.savings.toLocaleString()}
          </span>
        )}
      </div>

      {/* ── Stock Status ── */}
      <div className="flex items-center gap-2">
        {displayIsOutOfStock ? (
          <>
            <span className="w-5 h-5 rounded-full bg-red-500 inline-block" />
            <span className="text-sm text-red-600 font-medium">Out of Stock</span>
          </>
        ) : isLowStock ? (
          <>
            <FiAlertTriangle className="w-5 h-5 text-amber-500" />
            <span className="text-sm text-amber-600 font-medium">
              Low Stock — {displayAvailabilityMsg}
            </span>
          </>
        ) : (
          <>
            <FiCheck className="w-5 h-5 text-green-600" />
            <span className="text-sm text-green-700 font-medium">
              In Stock — {displayAvailabilityMsg}
            </span>
          </>
        )}
      </div>

      {/* ── Combo Components ── */}
      {product.isCombo && product.components && product.components.length > 0 && (
        <div className="mt-6 p-4 border border-neutral-light rounded-premium bg-background-sand/30">
          <h3 className="font-heading text-sm mb-3">This combo includes</h3>
          <div className="space-y-3">
            {product.components.map((comp) => (
              <div
                key={comp.productId}
                className="flex items-center gap-3"
              >
                <div className="w-12 h-12 flex-shrink-0 rounded-md overflow-hidden bg-neutral-light">
                  {comp.mainImage ? (
                    <Image
                      src={comp.mainImage}
                      alt={comp.name}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <span className="text-xs text-text-light">no image</span>
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <Link
                    href={`/shop/${comp.slug}`}
                    className="text-sm font-medium text-text-primary hover:underline"
                  >
                    {comp.name}
                  </Link>
                  <p className="text-xs text-text-light">
                    Qty {comp.quantity} × {BRAND.currencySymbol}{comp.price.toLocaleString()}
                  </p>
                </div>
                <span className="text-sm font-medium text-text-primary">
                  {BRAND.currencySymbol}{(comp.price * comp.quantity).toLocaleString()}
                </span>
              </div>
            ))}
            <div className="mt-2 pt-2 border-t border-neutral-light flex justify-between text-sm">
              <span className="text-text-light">Combo subtotal</span>
              <span className="text-text-primary font-medium">
                {BRAND.currencySymbol}{product.regularTotal?.toLocaleString() ?? 0}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ── Styling Selector ── */}
      {displayPurchasable && (
        <>
          <StylingSelector
            value={stylingType}
            onChange={(type, name, price) => {
              setStylingType(type);
              setStylingName(name);
              setStylingPrice(price);
            }}
          disabled={isAdding || isAuthLoading}
          />
        </>
      )}

      {/* ── Quantity Selector ── */}
      {displayPurchasable && (
        <div className="flex items-center gap-4">
          <span className="text-sm text-text-light">Quantity</span>
          <div className="flex items-center border border-neutral-light rounded-premium">
            <button
              onClick={() => setQuantity(Math.max(1, effectiveQuantity - 1))}
              disabled={effectiveQuantity <= 1}
              className="w-10 h-10 flex items-center justify-center text-text-light hover:text-text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
              </svg>
            </button>
            <span className="w-12 h-10 flex items-center justify-center border-x border-neutral-light text-text-primary font-medium">
              {effectiveQuantity}
            </span>
            <button
              onClick={() => setQuantity(Math.min(maxQty, effectiveQuantity + 1))}
              disabled={effectiveQuantity >= displayMaxQty}
              className="w-10 h-10 flex items-center justify-center text-text-light hover:text-text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* ── Add to Cart Button ── */}
      {displayPurchasable ? (
        <Button
          variant="primary"
          size="lg"
          onClick={handleAddToCart}
          disabled={isAdding}
          className="w-full flex items-center justify-center gap-2"
        >
          {isAdding ? (
            <>
              <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              Adding...
            </>
          ) : (
            <>
              <FiShoppingBag className="w-5 h-5" />
              Add to Cart
            </>
          )}
        </Button>
      ) : (
        <div className="w-full py-3.5 bg-gray-200 text-gray-500 text-center rounded-premium font-medium cursor-not-allowed select-none">
          Out of Stock
        </div>
      )}

      {/* WhatsApp Inquiry Button */}
      <a
        href={whatsAppLink}
        target="_blank"
        rel="noopener noreferrer"
        className="block w-full"
      >
        <Button
          variant="secondary"
          size="lg"
          className="w-full flex items-center justify-center gap-2"
        >
          <FiMessageCircle className="w-5 h-5" />
          Inquire on WhatsApp
        </Button>
      </a>

      {/* Description */}
      {description && (
        <div className="pt-4 border-t border-neutral-nude">
          <h3 className="font-heading text-lg mb-3">Description</h3>
          <div className="text-text-light leading-relaxed whitespace-pre-line">
            {description}
          </div>
        </div>
      )}

      {/* Product Specifications */}
      {(length || texture || capSize || laceType || density) && (
        <div className="pt-4 border-t border-neutral-nude">
          <h3 className="font-heading text-lg mb-3">Specifications</h3>
          <div className="space-y-2">
            {texture && (
              <div className="flex justify-between text-sm">
                <span className="text-neutral-taupe">Texture</span>
                <span className="text-text-primary font-medium">{texture}</span>
              </div>
            )}
            {length && (
              <div className="flex justify-between text-sm">
                <span className="text-neutral-taupe">Length</span>
                <span className="text-text-primary font-medium">{length}</span>
              </div>
            )}
            {capSize && (
              <div className="flex justify-between text-sm">
                <span className="text-neutral-taupe">Cap Size</span>
                <span className="text-text-primary font-medium">{capSize}</span>
              </div>
            )}
            {laceType && (
              <div className="flex justify-between text-sm">
                <span className="text-neutral-taupe">Lace Type</span>
                <span className="text-text-primary font-medium">{laceType}</span>
              </div>
            )}
            {density && (
              <div className="flex justify-between text-sm">
                <span className="text-neutral-taupe">Density</span>
                <span className="text-text-primary font-medium">{density}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tags */}
      {tags && tags.length > 0 && (
        <div className="pt-4 border-t border-neutral-nude">
          <h3 className="font-heading text-sm mb-3">Tags</h3>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <Link
                key={tag}
                href={`/shop?search=${encodeURIComponent(tag)}`}
                className="px-3 py-1 text-xs bg-background-sand text-text-light rounded-full hover:bg-neutral-nude transition-colors"
              >
                {tag}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default ProductInfoPanel;
