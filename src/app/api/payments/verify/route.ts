import { NextRequest, NextResponse } from "next/server";
import PaystackLib from "paystack";
import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";
import Product from "@/models/Product";
import { rateLimit, RATE_LIMITS, getClientIP } from "@/lib/rateLimit";
import { validateInput, paymentVerifySchema } from "@/lib/validation";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { cookieAuthOriginGuard } from "@/lib/originCheck";

const paystack = PaystackLib(process.env.PAYSTACK_SECRET_KEY!);

async function deductStockForOrder(order: any): Promise<string[]> {
  const stockErrors: string[] = [];

  for (const item of order.items) {
    const product = await Product.findById(item.productId);
    if (!product) {
      console.error(`Product not found: ${item.productId} (${item.name})`);
      stockErrors.push(`${item.name} (product not found)`);
      continue;
    }

    if (product.stockQuantity < item.quantity) {
      console.error(
        `CRITICAL: Insufficient stock for ${item.name}: ` +
          `available=${product.stockQuantity}, required=${item.quantity}`
      );
      stockErrors.push(
        `${item.name} (available: ${product.stockQuantity}, required: ${item.quantity})`
      );
      continue;
    }

    product.stockQuantity -= item.quantity;
    await product.save();
  }

  return stockErrors;
}

/**
 * Compare the amount Paystack reports (in pesewas) against the order total
 * stored in the DB (in GHS), and check the currency. Logs clearly when they
 * differ; the caller must NOT mark the order paid.
 */
function logAmountMismatch(order: any, paymentData: any): void {
  const expectedAmount = Math.round((order.total || 0) * 100);
  const actualAmount = Number(paymentData.amount) || 0;

  console.error("[Payment Verify] AMOUNT/CURRENCY MISMATCH — order not marked paid", {
    orderNumber: order.orderNumber,
    orderTotal: order.total,
    orderCurrency: order.currency,
    expectedAmount,
    actualAmount: paymentData.amount,
    paystackCurrency: paymentData.currency,
  });
}

export async function POST(request: NextRequest) {
  const originResponse = cookieAuthOriginGuard(request);
  if (originResponse) return originResponse;

  const clientIP = getClientIP(request.headers);
  const rateLimitResult = rateLimit(clientIP, RATE_LIMITS.PAYMENT);

  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      { message: "Too many requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": Math.ceil(rateLimitResult.resetIn / 1000).toString(),
        },
      }
    );
  }

  try {
    const body = await request.json();
    const validation = validateInput(paymentVerifySchema, body);

    if (!validation.success) {
      return NextResponse.json(
        { message: validation.errors?.join(", ") || "Invalid input" },
        { status: 400 }
      );
    }

    const { reference, orderNumber } = validation.data!;

    // Require a logged-in customer to verify an order
    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json(
        { message: "Authentication required" },
        { status: 401 }
      );
    }

    await connectDB();

    // Locate the order by order number or payment reference
    let order = null;
    if (orderNumber) {
      order = await Order.findOne({ orderNumber });
    }
    if (!order) {
      order = await Order.findOne({ paymentReference: reference });
    }

    if (!order) {
      console.error(`Order not found for reference: ${reference}, orderNumber: ${orderNumber}`);
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    // A reference/number mix-up must not mark a different order paid.
    if (order.paymentReference && order.paymentReference !== reference) {
      return NextResponse.json(
        { message: "Payment reference does not match this order" },
        { status: 400 }
      );
    }

    // Ownership: logged-in customers may only verify their own orders.
    // Legacy guest orders (no userId) remain verifiable by reference.
    if (order.userId && order.userId !== customer.id) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const transaction = await paystack.transaction.verify(reference);

    if (!transaction.status) {
      console.error(`Paystack verification failed: ${transaction.message}`);

      if (order.paymentStatus === "pending") {
        await Order.findOneAndUpdate(
          { _id: order._id, paymentStatus: "pending" },
          { paymentStatus: "failed", orderStatus: "Cancelled" }
        );
      }

      return NextResponse.json(
        { message: "Payment verification failed" },
        { status: 400 }
      );
    }

    const paymentData = transaction.data;

    if (paymentData.status !== "success") {
      console.error(`Payment not successful: ${paymentData.status}`);

      if (order.paymentStatus === "pending") {
        await Order.findOneAndUpdate(
          { _id: order._id, paymentStatus: "pending" },
          {
            paymentStatus: paymentData.status === "abandoned" ? "cancelled" : "failed",
            orderStatus: "Cancelled",
          }
        );
      }

      return NextResponse.json(
        {
          message: paymentData.status === "abandoned"
            ? "Payment was cancelled"
            : "Payment was not successful",
        },
        { status: 400 }
      );
    }

    // Server-authoritative check: Paystack's amount (pesewas) and currency
    // must match the order total stored in the DB before we mark it paid.
    const expectedAmount = Math.round((order.total || 0) * 100);
    const actualAmount = Number(paymentData.amount) || 0;
    const currencyOk =
      String(paymentData.currency || "GHS").toUpperCase() ===
      String(order.currency || "GHS").toUpperCase();

    if (actualAmount !== expectedAmount || !currencyOk) {
      logAmountMismatch(order, paymentData);
      await Order.findOneAndUpdate({ _id: order._id }, { paymentFlagged: true });
      return NextResponse.json(
        {
          message: "Payment amount does not match the order total",
          expectedAmount,
          actualAmount,
          expectedCurrency: order.currency,
          paystackCurrency: paymentData.currency,
        },
        { status: 409 }
      );
    }

    // Idempotent pending -> paid transition. Only one caller (verify or webhook)
    // wins the atomic update; the other receives "already verified".
    const updatedOrder = await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: "pending" },
      { paymentStatus: "paid", orderStatus: "Paid" },
      { new: true }
    );

    if (!updatedOrder) {
      // Already processed by a concurrent verify/webhook call.
      const current = await Order.findById(order._id);
      return NextResponse.json({
        success: true,
        order: current,
        message: "Order already verified",
      });
    }

    // Stock deduction depends ONLY on winning the atomic pending->paid update
    // above (fresh `updatedOrder` doc), never on a stale stockDeducted snapshot
    // read before the update.
    if (updatedOrder.stockDeducted === false) {
      const stockErrors = await deductStockForOrder(updatedOrder);

      if (stockErrors.length > 0) {
        console.error(`Stock deduction errors:`, stockErrors);
        await Order.findOneAndUpdate(
          { _id: order._id },
          { paymentStatus: "paid", orderStatus: "Paid", stockDeducted: false }
        );
        return NextResponse.json(
          {
            success: false,
            message: `Payment verified but stock deduction failed for: ${stockErrors.join(", ")}. Please contact support.`,
          },
          { status: 500 }
        );
      }

      await Order.findOneAndUpdate({ _id: order._id }, { stockDeducted: true });
    }

    const finalOrder = await Order.findById(order._id);

    if (!finalOrder) {
      console.error(`Order not found after update: ${order.orderNumber}`);
      return NextResponse.json(
        { message: "Order not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      order: finalOrder,
      message: "Payment verified successfully",
    });
  } catch (error) {
    console.error("Error in verification:", error);
    return NextResponse.json(
      { message: "An error occurred during verification" },
      { status: 500 }
    );
  }
}
