"use client";

import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { BRAND } from "@/constants";
import { CartItem } from "@/types/cart";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { isOverStock, getStockAvailabilityMessage } from "@/lib/inventory";
import { StylingSelector } from "@/components/cart/StylingSelector";
import { Button } from "@/components/ui";

export function CartDrawer() {
  const { cart, isCartOpen, setIsCartOpen, removeFromCart, updateQuantity, updateStyling } = useCart();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [imageErrors, setImageErrors] = useState<Set<string>>(new Set());
  const [stockWarning, setStockWarning] = useState<string | null>(null);
  const [editingStylingId, setEditingStylingId] = useState<string | null>(null);

  const handleImageError = (productId: string) => {
    setImageErrors(prev => new Set(prev).add(productId));
  };

  const hasImageError = (productId: string) => imageErrors.has(productId);

  const comboEndsInFuture = (comboEndsAt?: Date | string): boolean => {
    if (!comboEndsAt) return false;
    const endsAt = new Date(comboEndsAt);
    return !isNaN(endsAt.getTime()) && endsAt.getTime() > Date.now();
  };

  const showStockWarning = (message: string) => {
    setStockWarning(message);
    setTimeout(() => setStockWarning(null), 3000);
  };

  const handleIncreaseQty = (item: CartItem) => {
    const availableStock = item.product.stockQuantity ?? 0;
    if (isOverStock(item.quantity + 1, availableStock)) {
      const msg = getStockAvailabilityMessage(availableStock);
      showStockWarning(msg ?? "Cannot add more — stock limit reached");
      return;
    }
    updateQuantity(item.product._id, item.quantity + 1);
  };

  const handleStylingChange = (item: CartItem) => (stylingType: string, stylingName: string, stylingPrice: number) => {
    updateStyling(item.product._id, stylingType, stylingName, stylingPrice);
    setEditingStylingId(null);
  };

  if (!isCartOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-50 transition-opacity"
        onClick={() => setIsCartOpen(false)}
      />

      {/* Drawer */}
      <div className="fixed top-0 right-0 bottom-0 w-full max-w-md bg-background z-50 shadow-xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-neutral-light">
          <h2 className="font-heading text-xl font-semibold text-text-primary">
            Your Cart ({cart.items.length})
          </h2>
          <button
            onClick={() => setIsCartOpen(false)}
            className="p-2 text-text-light hover:text-text-primary transition-colors"
            aria-label="Close cart"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Stock Warning Banner */}
        {stockWarning && (
          <div className="mx-6 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-premium text-amber-700 text-sm animate-fade-in">
            {stockWarning}
          </div>
        )}

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-6">
          {cart.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <svg className="w-16 h-16 text-neutral-light mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
              <p className="text-text-light mb-4">Your cart is empty</p>
              <button
                onClick={() => setIsCartOpen(false)}
                className="text-primary hover:text-primary-700 transition-colors font-medium"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {cart.items.map((item: CartItem) => {
                const availableStock = item.product.stockQuantity ?? 0;
                const atStockLimit = item.quantity >= availableStock && availableStock > 0;
                const isEditing = editingStylingId === item.product._id;

                return (
                  <div
                    key={item.product._id}
                    className="p-4 bg-background-sand/30 rounded-premium"
                  >
                    <div className="flex gap-4">
                      {/* Product Image */}
                      <div className="relative w-20 h-24 flex-shrink-0 bg-background-ivory rounded-md overflow-hidden">
                        {item.product.mainImage && !hasImageError(item.product._id.toString()) ? (
                          <Image
                            src={item.product.mainImage}
                            alt={item.product.name}
                            fill
                            sizes="80px"
                            className="object-cover"
                            onError={() => handleImageError(item.product._id.toString())}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <svg className="w-8 h-8 text-neutral-nude" fill="currentColor" viewBox="0 0 24 24">
                              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />
                            </svg>
                          </div>
                        )}
                      </div>

                      {/* Product Details */}
                    <div className="flex-1 flex flex-col">
                      <div className="flex items-center gap-2">
                        <h3 className="font-heading text-sm font-medium text-text-primary line-clamp-2">
                          {item.product.name}
                        </h3>
                        {item.product.isCombo && (
                          <span className="text-xs font-medium px-2 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200">
                            {comboEndsInFuture(item.product.comboEndsAt) ? "Christmas Combo" : "Combo"}
                          </span>
                        )}
                      </div>
                        <p className="text-sm text-neutral-taupe mt-1">
                          {BRAND.currencySymbol}{item.product.price.toLocaleString()}
                        </p>

                        {/* Styling info */}
                        {item.stylingType !== "none" && !isEditing && (
                          <p className="text-xs text-primary font-medium mt-1">
                            + {item.stylingName}: +{BRAND.currencySymbol}{item.stylingPrice.toLocaleString()}
                          </p>
                        )}

                        {isEditing ? (
                          <div className="mt-2">
                            <StylingSelector
                              value={item.stylingType}
                              onChange={handleStylingChange(item)}
                            />
                          </div>
                        ) : (
                          <button
                            onClick={() => setEditingStylingId(item.product._id)}
                            className="mt-1 text-xs text-neutral-taupe hover:text-primary transition-colors text-left"
                          >
                            {item.stylingType === "none" ? "Add Styling" : "Change Styling"}
                          </button>
                        )}

                        {/* Stock warning in cart item */}
                        {availableStock > 0 && atStockLimit && (
                          <p className="text-xs text-amber-600 font-medium mt-1">
                            Max {availableStock} in stock
                          </p>
                        )}
                        {availableStock === 0 && (
                          <p className="text-xs text-red-600 font-medium mt-1">
                            Out of stock — remove to proceed
                          </p>
                        )}

                        {/* Combo components */}
                        {item.product.isCombo && item.product.components && item.product.components.length > 0 && (
                          <div className="mt-3 p-2 bg-orange-50 rounded border border-orange-100">
                            <p className="text-xs font-medium text-orange-800 mb-1">This combo includes</p>
                            <div className="space-y-1">
                              {item.product.components.map((comp) => (
                                <div
                                  key={comp.productId}
                                  className="flex items-center gap-2 text-xs"
                                >
                                  <span className="text-orange-700">{comp.quantity}×</span>
                                  <span className="text-text-light">{comp.name}</span>
                                  <span className="ml-auto text-text-primary">
                                    {BRAND.currencySymbol}{((comp as unknown as { price: number }).price * comp.quantity).toLocaleString()}
                                  </span>
                                </div>
                              ))}
                              <div className="mt-1 flex justify-end text-xs font-medium text-orange-800">
                                Combo subtotal: {BRAND.currencySymbol}{(item.product.components as unknown as { price: number; quantity: number }[]).reduce((s, c) => s + c.price * c.quantity, 0).toLocaleString()}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Quantity Controls */}
                        <div className="flex items-center gap-3 mt-3">
                          <button
                            onClick={() => updateQuantity(item.product._id, item.quantity - 1)}
                            disabled={item.quantity <= 1}
                            className="w-8 h-8 flex items-center justify-center border border-neutral-light rounded-md text-text-light hover:text-text-primary hover:border-text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                            </svg>
                          </button>
                          <span className="text-sm font-medium text-text-primary w-8 text-center">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => handleIncreaseQty(item)}
                            disabled={atStockLimit}
                            className="w-8 h-8 flex items-center justify-center border border-neutral-light rounded-md text-text-light hover:text-text-primary hover:border-text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                          </button>
                        </div>
                      </div>

                      {/* Remove Button */}
                      <button
                        onClick={() => removeFromCart(item.product._id)}
                        className="self-start p-1 text-neutral-taupe hover:text-red-500 transition-colors"
                        aria-label="Remove item"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        {cart.items.length > 0 && (
          <div className="p-6 border-t border-neutral-light bg-background-sand/20">
            {/* Subtotal */}
            <div className="flex items-center justify-between mb-2">
              <span className="text-text-light">Products Subtotal</span>
              <span className="text-lg font-medium text-text-primary">
                {BRAND.currencySymbol}{cart.subtotal.toLocaleString()}
              </span>
            </div>

            {/* Styling Total */}
            <div className="flex items-center justify-between mb-4">
              <span className="text-text-light">Styling Total</span>
              <span className="text-lg font-medium text-text-primary">
                {BRAND.currencySymbol}{cart.stylingTotal.toLocaleString()}
              </span>
            </div>

            {/* Total */}
            <div className="flex items-center justify-between mb-4 pt-3 border-t border-neutral-light">
              <span className="font-medium text-text-primary">Total</span>
              <span className="text-xl font-medium text-text-primary">
                {BRAND.currencySymbol}{cart.total.toLocaleString()}
              </span>
            </div>

            {/* Checkout Button */}
            {!isAuthenticated && (
              <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-premium text-red-700 text-sm">
                Sign in or create an account to complete your order
              </div>
            )}
            <Button
              variant="primary"
              size="lg"
              onClick={() => {
                setIsCartOpen(false);
                if (!isAuthenticated) {
                  router.push("/account/login?callback=/checkout");
                  return;
                }
                router.push("/checkout");
              }}
              className="w-full py-3 text-center font-medium hover:bg-primary-700 transition-colors"
            >
              Proceed to Checkout
            </Button>

            {/* Continue Shopping */}
            <button
              onClick={() => setIsCartOpen(false)}
              className="block w-full py-3 mt-3 text-text-light text-center hover:text-text-primary transition-colors text-sm"
            >
              Continue Shopping
            </button>
          </div>
        )}
      </div>
    </>
  );
}
