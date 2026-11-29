import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { IAdmin } from "@/models";
import Admin from "@/models/Admin";

// Admin JWT secret. ADMIN_JWT_SECRET is the dedicated signing/verification
// secret for admin tokens. In development it falls back to JWT_SECRET so the
// app runs with a single configured secret locally; in production
// ADMIN_JWT_SECRET must be set explicitly so admin tokens cannot be forged
// with the customer (JWT_SECRET) key.
export function getAdminJwtSecret(): string {
  const secret = process.env.ADMIN_JWT_SECRET || process.env.JWT_SECRET;
  if (process.env.NODE_ENV === "production" && !process.env.ADMIN_JWT_SECRET) {
    throw new Error("ADMIN_JWT_SECRET is required in production");
  }
  return secret || "dev-only-insecure-jwt-secret-do-not-use-in-production";
}

const JWT_EXPIRES_IN = "7d";
const COOKIE_NAME = "admin_token";

export interface AdminPayload {
  id: string;
  email: string;
  name: string;
  role: "admin";
}

export function generateToken(admin: IAdmin): string {
  const payload: AdminPayload = {
    id: admin._id.toString(),
    email: admin.email,
    name: admin.name,
    role: "admin",
  };
  return jwt.sign(payload, getAdminJwtSecret(), { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token: string): AdminPayload | null {
  try {
    const decoded = jwt.verify(token, getAdminJwtSecret()) as AdminPayload;
    if (decoded.role !== "admin") {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function setAuthCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7, // 7 days
    path: "/",
  });
}

export async function getAuthCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME);
  return token?.value || null;
}

export async function removeAuthCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function getCurrentAdmin(): Promise<AdminPayload | null> {
  const token = await getAuthCookie();
  if (!token) return null;
  const decoded = verifyToken(token);
  if (!decoded) return null;
  // Confirm the admin record still exists in the database. Without this a
  // stolen/crafted token for a deleted admin (or any other subject) stays
  // valid until it expires. Skipped when no database is configured (demo
  // mode), since the lookup cannot run without MONGODB_URI.
  if (process.env.MONGODB_URI) {
    const admin = await Admin.findById(decoded.id).lean();
    if (!admin) return null;
  }
  return decoded;
}

export function getTokenFromHeader(authHeader: string | null): string | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.substring(7);
}

export async function requireAdmin(): Promise<AdminPayload> {
  const admin = await getCurrentAdmin();
  if (!admin) {
    redirect("/admin/login");
  }
  return admin;
}