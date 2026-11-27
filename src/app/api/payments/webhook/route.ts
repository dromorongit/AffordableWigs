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

  // Constant-time comparison. Check buffer lengths first (timingSafeEqual
  // throws on unequal lengths), then compare the HMAC over the raw body.
  const a = Buffer.from(computedSignature, "utf8");
  const b = Buffer.from(paystackSignature, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    console.error("Signature mismatch — rejecting");
    return NextResponse.json(
      { message: "Invalid signature" },
      { status: 401 }
    );
  }

  let event: { event: string; data: { reference: string; status: string; amount?: number; currency?: string; [key: string]: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    console.error("Failed to parse webhook body");
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  if (event.event !== "charge.success") {
    return NextResponse.json({ received: true });
  }

  const { reference, status: paystackStatus, amount, currency } = event.data;

  if (paystackStatus !== "success") {
    return NextResponse.json({ received: true });
  }

  try {
    await connectDB();

    // Exact reference lookup only: a fuzzy prefix match could finalize a
    // different order whose reference happens to start with the same bytes.
    let order = await Order.findOne({ paymentReference: reference });

    if (!order) {
      console.error("Order not found for reference:", reference, "— cannot finalize");
      return NextResponse.json({ received: true, message: "Order not found" });
    }

    // Server-authoritative check before marking paid: amount (pesewas) and
    // currency must match the order total stored in the DB.
    const expectedAmount = Math.round((order.total || 0) * 100);
    const actualAmount = Number(amount) || 0;
    const currencyOk =
      String(currency || "GHS").toUpperCase() === String(order.currency || "GHS").toUpperCase();

    if (actualAmount !== expectedAmount || !currencyOk) {
      console.error("Webhook AMOUNT/CURRENCY MISMATCH — order not marked paid", {
        reference,
        orderNumber: order.orderNumber,
        orderTotal: order.total,
        orderCurrency: order.currency,
        expectedAmount,
        actualAmount: amount,
        webhookCurrency: currency,
      });
      await Order.findOneAndUpdate({ _id: order._id }, { paymentFlagged: true });
      return NextResponse.json(
        {
          received: true,
          success: false,
          message: "Payment amount does not match the order total",
          expectedAmount,
          actualAmount,
        },
        { status: 400 }
      );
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

    // Stock deduction depends ONLY on the result of the atomic pending->paid
    // update above (`updated`), never on a stale stockDeducted snapshot read
    // earlier.
    if (updated.stockDeducted === false) {
      const stockErrors = await deductStockForOrder(updated);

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
