import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Order from "@/models/Order";
import Product from "@/models/Product";
import { getCurrentAdmin } from "@/lib/auth";
import { cookieAuthOriginGuard } from "@/lib/originCheck";
import { validateInput, orderStatusSchema } from "@/lib/validation";

// Sum the component quantities that must be restored for an order.
// Uses stockDeductions when present; otherwise (legacy orders) expands the
// order's items, splitting combos into their components.
function componentsToRestore(order: any): { productId: string; quantity: number }[] {
  const totals = new Map<string, number>();
  const add = (productId: string, quantity: number) => {
    totals.set(productId, (totals.get(productId) || 0) + quantity);
  };

  if (Array.isArray(order.stockDeductions) && order.stockDeductions.length > 0) {
    for (const deduction of order.stockDeductions) {
      add(deduction.productId, deduction.quantity);
    }
  } else {
    for (const item of order.items) {
      if (item.isCombo && Array.isArray(item.components)) {
        for (const comp of item.components) {
          add(comp.productId, item.quantity * comp.quantity);
        }
      } else {
        add(item.productId, item.quantity);
      }
    }
  }

  return Array.from(totals.entries()).map(([productId, quantity]) => ({ productId, quantity }));
}

// GET - Get single order (paid orders only)
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const order = await Order.findById(params.id);

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // Only show if it's a paid order
    if (order.paymentStatus !== "paid") {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ order });
  } catch (error) {
    console.error("Error fetching order:", error);
    return NextResponse.json(
      { error: "Failed to fetch order" },
      { status: 500 }
    );
  }
}

// PUT - Update order status
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const originResponse = cookieAuthOriginGuard(request);
    if (originResponse) return originResponse;

    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const body = await request.json();
    const validation = validateInput(orderStatusSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.errors?.join(", ") || "Invalid input" },
        { status: 400 }
      );
    }

    const data = validation.data;
    if (!data) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }

    const { orderStatus } = data;

    const order = await Order.findById(params.id);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // A cancelled order whose stock has been restored cannot be moved back to
    // an active status. The restoration is a one-way, one-time event.
    if (order.orderStatus === "Cancelled" && order.stockRestored === true && orderStatus !== "Cancelled") {
      return NextResponse.json(
        {
          error: "Cannot reactivate this order: stock was already restored when it was cancelled",
        },
        { status: 409 }
      );
    }

    // Only orderStatus may be changed through this route. paymentStatus,
    // total, items, userId and paymentReference are intentionally ignored -
    // payment state may only change through verified Paystack flows.
    const isCancellation = orderStatus === "Cancelled" && order.orderStatus !== "Cancelled";
    const hasDeductions = order.stockDeducted === true || Array.isArray(order.stockDeductions) && order.stockDeductions.length > 0;
    const shouldRestore = isCancellation && order.paymentStatus === "paid" && order.stockRestored !== true && hasDeductions;

    if (shouldRestore) {
      // Atomic guard: restore exactly once. If another request already marked
      // the order restored, this update matches nothing and we skip restoring.
      const marked = await Order.findOneAndUpdate(
        { _id: params.id, stockRestored: { $ne: true } },
        { $set: { orderStatus: "Cancelled", stockRestored: true } },
        { new: true }
      );

      if (!marked) {
        // Already processed by a concurrent cancellation.
        const current = await Order.findById(params.id);
        return NextResponse.json({ success: true, order: current, restored: false });
      }

      const components = componentsToRestore(order);
      for (const { productId, quantity } of components) {
        await Product.updateOne({ _id: productId }, { $inc: { stockQuantity: quantity } });
      }

      const current = await Order.findById(params.id);
      return NextResponse.json({ success: true, order: current, restored: true });
    }

    const updated = await Order.findByIdAndUpdate(
      params.id,
      { $set: { orderStatus } },
      { new: true }
    );

    if (!updated) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, order: updated });
  } catch (error) {
    console.error("Error updating order:", error);
    return NextResponse.json(
      { error: "Failed to update order" },
      { status: 500 }
    );
  }
}
