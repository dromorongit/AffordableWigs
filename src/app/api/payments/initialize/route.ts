import { NextRequest, NextResponse } from "next/server";
import PaystackLib from "paystack";
import { connectDB } from "@/lib/mongodb";
import Order, { IOrderItem, ICustomerInfo } from "@/models/Order";
import Product from "@/models/Product";
import { rateLimit, RATE_LIMITS, getClientIP } from "@/lib/rateLimit";
import { validateInput, paymentInitSchema } from "@/lib/validation";
import { getCurrentCustomer } from "@/lib/customerAuth";
import StylingService from "@/models/StylingService";

const paystack = PaystackLib(process.env.PAYSTACK_SECRET_KEY!);

function getProductionSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;

  if (!raw) {
    const msg = "NEXT_PUBLIC_SITE_URL is not set. Set it in Railway to https://affordablewigs-production.up.railway.app";
    console.error("[Payment Init] FATAL:", msg);
    throw new Error(msg);
  }

  if (
    raw.includes("localhost") ||
    raw.includes("127.0.0.1") ||
    raw.includes("0.0.0.0")
  ) {
    const msg = `NEXT_PUBLIC_SITE_URL points to a local address (${raw}). Set it to https://affordablewigs-production.up.railway.app in Railway.`;
    console.error("[Payment Init] FATAL:", msg);
    throw new Error(msg);
  }

  if (!raw.startsWith("https://")) {
    const msg = `NEXT_PUBLIC_SITE_URL must use https:// (got: ${raw}). Set it to https://affordablewigs-production.up.railway.app in Railway.`;
    console.error("[Payment Init] FATAL:", msg);
    throw new Error(msg);
  }

  return raw.replace(/\/+$/, "");
}

