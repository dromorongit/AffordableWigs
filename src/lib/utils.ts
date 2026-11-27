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
 * The delivery fee is to be decided later. For now the server-computed
 * delivery fee is always 0 GHS (checkout hard-codes `shipping: 0`), and the
 * order's shipping field stays at 0. This function is the single place where
 * that rule lives so payment initialization recomputes it server-side
 * instead of trusting the client.
 */
export interface DeliveryFeeResult {
  deliveryFee: number;
  shipping: number;
}

export function computeDeliveryFee(_subtotal: number): DeliveryFeeResult {
  // Delivery fee to be decided later; returns 0 for now.
  const deliveryFee = 0;
  return { deliveryFee, shipping: deliveryFee };
}
