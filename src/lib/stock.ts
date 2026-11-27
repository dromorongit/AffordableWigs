/**
 * Shared stock deduction for paid orders.
 *
 * Used by both the payment verify endpoint and the Paystack webhook.
 * Runs only for the caller that wins the atomic pending -> paid transition
 * (read: never deducted before), and never rolls back successful
 * conditional updates. Components that are short are reported as issues
 * without undoing the deductions that did succeed.
 */

import { connectDB } from "@/lib/mongodb";
import Product from "@/models/Product";

export interface StockDeduction {
  productId: string;
  quantity: number;
}

export interface StockIssue {
  productId: string;
  name: string;
  required: number;
  available: number;
  shortfall: number;
}

export interface StockDeductionResult {
  /** Components whose conditional update succeeded (actually deducted). */
  deductions: StockDeduction[];
  /** Components that were short (or missing), and by how much. */
  issues: StockIssue[];
  /** True when at least one component could not be fully deducted. */
  stockIssue: boolean;
}

/**
 * Sum required stock per component across ALL order lines. Combo items
 * expand into their components (item.quantity x component.quantity);
 * standalone items count once. A component bought both standalone and
 * inside a combo is summed here so we never oversell across cart lines.
 */
function componentRequirements(order: any): Map<string, number> {
  const requirement = new Map<string, number>();
  for (const item of order.items) {
    if (item.isCombo && Array.isArray(item.components)) {
      for (const comp of item.components) {
        requirement.set(
          comp.productId,
          (requirement.get(comp.productId) || 0) + item.quantity * comp.quantity
        );
      }
    } else {
      requirement.set(
        item.productId,
        (requirement.get(item.productId) || 0) + item.quantity
      );
    }
  }
  return requirement;
}

export async function deductStockForOrder(order: any): Promise<StockDeductionResult> {
  const deductions: StockDeduction[] = [];
  const issues: StockIssue[] = [];

  const componentRequirement = componentRequirements(order);

  if (componentRequirement.size === 0) {
    return { deductions, issues, stockIssue: false };
  }

  await connectDB();

  const productIds = Array.from(componentRequirement.keys());
  const products = await Product.find({ _id: { $in: productIds } }).lean();
  const productById = new Map(products.map((p) => [p._id.toString(), p]));

  // Conditional update per component guards against negative stock and is
  // idempotent-safe (only runs on the pending->paid winner via stockDeducted).
  for (const [componentId, requiredQty] of Array.from(componentRequirement.entries())) {
    const product = productById.get(componentId);
    if (!product) {
      issues.push({
        productId: componentId,
        name: componentId,
        required: requiredQty,
        available: 0,
        shortfall: requiredQty,
      });
      continue;
    }

    const updateResult = await Product.updateOne(
      { _id: componentId, stockQuantity: { $gte: requiredQty } },
      { $inc: { stockQuantity: -requiredQty } }
    );

    if (updateResult.modifiedCount === 1) {
      deductions.push({ productId: componentId, quantity: requiredQty });
    } else {
      const current = productById.get(componentId);
      const available = Number(current?.stockQuantity ?? 0);
      issues.push({
        productId: componentId,
        name: current?.name || componentId,
        required: requiredQty,
        available,
        shortfall: requiredQty - available,
      });
    }
  }

  return { deductions, issues, stockIssue: issues.length > 0 };
}
