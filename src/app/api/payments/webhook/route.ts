import { NextRequest, NextResponse } from "next/server";
import PaystackLib from "paystack";
import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";
import Product from "@/models/Product";

const paystack = PaystackLib(process.env.PAYSTACK_SECRET_KEY!);

async function deductStockForOrder(order: any): Promise<string[]> {
  const stockErrors: string[] = [];

  for (const item of order.items) {
    const product = await Product.findById(item.productId);
    if (!product) {
      console.error("Product not found:", item.productId);
      stockErrors.push(`${item.name} (product not found)`);
      continue;
    }

    if (product.stockQuantity < item.quantity) {
      console.error(
        "Insufficient stock for",
        item.name,
        "available:",
        product.stockQuantity,
        "required:",
        item.quantity
      );
      stockErrors.push(`${item.name} (available: ${product.stockQuantity}, required: ${item.quantity})`);
      continue;
    }

    product.stockQuantity -= item.quantity;
    await product.save();
  }

  return stockErrors;
}

export async function POST(request: NextRequest) {
  const paystackSignature = request.headers.get("x-paystack-signature");
  if (!paystackSignature) {
    console.error("Missing x-paystack-signature header — rejecting");
    return NextResponse.json(
      { message: "Missing signature" },
      { status: 401 }
    );
  }

  const rawBody = await request.text();
  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY || "";

  const crypto = await import("crypto");
  const computedSignature = crypto
    .createHmac("sha512", PAYSTACK_SECRET)
    .update(rawBody)
    .digest("hex");

  if (computedSignature !== paystackSignature) {
    console.error("Signature mismatch — rejecting");
    return NextResponse.json(
      { message: "Invalid signature" },
      { status: 401 }
    );
  }

  let event: { event: string; data: { reference: string; status: string; [key: string]: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    console.error("Failed to parse webhook body");
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  if (event.event !== "charge.success") {
    return NextResponse.json({ received: true });
  }

  const { reference, status: paystackStatus } = event.data;

  if (paystackStatus !== "success") {
    return NextResponse.json({ received: true });
  }

  try {
    await connectDB();

    let order = await Order.findOne({ paymentReference: reference });
    if (!order) {
      console.warn("No order found for reference:", reference, "— trying reference without timestamp suffix");
      order = await Order.findOne({ paymentReference: { $regex: `^${reference.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}` } });
    }

    if (!order) {
      console.error("Order not found for reference:", reference, "— cannot finalize");
      return NextResponse.json({ received: true, message: "Order not found" });
    }

    // Idempotent pending -> paid transition. Only one caller (webhook or verify)
    // wins the atomic update; the other receives "Already processed".
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: "pending" },
      { paymentStatus: "paid", orderStatus: "Paid" },
      { new: true }
    );

    if (!updated) {
      return NextResponse.json({ received: true, message: "Already processed" });
    }

    // Deduct stock exactly once, guarded by the stockDeducted flag.
    if (order.stockDeducted === false) {
      const stockErrors = await deductStockForOrder(order);

      if (stockErrors.length > 0) {
        console.error("Stock deduction errors:", stockErrors);
        await Order.findOneAndUpdate(
          { _id: order._id },
          { stockDeducted: false }
        );
        return NextResponse.json(
          {
            received: true,
            success: false,
            message: `Payment verified but stock deduction failed: ${stockErrors.join(", ")}`,
          },
          { status: 200 }
        );
      }

      await Order.findOneAndUpdate({ _id: order._id }, { stockDeducted: true });
    }

    const updatedOrder = await Order.findById(order._id);

    return NextResponse.json({
      received: true,
      success: true,
      message: "Order finalized via webhook",
    });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json({ received: true });
  }
}
