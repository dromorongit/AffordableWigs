import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Product from "@/models/Product";
import { getCurrentAdmin } from "@/lib/auth";
import { rateLimit, RATE_LIMITS, getClientIP } from "@/lib/rateLimit";
import { validateInput, productComboSchema } from "@/lib/validation";
import { resolveSearchIds, resolveCategoryId } from "@/lib/products";
import { cookieAuthOriginGuard } from "@/lib/originCheck";
import { revalidatePath } from "next/cache";

// GET - List all products with optional filtering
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
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "";
    const active = searchParams.get("active");
    const isCombo = searchParams.get("isCombo");

    const query: any = {};

    // Search by name, tags or product code. Results are ranked exact-match-first
    // across the full matching set (rank 0 = whole token/tag, rank 1 = substring,
    // rank 2 = combo via component) before pagination, mirroring the storefront
    // search.
    let searchRanks: Map<string, number> | undefined;
    if (search) {
      const { ids, ranks } = await resolveSearchIds(search);
      query._id = { $in: ids };
      searchRanks = ranks;
    }

    // Filter by combo status
    if (isCombo !== null && isCombo !== "") {
      query.isCombo = isCombo === "true";
    }

    // Filter by category (accepts a slug or an ObjectId)
    if (category) {
      const resolvedCategory = await resolveCategoryId(category);
      if (resolvedCategory === null) {
        // Unknown category: no products match.
        query.category = { $in: [] };
      } else {
        query.category = resolvedCategory;
      }
    }

    // Filter by active status
    if (active !== null && active !== "") {
      query.isActive = active === "true";
    }

    const skip = (page - 1) * limit;

    // When searching, rank the full matching set (exact-match-first) before
    // paginating; otherwise keep the existing createdAt sort + skip/limit.
    let productsPromise: Promise<any[]>;
    if (searchRanks) {
      productsPromise = (async () => {
        const found = await Product.find(query)
          .populate("category", "name")
          .lean()
          .exec();
        found.sort(
          (a, b) =>
            (searchRanks.get(String(a._id)) ?? 99) -
            (searchRanks.get(String(b._id)) ?? 99),
        );
        return found.slice(skip, skip + limit);
      })();
    } else {
      productsPromise = Product.find(query)
        .populate("category", "name")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec();
    }

    const [products, total] = await Promise.all([
      productsPromise,
      Product.countDocuments(query),
    ]);

    // Combo usage: how many combos list each returned product as a component.
    const usageRows = await (Product.aggregate([
      { $match: { isCombo: true } },
      { $unwind: "$comboItems" },
      { $group: { _id: "$comboItems.productId", count: { $sum: 1 } } },
    ] as any).exec()) as Array<{ _id: any; count: number }>;
    const usageById = new Map(usageRows.map((u) => [String(u._id), u.count]));

    // Component details for warnings on combos (inactive / out of stock components).
    const componentIds = Array.from(
      new Set(products.flatMap((p) => (p.comboItems || []).map((i: any) => String(i.productId))))
    );
    const components = await Product.find(
      { _id: { $in: componentIds } },
      "name isActive stockQuantity"
    ).lean();
    const compById = new Map(components.map((c) => [String(c._id), c]));

    const productsWithMeta = products.map((p) => {
      const usedIn = usageById.get(String(p._id)) || 0;
      const issues: string[] = [];
      if (p.isCombo) {
        for (const item of (p.comboItems || [])) {
          const comp = compById.get(String(item.productId));
          if (!comp) continue;
          if (!comp.isActive) issues.push(`${comp.name} is inactive`);
          if (comp.stockQuantity === 0) issues.push(`${comp.name} is out of stock`);
        }
      }
      return { ...p, usedInCombosCount: usedIn, componentIssues: issues };
    });

    return NextResponse.json({
      products: productsWithMeta,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return NextResponse.json(
      { error: "Failed to fetch products" },
      { status: 500 }
    );
  }
}

// POST - Create a new product
export async function POST(request: NextRequest) {
  const originResponse = cookieAuthOriginGuard(request);
  if (originResponse) return originResponse;

  // Apply rate limiting
  const clientIP = getClientIP(request.headers);
  const rateLimitResult = rateLimit(clientIP, RATE_LIMITS.ADMIN_API);
  
  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { 
        status: 429,
        headers: {
          "Retry-After": Math.ceil(rateLimitResult.resetIn / 1000).toString(),
        }
      }
    );
  }

  try {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const data = await request.json();

    // Validate input
    const validation = validateInput(productComboSchema, data);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.errors?.join(", ") || "Invalid input" },
        { status: 400 }
      );
    }

    // Generate slug from name
    const slug = validation.data!.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    // Check for duplicate slug
    const existingProduct = await Product.findOne({ slug });
    if (existingProduct) {
      return NextResponse.json(
        { error: "A product with this name already exists" },
        { status: 400 }
      );
    }

    // Normalise an explicitly-sent code: trim, uppercase, empty clears.
    const rawCode = data.code;
    const code = rawCode !== undefined ? (String(rawCode).trim() ? String(rawCode).trim().toUpperCase() : undefined) : undefined;

    // Code must be unique across all products (case-insensitive via
    // normalisation to uppercase).
    if (code) {
      const existingCodeProduct = await Product.findOne({ code }).select("name").lean();
      if (existingCodeProduct) {
        return NextResponse.json(
          { error: `Code ${code} is already used by ${existingCodeProduct.name}` },
          { status: 409 }
        );
      }
    }

    // Combo validation: components must exist, be active, not be combos;
    // combo price must not exceed the regular component total.
    if (validation.data!.isCombo) {
      const comboItems = validation.data!.comboItems || [];
      const componentIds = comboItems.map((i) => i.productId);
      const components = await Product.find({ _id: { $in: componentIds } }).lean();
      const componentById = new Map(components.map((c) => [c._id.toString(), c]));

      for (const item of comboItems) {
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

      const regularTotal = comboItems.reduce(
        (sum, item) => sum + (Number(componentById.get(item.productId)?.price) || 0) * item.quantity,
        0
      );
      if (Number(validation.data!.price) > regularTotal) {
        return NextResponse.json(
          { error: `Combo price (GH₵${validation.data!.price}) cannot exceed the regular component total (GH₵${regularTotal})` },
          { status: 400 }
        );
      }
      if (Number(validation.data!.price) === regularTotal) {
        console.warn(`[Combo] Price equals regular total (${regularTotal}); no saving.`);
      }
    }

    // Create product
    const createData: Record<string, unknown> = { ...validation.data, slug };
    if (code !== undefined) {
      createData.code = code;
    }
    const product = await Product.create(createData);

    revalidatePath("/");
    revalidatePath("/shop");
    revalidatePath(`/shop/${slug}`);

    return NextResponse.json({ success: true, product }, { status: 201 });
  } catch (error: any) {
    console.error("Error creating product:", error);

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
      { error: "Failed to create product" },
      { status: 500 }
    );
  }
}