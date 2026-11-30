/**
 * Input Validation & Sanitization Utilities
 */

import { z, ZodError } from "zod";
import { ORDER_STATUSES } from "@/lib/orderStatus";

/**
 * Sanitize string input to prevent XSS and injection
 */
export function sanitizeString(input: string): string {
  if (typeof input !== "string") return "";
  
  return input
    .replace(/[<>]/g, "")
    .replace(/javascript:/gi, "")
    .replace(/on\w+=/gi, "")
    .trim();
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate phone number (Ghana format)
 */
export function isValidPhone(phone: string): boolean {
  const phoneRegex = /^(\+233|0|233)[0-9]{9}$/;
  return phoneRegex.test(phone.replace(/\s/g, ""));
}

/**
 * Validate URL format
 */
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Validate price is positive number
 */
export function isValidPrice(price: number): boolean {
  return typeof price === "number" && price > 0 && isFinite(price);
}

/**
 * Validate quantity is non-negative integer
 */
export function isValidQuantity(quantity: number): boolean {
  return typeof quantity === "number" && Number.isInteger(quantity) && quantity >= 0;
}

// Product validation schema
export const productSchema = z.object({
  name: z.string()
    .min(1, "Product name is required")
    .max(200, "Product name cannot exceed 200 characters")
    .transform(sanitizeString),
  code: z.string()
    .trim()
    .max(20, "Product code cannot exceed 20 characters")
    .regex(/^[A-Za-z0-9_-]+$/, "Product code may only contain letters, digits, hyphens and underscores")
    .optional(),
  category: z.string().min(1, "Category is required"),
  price: z.number()
    .positive("Price must be a positive number")
    .max(1000000, "Price cannot exceed 1,000,000"),
  compareAtPrice: z.number().optional(),
  stockQuantity: z.number()
    .int("Stock quantity must be an integer")
    .min(0, "Stock quantity cannot be negative"),
  mainImage: z.string().min(1, "Main image is required"),
  images: z.array(z.string()).optional(),
  shortDescription: z.string().max(300).optional(),
  description: z.string().optional(),
  isFeatured: z.boolean().optional(),
  isBestSeller: z.boolean().optional(),
  isNewArrival: z.boolean().optional(),
  isActive: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  length: z.string().optional(),
  texture: z.string().optional(),
  color: z.string().optional(),
  capSize: z.string().optional(),
  laceType: z.string().optional(),
  density: z.string().optional(),
  isCombo: z.boolean().optional(),
  comboItems: z.array(
    z.object({
      productId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid component product ID"),
      quantity: z.number().int("Component quantity must be a whole number").min(1, "Component quantity must be at least 1").max(5, "Component quantity cannot exceed 5"),
    })
  ).optional(),
  comboEndsAt: z.string().nullable().optional(),
});

export const productComboSchema = productSchema.refine((data) => {
  if (!data.isCombo) return true;
  const items = data.comboItems || [];
  if (items.length < 2 || items.length > 4) return false;
  const ids = items.map((i) => i.productId);
  if (new Set(ids).size !== ids.length) return false;
  if (!Number.isFinite(Number(data.price)) || Number(data.price) <= 0) return false;
  return true;
}, {
  message: "Combos require 2 to 4 distinct components and a price greater than 0",
  path: ["comboItems"],
});

// Category validation schema
export const categorySchema = z.object({
  name: z.string()
    .min(1, "Category name is required")
    .max(100, "Category name cannot exceed 100 characters")
    .transform(sanitizeString),
  description: z.string().max(500).optional(),
  image: z.string()
    .optional()
    .refine((val) => !val || isValidUrl(val), { message: "Image must be a valid URL" }),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

// Service validation schema
export const serviceSchema = z.object({
  title: z.string()
    .min(1, "Service title is required")
    .max(150, "Title cannot exceed 150 characters")
    .transform(sanitizeString),
  description: z.string()
    .min(1, "Description is required")
    .max(2000, "Description cannot exceed 2000 characters")
    .transform(sanitizeString),
  image: z.string()
    .optional()
    .refine((val) => !val || isValidUrl(val), { message: "Image must be a valid URL" }),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

// Styling service validation schema
export const stylingServiceSchema = z.object({
  name: z.string()
    .min(1, "Service name is required")
    .max(200, "Service name cannot exceed 200 characters")
    .transform(sanitizeString),
  slug: z.string()
    .min(1, "Slug is required")
    .max(200, "Slug cannot exceed 200 characters")
    .transform(sanitizeString),
  description: z.string()
    .min(1, "Description is required")
    .max(2000, "Description cannot exceed 2000 characters")
    .transform(sanitizeString),
  price: z.number()
    .nonnegative("Price must be zero or greater"),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
  estimatedDuration: z.string()
    .min(1, "Estimated duration is required")
    .max(100, "Estimated duration cannot exceed 100 characters")
    .optional(),
});

// Admin order status update schema (orderStatus only)
export const orderStatusSchema = z.object({
  orderStatus: z.enum(ORDER_STATUSES as unknown as [string, ...string[]], {
    required_error: "Order status is required",
    invalid_type_error: "Order status must be one of: Processing, Paid, Ready for Delivery, Shipped, Delivered, Cancelled",
  }),
});

// Legacy review validation schema (admin)
export const reviewSchema = z.object({
  customerName: z.string()
    .min(1, "Customer name is required")
    .max(100, "Name cannot exceed 100 characters")
    .transform(sanitizeString),
  message: z.string()
    .min(1, "Review message is required")
    .max(2000, "Message cannot exceed 2000 characters")
    .transform(sanitizeString),
  rating: z.number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  isVisible: z.boolean().optional(),
});

// Settings validation schema (admin)
export const settingsSchema = z.object({
  maintenanceMode: z.boolean(),
});

// Order validation schema
export const orderSchema = z.object({
  customer: z.object({
    fullName: z.string()
      .min(1, "Full name is required")
      .max(100, "Name cannot exceed 100 characters")
      .transform(sanitizeString),
    phone: z.string()
      .min(1, "Phone number is required")
      .refine(isValidPhone, { message: "Invalid phone number format" }),
    email: z.string()
      .email("Invalid email address")
      .transform((val: string) => val.toLowerCase().trim()),
    deliveryAddress: z.string()
      .min(1, "Delivery address is required")
      .max(500, "Address cannot exceed 500 characters")
      .transform(sanitizeString),
    cityOrTown: z.string()
      .min(1, "City/Town is required")
      .max(100, "City/Town cannot exceed 100 characters")
      .transform(sanitizeString),
    regionOrArea: z.string()
      .min(1, "Region/Area is required")
      .max(100, "Region/Area cannot exceed 100 characters")
      .transform(sanitizeString),
    orderNotes: z.string().max(1000).optional(),
  }),
  items: z.array(z.object({
    product: z.object({
      _id: z.string(),
      name: z.string(),
      slug: z.string(),
      price: z.number(),
    }),
    quantity: z.number().int().positive("Quantity must be at least 1"),
  })).min(1, "Order must have at least one item"),
  subtotal: z.number().positive(),
  total: z.number().positive(),
  currency: z.string().optional(),
});

// Admin login schema
export const adminLoginSchema = z.object({
  email: z.string()
    .email("Invalid email address")
    .transform((val: string) => val.toLowerCase().trim()),
  password: z.string()
    .min(1, "Password is required")
    .max(100, "Password cannot exceed 100 characters"),
});

// Customer registration schema
export const registerSchema = z.object({
  email: z.string()
    .email("Invalid email address")
    .transform((val: string) => val.toLowerCase().trim()),
  password: z.string()
    .min(8, "Password must be at least 8 characters")
    .max(100, "Password cannot exceed 100 characters"),
  name: z.string()
    .min(1, "Name is required")
    .max(100, "Name cannot exceed 100 characters")
    .transform(sanitizeString),
});

// Customer login schema
export const loginSchema = z.object({
  email: z.string()
    .email("Invalid email address")
    .transform((val: string) => val.toLowerCase().trim()),
  password: z.string()
    .min(1, "Password is required")
    .max(100, "Password cannot exceed 100 characters"),
});

// Profile update schema
export const profileUpdateSchema = z.object({
  name: z.string()
    .min(1, "Name is required")
    .max(100, "Name cannot exceed 100 characters")
    .transform(sanitizeString)
    .optional(),
  phone: z.string()
    .max(20, "Phone number cannot exceed 20 characters")
    .optional(),
  addresses: z.array(z.object({
    fullName: z.string().min(1).max(100),
    phone: z.string().min(1).max(20),
    deliveryAddress: z.string().min(1).max(500),
    cityOrTown: z.string().min(1).max(100),
    regionOrArea: z.string().min(1).max(100),
    isDefault: z.boolean().optional(),
  })).optional(),
});

// Payment initialization schema
export const paymentInitSchema = z.object({
  customer: z.object({
    fullName: z.string().min(1).max(100),
    phone: z.string().min(1),
    email: z.string().email(),
    deliveryAddress: z.string().min(1).max(500),
    cityOrTown: z.string().min(1).max(100),
    regionOrArea: z.string().min(1).max(100),
    orderNotes: z.string().max(1000).optional(),
  }),
  items: z.array(z.object({
    product: z.object({
      _id: z.string(),
      name: z.string(),
      slug: z.string(),
      price: z.number(),
      mainImage: z.string().optional(),
    }),
    quantity: z.number().int().positive(),
    stylingType: z.string().optional(),
    stylingName: z.string().optional(),
    stylingPrice: z.number().optional(),
    stylingInstructions: z.string().max(500).optional(),
    estimatedDuration: z.string().max(50).optional(),
  })).min(1),
  subtotal: z.number().positive(),
  stylingTotal: z.number().nonnegative(),
  shipping: z.number().nonnegative().default(0),
  total: z.number().positive(),
  currency: z.string().optional(),
});

// Payment verification schema
export const paymentVerifySchema = z.object({
  reference: z.string().min(1, "Payment reference is required"),
  orderNumber: z.string().optional(),
});

// Product review schemas
export const createProductReviewSchema = z.object({
  orderId: z.string().min(1, "Order ID is required"),
  productId: z.string().min(1, "Product ID is required"),
  rating: z.number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  title: z.string()
    .trim()
    .max(100, "Title cannot exceed 100 characters")
    .optional()
    .default("")
    .transform(sanitizeString),
  comment: z.string()
    .trim()
    .min(10, "Comment must be at least 10 characters")
    .max(1000, "Comment cannot exceed 1000 characters")
    .transform(sanitizeString),
});

export const updateProductReviewSchema = z.object({
  rating: z.number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5")
    .optional(),
  title: z.string()
    .trim()
    .max(100, "Title cannot exceed 100 characters")
    .optional()
    .transform((val: string | undefined) => sanitizeString(val || "")),
  comment: z.string()
    .trim()
    .min(10, "Comment must be at least 10 characters")
    .max(1000, "Comment cannot exceed 1000 characters")
    .optional()
    .transform((val: string | undefined) => sanitizeString(val || ""))
}).refine((data) => Object.keys(data).length > 0, {
  message: "At least one field (rating, title, or comment) is required",
});

// Product review moderation schema (admin)
export const moderateProductReviewSchema = z.object({
  action: z.enum(["approve", "reject", "unpublish"], {
    required_error: "Action is required",
    invalid_type_error: "Action must be approve, reject, or unpublish",
  }),
  rejectionReason: z.string()
    .trim()
    .min(5, "Rejection reason must be at least 5 characters")
    .max(300, "Rejection reason cannot exceed 300 characters")
    .optional()
    .default(""),
}).refine((data) => {
  if (data.action === "reject") {
    return data.rejectionReason.length >= 5;
  }
  return true;
}, {
  message: "Rejection reason is required when rejecting a review (5–300 characters)",
  path: ["rejectionReason"],
});

// Type exports
export type ProductInput = z.infer<typeof productSchema>;
export type CategoryInput = z.infer<typeof categorySchema>;
export type ServiceInput = z.infer<typeof serviceSchema>;
export type StylingServiceInput = z.infer<typeof stylingServiceSchema>;
export type OrderStatusInput = z.infer<typeof orderStatusSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
export type SettingsInput = z.infer<typeof settingsSchema>;
export type OrderInput = z.infer<typeof orderSchema>;
export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type PaymentInitInput = z.infer<typeof paymentInitSchema>;
export type PaymentVerifyInput = z.infer<typeof paymentVerifySchema>;
export type CreateProductReviewInput = z.infer<typeof createProductReviewSchema>;
export type UpdateProductReviewInput = z.infer<typeof updateProductReviewSchema>;
export type ModerateProductReviewInput = z.infer<typeof moderateProductReviewSchema>;

/**
 * Validate and sanitize input with a given schema
 */
export function validateInput<T>(schema: z.ZodSchema<T>, data: unknown): {
  success: boolean;
  data?: T;
  errors?: string[];
} {
  const result = schema.safeParse(data);
  
  if (result.success) {
    return { success: true, data: result.data };
  }
  
  const errors = result.error.errors.map((err) => 
    `${err.path.join(".")}: ${err.message}`
  );
  
  return { success: false, errors };
}