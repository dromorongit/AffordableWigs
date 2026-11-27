import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { IUser } from "@/models";

// JWT secret: never fall back to a hardcoded value in production. In
// development a clearly-labelled dev-only fallback is allowed so the app
// can run without configuring JWT_SECRET locally.
function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === "production" && !secret) {
    throw new Error("JWT_SECRET is required in production");
  }
  return secret || "dev-only-insecure-jwt-secret-do-not-use-in-production";
}

const JWT_EXPIRES_IN = "7d";
const CUSTOMER_COOKIE_NAME = "customer_token";

export interface CustomerPayload {
  id: string;
  email: string;
  name: string;
  role: "customer";
}

/**
 * Generate JWT token for customer
 */
export function generateCustomerToken(user: IUser): string {
  const payload: CustomerPayload = {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: "customer",
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: JWT_EXPIRES_IN });
}

/**
 * Verify JWT token for customer. Rejects tokens that lack the customer role
 * claim (including admin tokens), even when signed with the same secret.
 */
export function verifyCustomerToken(token: string): CustomerPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as CustomerPayload;
    if (decoded.role !== "customer") {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Set customer auth cookie (httpOnly, secure)
 */
export async function setCustomerCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(CUSTOMER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7, // 7 days
    path: "/",
  });
}

/**
 * Get customer auth cookie
 */
export async function getCustomerCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(CUSTOMER_COOKIE_NAME);
  return token?.value || null;
}

/**
 * Remove customer auth cookie
 */
export async function removeCustomerCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(CUSTOMER_COOKIE_NAME);
}

/**
 * Get current customer from cookie (without DB lookup)
 */
export async function getCurrentCustomer(): Promise<CustomerPayload | null> {
  const token = await getCustomerCookie();
  if (!token) return null;
  return verifyCustomerToken(token);
}

/**
 * Extract token from Authorization header
 */
export function getTokenFromHeader(authHeader: string | null): string | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.substring(7);
}