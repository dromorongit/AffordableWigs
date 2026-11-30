import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Product from "@/models/Product";
import { getCurrentAdmin } from "@/lib/auth";
import { cookieAuthOriginGuard } from "@/lib/originCheck";
import { validateInput, productSchema } from "@/lib/validation";
import { revalidatePath } from "next/cache";

// GET - Get single product
// PUT - Update product
// DELETE - Delete product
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

    const product = await Product.findById(params.id).populate("category", "name");

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json({ product });
  } catch (error) {
    console.error("Error fetching product:", error);
    return NextResponse.json(
      { error: "Failed to fetch product" },
      { status: 500 }
    );
  }
}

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
    const validation = validateInput(productSchema.partial(), body);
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

    const existing = (await Product.findById(params.id).lean()) as any;
    if (!existing) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    // Normalise an explicitly-sent code: trim, uppercase, empty clears.
    const rawCode = body.code;
    const newCode =
      rawCode !== undefined ? (String(rawCode).trim() ? String(rawCode).trim().toUpperCase() : undefined) : undefined;
    const existingCode = (existing as any).code ? String((existing as any).code).toUpperCase() : undefined;
    // Only run the uniqueness check when the code actually changes.
    const codeChanged = rawCode !== undefined && newCode !== existingCode;

    if (codeChanged && newCode) {
      const conflicting = await Product.findOne({ code: newCode, _id: { $ne: params.id } }).select("name").lean();
      if (conflicting) {
        return NextResponse.json(
          { error: `Code ${newCode} is already used by ${conflicting.name}` },
          { status: 409 }
        );
      }
    }

    // Determine effective combo state after update
    const willBeCombo = data.isCombo !== undefined ? data.isCombo : existing.isCombo;
    const effectiveItems = (data.comboItems !== undefined ? data.comboItems : (existing.comboItems || [])) as { productId: string; quantity: number }[];
    const effectivePrice = data.price !== undefined ? Number(data.price) : Number(existing.price);

    // Compare combo-defining fields against the existing document (actual values,
    // not mere presence). The admin products page sends a FULL form on every save
    // (isCombo, comboItems, price all present), so presence-based gating would
    // re-trigger validation on unchanged resaves. Normalize comboItems by sorted
    // productId plus quantity so order differences don't count as a change.
    const existingComboItems = (existing.comboItems || []) as { productId: string; quantity: number }[];
    const normalizeItems = (items: { productId: string; quantity: number }[]) =>
      [...items]
        .map((i) => ({ productId: String(i.productId), quantity: Number(i.quantity) }))
        .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : a.quantity - b.quantity));

    const isComboChanged = data.isCombo !== undefined && data.isCombo !== existing.isCombo;
    const priceChanged = data.price !== undefined && Number(data.price) !== Number(existing.price);
    const comboItemsChanged =
      data.comboItems !== undefined &&
      JSON.stringify(normalizeItems(data.comboItems)) !== JSON.stringify(normalizeItems(existingComboItems));

    const comboFieldsChanged = isComboChanged || priceChanged || comboItemsChanged;

    // Switching a combo off clears its components and end date
    if (existing.isCombo && willBeCombo === false) {
      data.comboItems = [];
      data.comboEndsAt = undefined;
    }

    if (willBeCombo && comboFieldsChanged) {
      // A product cannot list itself as a component
      for (const item of effectiveItems) {
        if (item.productId === params.id) {
          return NextResponse.json(
            { error: `A product cannot list itself as a component: ${existing.name}` },
            { status: 400 }
          );
        }
      }

      // 2–4 components, distinct productIds, integer quantities 1–5
      if (effectiveItems.length < 2 || effectiveItems.length > 4) {
        return NextResponse.json(
          { error: "A combo must have between 2 and 4 components" },
          { status: 400 }
        );
      }
      const itemIds = effectiveItems.map((i) => i.productId);
      if (new Set(itemIds).size !== itemIds.length) {
        return NextResponse.json(
          { error: "Combo components must be distinct" },
          { status: 400 }
        );
      }
      for (const item of effectiveItems) {
        if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 5) {
          return NextResponse.json(
            { error: `Component quantity must be a whole number between 1 and 5: ${item.productId}` },
            { status: 400 }
          );
        }
      }

      // Refuse to turn a product into a combo if it is a component of another combo
      const turningIntoCombo = !existing.isCombo && willBeCombo;
      if (turningIntoCombo) {
        const usedInCombos = await Product.find({
          isCombo: true,
          "comboItems.productId": params.id,
          _id: { $ne: params.id },
        }).select("name").lean();

        if (usedInCombos.length > 0) {
          return NextResponse.json(
            {
              error: `Cannot convert "${existing.name}" into a combo: it is a component of ${usedInCombos.map((c) => c.name).join(", ")}`,
            },
            { status: 409 }
          );
        }
      }

      // Every component must exist, be active, and not be a combo
      const componentIds = effectiveItems.map((i) => i.productId);
      const components = await Product.find({ _id: { $in: componentIds } }).lean();
      const componentById = new Map(components.map((c) => [c._id.toString(), c]));

      for (const item of effectiveItems) {
        const comp = componentById.get(item.productId);
        if (!comp) {
          return NextResponse.json(
            { error: `Component product not found: ${item.productId}` },
            { status: 400 }
          );
        }
        if (!comp.isActive) {
          return NextResponse.json(
            { error: `Component is not active: ${comp.name}` },
            { status: 400 }
          );
        }
        if (comp.isCombo) {
          return NextResponse.json(
            { error: `Component cannot be a combo: ${comp.name}` },
            { status: 400 }
          );
        }
      }

      const regularTotal = effectiveItems.reduce(
        (sum, item) => sum + (Number(componentById.get(item.productId)?.price) || 0) * item.quantity,
        0
      );
      if (!(effectivePrice > 0)) {
        return NextResponse.json({ error: "Price must be greater than 0" }, { status: 400 });
      }
      if (effectivePrice > regularTotal) {
        return NextResponse.json(
          { error: `Combo price (GH₵${effectivePrice}) cannot exceed the regular component total (GH₵${regularTotal})` },
          { status: 400 }
        );
      }
      if (effectivePrice === regularTotal) {
        console.warn(`[Combo] Price equals regular total (${regularTotal}); no saving.`);
      }
    }

    // Build update object from schema-declared fields only (no mass assignment).
    // Omit undefined so Mongoose defaults are not overridden. `code` is handled
    // explicitly below so an explicitly-empty code clears the field.
    const setData: Record<string, unknown> = {};
    const unsetData: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      if (key === "code" || value === undefined) continue;
      setData[key] = value;
    }

    if (rawCode !== undefined) {
      if (newCode) {
        setData.code = newCode;
      } else {
        unsetData.code = 1;
      }
    }

    // Explicitly clear combo fields when switching a combo off
    if (existing.isCombo && willBeCombo === false) {
      setData.comboItems = [];
      unsetData.comboEndsAt = 1;
    }

    // If updating name, generate new slug
    if (data.name !== undefined) {
      const slug = data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

      // Check for duplicate slug (excluding current product)
      const existingProduct = await Product.findOne({ 
        slug, 
        _id: { $ne: params.id } 
      });
      
      if (existingProduct) {
        return NextResponse.json(
          { error: "A product with this name already exists" },
          { status: 400 }
        );
      }

      setData.slug = slug;
    }

    const updateOp: Record<string, unknown> = {};
    if (Object.keys(setData).length > 0) updateOp.$set = setData;
    if (Object.keys(unsetData).length > 0) updateOp.$unset = unsetData;

    const product = await Product.findByIdAndUpdate(
      params.id,
      updateOp,
      { new: true, runValidators: true }
    ).populate("category", "name");

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    revalidatePath("/");
    revalidatePath("/shop");
    revalidatePath(`/shop/${(product as any).slug}`);

    return NextResponse.json({ success: true, product });
  } catch (error: any) {
    console.error("Error updating product:", error);

    if (error.code === 11000) {
      const dupCode = error.keyValue?.code;
      return NextResponse.json(
        {
          error: dupCode
            ? `Code ${dupCode} is already used by another product`
            : "A product with this code already exists",
        },
        { status: 409 }
      );
    }

    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e: any) => e.message);
      return NextResponse.json(
        { error: messages.join(", ") },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Failed to update product" },
      { status: 500 }
    );
  }
}

export async function DELETE(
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

    const product = await Product.findById(params.id);

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    // Refuse to delete a product that is a component of any combo
    const usedInCombos = await Product.find({
      isCombo: true,
      "comboItems.productId": params.id,
    }).select("name").lean();

    if (usedInCombos.length > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete "${product.name}": it is a component of ${usedInCombos.map((c) => c.name).join(", ")}`,
        },
        { status: 409 }
      );
    }

    await Product.findByIdAndDelete(params.id);

    revalidatePath("/");
    revalidatePath("/shop");
    revalidatePath(`/shop/${(product as any).slug}`);

    return NextResponse.json({ success: true, message: "Product deleted successfully" });
  } catch (error) {
    console.error("Error deleting product:", error);
    return NextResponse.json(
      { error: "Failed to delete product" },
      { status: 500 }
    );
  }
}