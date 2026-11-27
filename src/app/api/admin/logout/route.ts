import { NextRequest, NextResponse } from "next/server";
import { removeAuthCookie } from "@/lib/auth";
import { cookieAuthOriginGuard } from "@/lib/originCheck";

export async function POST(request: NextRequest) {
  const originResponse = cookieAuthOriginGuard(request);
  if (originResponse) return originResponse;

  try {
    await removeAuthCookie();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin logout error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}