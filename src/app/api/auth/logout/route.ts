import { NextRequest, NextResponse } from "next/server";
import { removeCustomerCookie } from "@/lib/customerAuth";
import { cookieAuthOriginGuard } from "@/lib/originCheck";

export async function POST(request: NextRequest) {
  const originResponse = cookieAuthOriginGuard(request);
  if (originResponse) return originResponse;

  try {
    // Remove the customer cookie
    await removeCustomerCookie();

    return NextResponse.json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    console.error("[Logout] Error:", error);
    return NextResponse.json(
      { message: "An error occurred during logout" },
      { status: 500 }
    );
  }
}