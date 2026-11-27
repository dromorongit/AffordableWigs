/**
 * Shared utilities.
 */

/**
 * Escape user-supplied input so it is safe to interpolate into a MongoDB
 * $regex pattern. Prevents regex injection / ReDoS from search params.
 */
export function escapeRegex(input: string): RegExp {
  return new RegExp(input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

/**
 * Delivery-fee rules used by the site.
 *
 * The storefront offers free nationwide delivery (checkout hard-codes
 * `shipping: 0` and the brand promises "Nationwide Delivery"), so the
 * server-computed delivery fee is always 0 GHS. This function is the single
 * place where that rule lives so payment initialization recomputes it
 * server-side instead of trusting the client.
 */
export interface DeliveryFeeResult {
  deliveryFee: number;
  shipping: number;
}

export function computeDeliveryFee(_subtotal: number): DeliveryFeeResult {
  // Free nationwide delivery on all orders.
  const deliveryFee = 0;
  return { deliveryFee, shipping: deliveryFee };
}