function generateOrderNumber(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `AWG-${timestamp}-${random}`;
}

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
    // Require a logged-in customer before initializing any payment
    const customerPayload = await getCurrentCustomer();
    if (!customerPayload) {
      return NextResponse.json(
        { message: "Authentication required. Please sign in to place an order." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const validation = validateInput(paymentInitSchema, body);

    if (!validation.success) {
      return NextResponse.json(
        { message: validation.errors?.join(", ") || "Invalid input" },
        { status: 400 }
      );
    }

    const { customer, items, subtotal, stylingTotal = 0, shipping = 0, total, currency } = validation.data!;

    const frontendTotal = total;
    const expectedTotal = subtotal + stylingTotal + shipping;

    if (Math.abs(frontendTotal - expectedTotal) > 0.01) {
      console.error("[Payment Init] Frontend total mismatch. Expected:", expectedTotal, "Got:", frontendTotal);
      return NextResponse.json(
        { message: "Invalid totals. Please refresh and try again." },
        { status: 400 }
      );
    }

    let serverStylingTotal = 0;
    const orderItems: IOrderItem[] = [];

    for (const item of items) {
      const stylingId = item.stylingType || "none";
      let stylingName = "No Styling";
      let stylingPrice = 0;
      let estimatedDuration = "";

      if (stylingId !== "none") {
        const stylingService = await StylingService.findById(stylingId);
        if (!stylingService || !stylingService.isActive) {
          return NextResponse.json(
            { message: `Invalid styling service selected: ${stylingId}` },
            { status: 400 }
          );
        }
        stylingName = stylingService.name;
        stylingPrice = stylingService.price;
        estimatedDuration = stylingService.estimatedDuration || "";
      }

      serverStylingTotal += stylingPrice * (item.quantity || 1);

      orderItems.push({
        productId: item.product._id,
        name: item.product.name,
        slug: item.product.slug,
        price: item.product.price,
        quantity: item.quantity,
        mainImage: item.product.mainImage,
        stylingType: stylingId,
        stylingName,
        stylingPrice,
        stylingInstructions: item.stylingInstructions?.trim() || "",
        estimatedDuration,
      });
    }

    if (Math.abs(serverStylingTotal - stylingTotal) > 0.01) {
      console.error("[Payment Init] Styling price mismatch. Server calculated:", serverStylingTotal, "Frontend provided:", stylingTotal);
      return NextResponse.json(
        { message: "Styling prices have changed. Please refresh and try again." },
        { status: 400 }
      );
    }

    const serverShipping = shipping || 0;
    const serverSubtotal = subtotal || 0;
    const serverTotal = serverSubtotal + serverStylingTotal + serverShipping;

    const orderNumber = generateOrderNumber();

    const outOfStockItems: string[] = [];
    const insufficientStockItems: { name: string; requested: number; available: number }[] = [];

    for (const item of orderItems) {
      const product = await Product.findById(item.productId);
      if (!product) {
        return NextResponse.json(
          { message: `Product not found: ${item.name}` },
          { status: 400 }
        );
      }
      if (product.stockQuantity < item.quantity) {
        insufficientStockItems.push({
          name: item.name,
          requested: item.quantity,
          available: product.stockQuantity,
        });
      } else if (product.stockQuantity === 0) {
        outOfStockItems.push(item.name);
      }
    }

    if (outOfStockItems.length > 0) {
      console.error("[Payment Init] Out of stock:", outOfStockItems);
      return NextResponse.json(
        {
          message: `The following item(s) are out of stock: ${outOfStockItems.join(", ")}. Please remove them from your cart.`,
        },
        { status: 400 }
      );
    }

    if (insufficientStockItems.length > 0) {
      const details = insufficientStockItems
        .map((i) => `${i.name} (requested: ${i.requested}, available: ${i.available})`)
        .join(", ");
      console.error("[Payment Init] Insufficient stock:", details);
      return NextResponse.json(
        {
          message: `Insufficient stock for: ${details}. Please reduce quantities in your cart.`,
        },
        { status: 400 }
      );
    }

    const amountInKobo = Math.round(serverTotal * 100);

    const siteUrl = getProductionSiteUrl();
    const paystackReference = `${orderNumber}-${Date.now()}`;
    const callbackUrl = `${siteUrl}/checkout/success?reference=${encodeURIComponent(paystackReference)}&order=${encodeURIComponent(orderNumber)}`;

    const transaction = await paystack.transaction.initialize({
      amount: amountInKobo,
      email: customer.email,
      name: customer.fullName,
      currency: "GHS",
      reference: paystackReference,
      callback_url: callbackUrl,
      metadata: {
        orderNumber,
        custom_fields: [
          {
            display_name: "Order Number",
            variable_name: "order_number",
            value: orderNumber,
          },
        ],
      },
    });

    if (!transaction.status) {
      console.error("[Paystack Init DEBUG] Paystack initialization FAILED:", transaction.message);
      return NextResponse.json(
        { message: "Failed to initialize payment. Please try again." },
        { status: 500 }
      );
    }

    await connectDB();

    const newOrder = new Order({
      orderNumber,
      customer: {
        fullName: customer.fullName,
        phone: customer.phone,
        email: customer.email,
        deliveryAddress: customer.deliveryAddress,
        cityOrTown: customer.cityOrTown,
        regionOrArea: customer.regionOrArea,
        orderNotes: customer.orderNotes || "",
      } as ICustomerInfo,
      items: orderItems,
      subtotal: serverSubtotal,
      stylingTotal: serverStylingTotal,
      shipping: serverShipping,
      total: serverTotal,
      currency: currency || "GHS",
      paymentReference: transaction.data.reference,
      paymentStatus: "pending",
      orderStatus: "Processing",
      userId: customerPayload.id,
      stockDeducted: false,
    });

    await newOrder.save();

    return NextResponse.json({
      success: true,
      authorizationUrl: transaction.data.authorization_url,
      reference: transaction.data.reference,
      orderNumber,
    });
  } catch (error) {
    console.error("[Payment Init] Error:", error);
    return NextResponse.json(
      { message: "An error occurred. Please try again." },
      { status: 500 }
    );
  }
}
