export const ORDER_STATUSES = [
  "Processing",
  "Paid",
  "Ready for Delivery",
  "Shipped",
  "Delivered",
  "Cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
