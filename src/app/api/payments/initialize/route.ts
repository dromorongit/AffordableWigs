import { NextRequest, NextResponse } from "next/server";
import PaystackLib from "paystack";
import { connectDB } from "@/lib/mongodb";
import Order, { IOrderItem, ICustomerInfo } from "@/models/Order";
import Product from "@/models/Product";
import { rateLimit, RATE_LIMITS, getClientIP } from "@/lib/rateLimit";
import { validateInput, paymentInitSchema } from "@/lib/validation";
import { getCurrentCustomer } from "@/lib/customerAuth";
import StylingService from "@/models/StylingService";
import { cookieAuthOriginGuard } from "@/lib/originCheck";
import { computeDeliveryFee } from "@/lib/utils";

const paystack = PaystackLib(process.env.PAYSTACK_SECRET_KEY!);

const MAX_ORDER_QUANTITY = 100;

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
  // CSRF/origin guard for cookie-authenticated mutation. Never applied to the
  // Paystack webhook (server-to-server, signature-authenticated).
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

    const { customer, items } = validation.data!;

    // Client-sent price/subtotal/total/shipping/currency are intentionally
    // ignored: every money figure is recomputed server-side from the DB.
    const orderItems: IOrderItem[] = [];
    let serverSubtotal = 0;
    let serverStylingTotal = 0;

    // Load all products referenced in the cart in a single query; never trust
    // client-sent price/name/active state.
    const itemProductIds = items.map((i) => i.product._id);
    const products = await Product.find({ _id: { $in: itemProductIds } }).lean();
    const productById = new Map<string, any>(products.map((p) => [p._id.toString(), p]));

    // Validate quantity, existence and active state for every line first.
    for (const item of items) {
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ORDER_QUANTITY) {
        return NextResponse.json(
          { message: `Invalid quantity for item ${item.product._id}. Must be an integer between 1 and ${MAX_ORDER_QUANTITY}.` },
          { status: 400 }
        );
      }
      const product = productById.get(item.product._id);
      if (!product) {
        return NextResponse.json(
          { message: `Product not found: ${item.product._id}` },
          { status: 400 }
        );
      }
      if (!product.isActive) {
        return NextResponse.json(
          { message: `Product is not active: ${product.name}` },
          { status: 400 }
        );
      }
    }

    // Collect all component ids needed by combo items and load them in one query.
    const comboComponentIds = new Set<string>();
    const comboItemsByProduct = new Map<string, { productId: string; quantity: number }[]>();
    for (const item of items) {
      const product = productById.get(item.product._id);
      if (product.isCombo && product.comboItems) {
        for (const ci of product.comboItems) {
          comboComponentIds.add(ci.productId.toString());
        }
        comboItemsByProduct.set(item.product._id, product.comboItems as unknown as { productId: string; quantity: number }[]);
      }
    }
    const components = await Product.find({ _id: { $in: Array.from(comboComponentIds) } }).lean();
    const componentById = new Map<string, any>(components.map((p) => [p._id.toString(), p]));

    // Validate combo components and build summed stock requirements per component.
    // A component bought both standalone and inside a combo is summed here so we
    // never oversell across cart lines.
    const componentRequirement = new Map<string, number>();
    for (const item of items) {
      const product = productById.get(item.product._id);
      const quantity = Number(item.quantity);
      if (product.isCombo) {
        const comboItems = comboItemsByProduct.get(item.product._id) || [];
        for (const ci of comboItems) {
          const comp = componentById.get(ci.productId.toString());
          if (!comp) {
            return NextResponse.json(
              { message: `Combo component not found: ${ci.productId}` },
              { status: 400 }
            );
          }
          if (!comp.isActive) {
            return NextResponse.json(
              { message: `Combo component is not active: ${comp.name}` },
              { status: 400 }
            );
          }
          if (comp.isCombo) {
            return NextResponse.json(
              { message: `Combo component cannot be a combo: ${comp.name}` },
              { status: 400 }
            );
          }
          const required = quantity * ci.quantity;
          componentRequirement.set(ci.productId.toString(), (componentRequirement.get(ci.productId.toString()) || 0) + required);
        }
      } else {
        componentRequirement.set(item.product._id, (componentRequirement.get(item.product._id) || 0) + quantity);
      }
    }

    // Guard against insufficient stock summed across ALL cart lines.
    for (const [componentId, requiredQty] of Array.from(componentRequirement.entries())) {
      const comp = componentById.get(componentId) ?? productById.get(componentId);
      if (!comp) {
        return NextResponse.json(
          { message: `Product not found: ${componentId}` },
          { status: 400 }
        );
      }
      if (Number(comp.stockQuantity) < requiredQty) {
        return NextResponse.json(
          {
            message: `Insufficient stock for "${comp.name}" (requested: ${requiredQty}, available: ${comp.stockQuantity}).`,
          },
          { status: 400 }
        );
      }
    }

    // Build order items with DB-derived prices.
    for (const item of items) {
      const quantity = Number(item.quantity);
      const product = productById.get(item.product._id);
      const unitPrice = Number(product.price);
      serverSubtotal += unitPrice * quantity;

      let stylingName = "No Styling";
      let stylingPrice = 0;
      let estimatedDuration = "";
      const stylingId = item.stylingType || "none";

      if (stylingId !== "none") {
        const stylingService = await StylingService.findById(stylingId).lean();
        if (!stylingService || !stylingService.isActive) {
          return NextResponse.json(
            { message: `Invalid styling service selected: ${stylingId}` },
            { status: 400 }
          );
        }
        stylingName = stylingService.name;
        stylingPrice = Number(stylingService.price);
        estimatedDuration = stylingService.estimatedDuration || "";
      }

      serverStylingTotal += stylingPrice * quantity;

      orderItems.push({
        productId: item.product._id,
        name: product.name, // DB-derived snapshot
        code: product.code,
        slug: product.slug,
        price: unitPrice, // DB-derived snapshot
        quantity,
        mainImage: product.mainImage,
        stylingType: stylingId,
        stylingName,
        stylingPrice,
        stylingInstructions: item.stylingInstructions?.trim() || "",
        estimatedDuration,
        isCombo: !!product.isCombo,
        components: product.isCombo
          ? ((product.comboItems || []) as unknown as { productId: string; quantity: number }[]).map((ci) => {
              const comp = componentById.get(ci.productId.toString());
              return {
                productId: ci.productId.toString(),
                name: comp?.name || "",
                slug: comp?.slug || "",
                quantity: ci.quantity,
              };
            })
          : [],
      });
    }

    const { deliveryFee, shipping } = computeDeliveryFee(serverSubtotal);
    const serverTotal = serverSubtotal + serverStylingTotal + shipping;

    const orderNumber = generateOrderNumber();

    const siteUrl = getProductionSiteUrl();
    const paystackReference = `${orderNumber}-${Date.now()}`;
    const callbackUrl = `${siteUrl}/checkout/success?reference=${encodeURIComponent(paystackReference)}&order=${encodeURIComponent(orderNumber)}`;

    const amountInPesewas = Math.round(serverTotal * 100);

    const transaction = await paystack.transaction.initialize({
      amount: amountInPesewas,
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
      shipping,
      total: serverTotal,
      currency: "GHS", // server-fixed; client-sent currency ignored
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
      // Server-computed totals; the UI should display these (a tampered client
      // total never changes the amount charged to Paystack).
      subtotal: serverSubtotal,
      stylingTotal: serverStylingTotal,
      shipping,
      deliveryFee,
      total: serverTotal,
      currency: "GHS",
      amountInPesewas,
    });
  } catch (error) {
    console.error("[Payment Init] Error:", error);
    return NextResponse.json(
      { message: "An error occurred. Please try again." },
      { status: 500 }
    );
  }
}
