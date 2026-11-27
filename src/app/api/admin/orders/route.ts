import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";
import { getCurrentAdmin } from "@/lib/auth";
import { escapeRegex } from "@/lib/utils";

// GET - List all orders (paid only)
export async function GET(request: NextRequest) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "20");
    const paymentStatus = searchParams.get("paymentStatus") || "";
    const orderStatus = searchParams.get("orderStatus") || "";
    const paymentFlagged = searchParams.get("paymentFlagged");
    const stockIssue = searchParams.get("stockIssue");
    const search = searchParams.get("search") || "";

    const query: any = {};

    // Only show paid orders
    query.paymentStatus = "paid";

    // Filter by payment status
    if (paymentStatus && paymentStatus !== "all") {
      query.paymentStatus = paymentStatus;
    }

    // Filter by order status
    if (orderStatus && orderStatus !== "all") {
      query.orderStatus = orderStatus;
    }

    // Filter by flagged payments
    if (paymentFlagged !== null && paymentFlagged !== "") {
      query.paymentFlagged = paymentFlagged === "true";
    }

    // Filter by stock issues
    if (stockIssue !== null && stockIssue !== "") {
      query.stockIssue = stockIssue === "true";
    }

    // Search by order number or customer name/email
    if (search) {
      const searchRegex = escapeRegex(search);
      query.$or = [
        { orderNumber: { $regex: searchRegex } },
        { "customer.fullName": { $regex: searchRegex } },
        { "customer.email": { $regex: searchRegex } },
        { "customer.phone": { $regex: searchRegex } },
      ];
    }

    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      Order.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Order.countDocuments(query),
    ]);

    return NextResponse.json({
      orders,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Error fetching orders:", error);
    return NextResponse.json(
      { error: "Failed to fetch orders" },
      { status: 500 }
    );
  }
}