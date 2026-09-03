import { NextRequest, NextResponse } from "next/server";
import PaystackLib from "paystack";
import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";
import Product from "@/models/Product";
import { rateLimit, RATE_LIMITS, getClientIP } from "@/lib/rateLimit";
import { validateInput, paymentVerifySchema } from "@/lib/validation";

const paystack = PaystackLib(process.env.PAYSTACK_SECRET_KEY!);

export async function POST(request: NextRequest) {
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

    await connectDB();

    if (orderNumber) {
      const existingOrder = await Order.findOne({ orderNumber });
      if (existingOrder) {
        if (existingOrder.paymentStatus === "paid" && existingOrder.stockDeducted === true) {
          return NextResponse.json({
            success: true,
            order: existingOrder,
            message: "Order already verified",
          });
        }

        if (existingOrder.paymentStatus === "paid" && existingOrder.stockDeducted === false) {
          const stockErrors: string[] = [];
          for (const item of existingOrder.items) {
            const product = await Product.findById(item.productId);
            if (!product) {
              console.error(`Product not found during stock recovery: ${item.productId}`);
              stockErrors.push(item.name);
              continue;
            }
            if (product.stockQuantity < item.quantity) {
              console.error(
                `Insufficient stock during recovery for ${item.name}: ` +
                  `available=${product.stockQuantity}, required=${item.quantity}`
              );
              stockErrors.push(`${item.name} (available: ${product.stockQuantity}, required: ${item.quantity})`);
              continue;
            }
            product.stockQuantity -= item.quantity;
            await product.save();
          }

          if (stockErrors.length > 0) {
            console.error(`Stock recovery errors:`, stockErrors);
            return NextResponse.json(
              {
                success: false,
                message: `Payment verified but stock deduction had errors: ${stockErrors.join(", ")}. Please contact support.`,
              },
              { status: 500 }
            );
          }

          await Order.findOneAndUpdate(
            { orderNumber },
            { stockDeducted: true }
          );
          return NextResponse.json({
            success: true,
            order: existingOrder,
            message: "Order verified and stock deducted (recovery)",
          });
        }
      }
    }

    const transaction = await paystack.transaction.verify(reference);

    if (!transaction.status) {
      console.error(`Paystack verification failed: ${transaction.message}`);

      if (orderNumber) {
        await Order.findOneAndUpdate(
          { orderNumber },
          {
            paymentStatus: "failed",
            orderStatus: "Cancelled",
          }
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

      if (orderNumber) {
        await Order.findOneAndUpdate(
          { orderNumber },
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

    let orderForStockDeduction = null;
    if (orderNumber) {
      orderForStockDeduction = await Order.findOne({ orderNumber });
    }
    if (!orderForStockDeduction) {
      orderForStockDeduction = await Order.findOne({ paymentReference: reference });
    }

    if (!orderForStockDeduction) {
      console.error(`Order not found for reference: ${reference}, orderNumber: ${orderNumber}`);
      return NextResponse.json(
        { message: "Order not found" },
        { status: 404 }
      );
    }

    if (orderForStockDeduction.stockDeducted === false) {
      const stockErrors: string[] = [];

      for (const item of orderForStockDeduction.items) {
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

        const oldStock = product.stockQuantity;
        product.stockQuantity -= item.quantity;
        await product.save();

        const verifyProduct = await Product.findById(item.productId);
        if (!verifyProduct) {
          console.error(`FAILED to verify product after save!`);
        }
      }

      if (stockErrors.length > 0) {
        console.error(`Stock deduction errors:`, stockErrors);
        await Order.findOneAndUpdate(
          { _id: orderForStockDeduction._id },
          {
            paymentStatus: "paid",
            orderStatus: "Paid",
            stockDeducted: false,
          }
        );
        return NextResponse.json(
          {
            success: false,
            message: `Payment verified but stock deduction failed for: ${stockErrors.join(", ")}. Please contact support.`,
          },
          { status: 500 }
        );
      }

      await Order.findOneAndUpdate(
        { _id: orderForStockDeduction._id },
        { stockDeducted: true }
      );
    }

    const updatedOrder = await Order.findOneAndUpdate(
      { _id: orderForStockDeduction._id },
      {
        paymentStatus: "paid",
        orderStatus: "Paid",
      },
      { new: true }
    );

    if (!updatedOrder) {
      console.error(`Order not found after update: ${orderForStockDeduction.orderNumber}`);
      return NextResponse.json(
        { message: "Order not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      order: updatedOrder,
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
