"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { CartItem, CustomerInfo, OrderData } from "@/types/cart";
import { BRAND, CONTACT } from "@/constants";
import { Container, Section, Button } from "@/components/ui";

interface FormField {
  name: keyof CustomerInfo;
  label: string;
  placeholder: string;
  type: "text" | "email" | "tel" | "textarea";
  required: boolean;
}

const formFields: FormField[] = [
  { name: "fullName", label: "Full Name", placeholder: "Enter your full name", type: "text", required: true },
  { name: "phone", label: "Phone Number", placeholder: "Enter your phone number", type: "tel", required: true },
  { name: "email", label: "Email Address", placeholder: "Enter your email address", type: "email", required: true },
  { name: "deliveryAddress", label: "Delivery Address", placeholder: "Enter your delivery address", type: "textarea", required: true },
  { name: "cityOrTown", label: "City/Town", placeholder: "Enter your city or town", type: "text", required: true },
  { name: "regionOrArea", label: "Region/Area", placeholder: "Enter your region or area", type: "text", required: true },
  { name: "orderNotes", label: "Order Notes (Optional)", placeholder: "Any special instructions for delivery?", type: "textarea", required: false },
];

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, clearCart } = useCart();
  const { customer, isLoading, isAuthenticated } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageErrors, setImageErrors] = useState<Set<string>>(new Set());
  const [formData, setFormData] = useState<CustomerInfo>({
    fullName: "",
    phone: "",
    email: "",
    deliveryAddress: "",
    cityOrTown: "",
    regionOrArea: "",
    orderNotes: "",
  });
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof CustomerInfo, string>>>({});

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Require authentication to access checkout
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push("/account/login?callback=/checkout");
    }
  }, [isLoading, isAuthenticated, router]);

  // Prefill delivery details from the customer profile where available
  useEffect(() => {
    if (
      customer &&
      !formData.fullName &&
      !formData.email &&
      !formData.phone
    ) {
      const address = customer.addresses?.[0];
      setFormData((prev) => ({
        ...prev,
        fullName: customer.name || prev.fullName,
        email: customer.email || prev.email,
        phone: customer.phone || prev.phone,
        deliveryAddress: address?.deliveryAddress || prev.deliveryAddress,
        cityOrTown: address?.cityOrTown || prev.cityOrTown,
        regionOrArea: address?.regionOrArea || prev.regionOrArea,
      }));
    }
  }, [customer, formData.fullName, formData.email, formData.phone]);

  const handleImageError = (productId: string) => {
    setImageErrors(prev => new Set(prev).add(productId));
  };

  const hasImageError = (productId: string) => imageErrors.has(productId);

  useEffect(() => {
    if (cart.items.length === 0 && !isSubmitting) {
      router.push("/cart");
    }
  }, [cart.items.length, router, isSubmitting]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name as keyof CustomerInfo]) {
      setFormErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const validateForm = (): boolean => {
    const errors: Partial<Record<keyof CustomerInfo, string>> = {};

    formFields.forEach((field) => {
      if (field.required && !formData[field.name]) {
        errors[field.name] = `${field.label} is required`;
      }
    });

    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = "Please enter a valid email address";
    }

    if (formData.phone && !/^[\d\s+()-]{8,}$/.test(formData.phone)) {
      errors.phone = "Please enter a valid phone number";
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const initializePayment = async () => {
    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const stockIssues = cart.items.filter(
        (item) => (item.product.stockQuantity ?? 0) < item.quantity
      );
      if (stockIssues.length > 0) {
        const details = stockIssues
          .map((i) => `${i.product.name} (requested: ${i.quantity}, available: ${i.product.stockQuantity ?? 0})`)
          .join(", ");
        throw new Error(
          `Some items in your cart are no longer available in the requested quantity: ${details}. Please update your cart.`
        );
      }

      const orderData: OrderData = {
        customer: formData,
        items: cart.items,
        subtotal: cart.subtotal,
        stylingTotal: cart.stylingTotal,
        shipping: 0,
        total: cart.total,
        currency: BRAND.currency,
      };

      console.log("[Checkout DEBUG] Submitting payment initialization for:", formData.email);
      console.log("[Checkout DEBUG] Cart items count:", cart.items.length);
      console.log("[Checkout DEBUG] Subtotal:", cart.subtotal, "Styling:", cart.stylingTotal, "Total:", cart.total);

      const response = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(orderData),
      });

      console.log("[Checkout DEBUG] Initialize response status:", response.status);

      const data = await response.json();

      console.log("[Checkout DEBUG] Initialize response data:", data);

      if (!response.ok) {
        console.error("[Checkout DEBUG] Initialize failed:", data.message);
        throw new Error(data.message || "Failed to initialize payment");
      }

      if (data.authorizationUrl) {
        console.log("[Checkout DEBUG] Redirecting to Paystack authorization_url:", data.authorization_url);
        console.log("[Checkout DEBUG] orderNumber:", data.orderNumber);
        console.log("[Checkout DEBUG] reference:", data.reference);
        window.location.href = data.authorizationUrl;
      } else {
        console.error("[Checkout DEBUG] No authorizationUrl in response");
        throw new Error("Payment authorization URL not received");
      }
    } catch (err) {
      console.error("[Checkout DEBUG] Payment initialization error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Failed to initialize payment. Please try again."
      );
      setIsSubmitting(false);
    }
  };

  // Show a spinner while auth state is being resolved
  if (isLoading) {
    return (
      <main className="pt-20">
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <svg className="w-8 h-8 animate-spin text-primary mb-2" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <p className="text-text-light">Loading your account...</p>
        </div>
      </main>
    );
  }

  // Unauthenticated users are redirected to login (effect above); render a friendly state
  if (!isAuthenticated) {
    return (
      <main className="pt-20">
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <svg className="w-8 h-8 animate-spin text-primary mb-2" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <p className="text-text-light">Sign in required — redirecting...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="pt-20">
      <Section background="cream" padding="sm">
        <Container>
          <h1 className="font-heading text-3xl md:text-4xl text-text-primary">
            Checkout
          </h1>
        </Container>
      </Section>

      <Section background="white" padding="lg">
        <Container>
          {cart.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <p className="text-text-light mb-8">Your cart is empty.</p>
              <Link
                href="/shop"
                className="inline-block px-8 py-3 bg-primary text-white rounded-premium font-medium hover:bg-primary-700 transition-colors"
              >
                Continue Shopping
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Delivery Form */}
              <div className="lg:col-span-2">
                <div className="bg-background rounded-premium p-6 border border-neutral-light">
                  <h2 className="font-heading text-xl text-text-primary mb-6">
                    Delivery Details
                  </h2>

                  {error && (
                    <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-premium text-red-700">
                      {error}
                    </div>
                  )}

                  <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
                    {formFields.map((field) => (
                      <div key={field.name}>
                        <label
                          htmlFor={field.name}
                          className="block text-sm font-medium text-text-light mb-2"
                        >
                          {field.label}
                          {field.required && (
                            <span className="text-red-500 ml-1">*</span>
                          )}
                        </label>

                        {field.type === "textarea" ? (
                          <textarea
                            id={field.name}
                            name={field.name}
                            value={formData[field.name]}
                            onChange={handleChange}
                            placeholder={field.placeholder}
                            rows={3}
                            className={`w-full px-4 py-3 border rounded-premium text-text-primary placeholder:text-neutral-taupe focus:outline-none focus:ring-2 focus:ring-primary/50 transition-colors ${
                              formErrors[field.name]
                                ? "border-red-500"
                                : "border-neutral-light focus:border-primary"
                            }`}
                          />
                        ) : (
                          <input
                            type={field.type}
                            id={field.name}
                            name={field.name}
                            value={formData[field.name]}
                            onChange={handleChange}
                            placeholder={field.placeholder}
                            className={`w-full px-4 py-3 border rounded-premium text-text-primary placeholder:text-neutral-taupe focus:outline-none focus:ring-2 focus:ring-primary/50 transition-colors ${
                              formErrors[field.name]
                                ? "border-red-500"
                                : "border-neutral-light focus:border-primary"
                            }`}
                          />
                        )}

                        {formErrors[field.name] && (
                          <p className="mt-1 text-sm text-red-500">
                            {formErrors[field.name]}
                          </p>
                        )}
                      </div>
                    ))}
                  </form>
                </div>
              </div>

              {/* Order Summary */}
              <div className="lg:col-span-1">
                <div className="bg-background rounded-premium p-6 border border-neutral-light sticky top-24">
                  <h2 className="font-heading text-xl text-text-primary mb-6">
                    Order Summary
                  </h2>

                  {/* Cart Items */}
                  <div className="space-y-4 mb-6">
                    {cart.items.map((item: CartItem) => (
                      <div
                        key={item.product._id}
                        className="flex gap-3 pb-4 border-b border-neutral-light last:border-0"
                      >
                        <div className="relative w-16 h-20 flex-shrink-0 bg-background-ivory rounded-md overflow-hidden">
                          {item.product.mainImage && !hasImageError(item.product._id.toString()) ? (
                            <Image
                              src={item.product.mainImage}
                              alt={item.product.name}
                              fill
                              sizes="64px"
                              className="object-cover"
                              onError={() => handleImageError(item.product._id.toString())}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <svg
                                className="w-8 h-8 text-neutral-nude"
                                fill="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />
                              </svg>
                            </div>
                          )}
                        </div>

                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-sm text-text-primary line-clamp-1">
                              {item.product.name}
                            </p>
                            {item.product.isCombo && (
                              <span className="text-xs font-medium px-2 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200">
                                Combo
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-taupe">
                            Qty: {item.quantity}
                          </p>
                          {item.stylingType !== "none" && (
                            <>
                              <p className="text-xs text-primary">
                                {item.stylingName}: +{BRAND.currencySymbol}{item.stylingPrice.toLocaleString()}
                              </p>
                              {item.stylingInstructions && (
                                <p className="text-xs text-gray-500 mt-0.5 italic">
                                  {item.stylingInstructions}
                                </p>
                              )}
                            </>
                          )}

                          {/* Combo components */}
                          {item.product.isCombo && item.product.components && item.product.components.length > 0 && (
                            <div className="mt-2 p-2 bg-orange-50 rounded border border-orange-100">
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
                                      {BRAND.currencySymbol}{(comp.price * comp.quantity).toLocaleString()}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          <p className="text-sm font-medium text-text-primary mt-1">
                            {BRAND.currencySymbol}
                            {(item.product.price * item.quantity + item.stylingPrice * item.quantity).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Products Subtotal */}
                  <div className="flex justify-between items-center py-3 border-t border-neutral-light">
                    <span className="text-text-light">Products Subtotal</span>
                    <span className="text-lg font-medium text-text-primary">
                      {BRAND.currencySymbol}{cart.subtotal.toLocaleString()}
                    </span>
                  </div>

                  {/* Styling Total */}
                  <div className="flex justify-between items-center py-3 border-t border-neutral-light">
                    <span className="text-text-light">Styling Total</span>
                    <span className="text-lg font-medium text-text-primary">
                      {BRAND.currencySymbol}{cart.stylingTotal.toLocaleString()}
                    </span>
                  </div>

                  {/* Delivery fee */}
                  <div className="flex justify-between items-center py-3 border-t border-neutral-light">
                    <span className="text-text-light">Delivery fee: To be confirmed</span>
                  </div>
                  <p className="text-sm text-text-light mt-1">
                    Delivery fee will be confirmed after your order is placed.
                  </p>

                  {/* Total */}
                  <div className="flex justify-between items-center py-3 border-t border-neutral-light">
                    <span className="font-medium text-text-primary">Total</span>
                    <span className="text-xl font-medium text-text-primary">
                      {BRAND.currencySymbol}{cart.total.toLocaleString()}
                    </span>
                  </div>

                  {/* Pay Button */}
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={initializePayment}
                    disabled={isSubmitting}
                    className="w-full mt-6 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <svg
                          className="w-5 h-5 animate-spin"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          />
                        </svg>
                        Processing...
                      </>
                    ) : (
                      <>
                        <svg
                          className="w-5 h-5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                          />
                        </svg>
                        Pay {BRAND.currencySymbol}
                        {cart.total.toLocaleString()}
                      </>
                    )}
                  </Button>

                  {/* Help Text */}
                  <p className="mt-4 text-xs text-neutral-taupe text-center">
                    You will be redirected to Paystack to complete your payment securely.
                  </p>

                  {/* Cancel Link */}
                  <Link
                    href="/cart"
                    className="block w-full mt-3 py-3 text-text-light text-center hover:text-text-primary transition-colors text-sm"
                  >
                    Return to Cart
                  </Link>
                </div>
              </div>
            </div>
          )}
        </Container>
      </Section>
    </main>
  );
}
