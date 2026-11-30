import { connectDB } from "@/lib/mongodb";
import Product from "@/models/Product";
import Category from "@/models/Category";
import Service from "@/models/Service";
import Review from "@/models/Review";
import { escapeRegex } from "@/lib/utils";

export interface ProductSortOption {
  label: string;
  value: string;
}

export const PRODUCT_SORT_OPTIONS: ProductSortOption[] = [
  { label: "Newest", value: "-createdAt" },
  { label: "Price: Low to High", value: "price" },
  { label: "Price: High to Low", value: "-price" },
  { label: "Featured", value: "-isFeatured" },
];

export interface GetProductsQuery {
  category?: string;
  search?: string;
  sort?: string;
  featured?: boolean;
  bestSeller?: boolean;
  newArrival?: boolean;
  combo?: boolean;
  limit?: number;
  page?: number;
}

export interface ProductsResult {
  products: Awaited<ReturnType<typeof getProducts>>;
  total: number;
  page: number;
  totalPages: number;
  categories: Awaited<ReturnType<typeof getCategories>>;
}

// Flag to track if DB is connected
let isConnected = false;

export interface ComboComponentSnapshot {
  productId: string;
  name: string;
  slug: string;
  mainImage: string;
  price: number;
  quantity: number;
  stockQuantity: number;
}

export interface ComboMeta {
  isCombo: boolean;
  regularTotal: number;
  savings: number;
  availableQuantity: number;
  comboEndsAt: Date | null;
  components: ComboComponentSnapshot[];
}

const EMPTY_COMBO_META: ComboMeta = {
  isCombo: false,
  regularTotal: 0,
  savings: 0,
  availableQuantity: 0,
  comboEndsAt: null,
  components: [],
};

function computeComboMeta(product: any, compById: Map<string, any>): ComboMeta {
  if (!product.isCombo) {
    return EMPTY_COMBO_META;
  }

  const items = (product.comboItems || []) as { productId: any; quantity: number }[];
  if (items.length === 0) {
    return EMPTY_COMBO_META;
  }

  let regularTotal = 0;
  let availableQuantity = Infinity;
  const components: ComboComponentSnapshot[] = [];
  let allActive = true;
  let anyOutOfStock = false;

  for (const item of items) {
    const comp = compById.get(String(item.productId));
    if (!comp) {
      allActive = false;
      continue;
    }
    const price = Number(comp.price);
    const qty = Number(item.quantity);
    regularTotal += price * qty;
    const stock = Number(comp.stockQuantity);
    const avail = Math.floor(stock / qty);
    if (avail < availableQuantity) availableQuantity = avail;
    if (stock <= 0) anyOutOfStock = true;
    components.push({
      productId: comp._id.toString(),
      name: comp.name,
      slug: comp.slug,
      mainImage: comp.mainImage,
      price,
      quantity: qty,
      stockQuantity: stock,
    });
  }

  const comboPrice = Number(product.price);
  const savings = Math.max(0, regularTotal - comboPrice);
  const isAvailable = allActive && components.length === items.length && availableQuantity > 0 && !anyOutOfStock;

  return {
    isCombo: true,
    regularTotal,
    savings,
    availableQuantity: isAvailable ? (availableQuantity === Infinity ? 0 : availableQuantity) : 0,
    comboEndsAt: product.comboEndsAt || null,
    components,
  };
}

export async function attachComboMeta(products: any[]): Promise<any[]> {
  const combos = products.filter((p) => p && p.isCombo);
  if (combos.length === 0) {
    return products;
  }

  const componentIds = Array.from(
    new Set(combos.flatMap((p) => (p.comboItems || []).map((i: any) => i.productId)))
  );
  const components = await Product.find({ _id: { $in: componentIds } }).lean();
  const compById = new Map(components.map((c: any) => [c._id.toString(), c]));

  return products.map((p) => {
    if (!p || !p.isCombo) return p;
    return { ...p, ...computeComboMeta(p, compById) };
  });
}

export async function resolveCombo(product: any): Promise<ComboMeta> {
  if (!product?.isCombo) {
    return EMPTY_COMBO_META;
  }

  const items = (product.comboItems || []) as { productId: any; quantity: number }[];
  const componentIds = items.map((i) => i.productId);
  const components = await Product.find({ _id: { $in: componentIds } }).lean();
  const compById = new Map(components.map((c: any) => [c._id.toString(), c]));

  return computeComboMeta(product, compById);
}

/**
 * Resolve the set of product IDs that match a search term, including combos
 * whose components match (name, tags or code). Results are ranked so that the
 * strongest code matches come first:
 *  rank 0 = exact code match (case-insensitive equality on the stored uppercase
 *           code),
 *  rank 1 = code prefix match (case-insensitive),
 *  rank 2 = exact whole-token name or tag match,
 *  rank 3 = substring match on name or tags,
 *  rank 4 = combo whose component matched above.
 * All regex input is escaped. A product keeps its best (lowest) rank.
 */
export interface SearchMatch {
  id: string;
  rank: number;
}

export async function resolveSearchIds(search: string): Promise<{ ids: string[]; ranks: Map<string, number> }> {
  const trimmed = search.trim();
  if (!trimmed) {
    return { ids: [], ranks: new Map() };
  }

  const escapedSource = escapeRegex(trimmed).source;
  const searchLower = trimmed.toLowerCase();
  const searchUpper = trimmed.toUpperCase();

  const ranks = new Map<string, number>();

  // Rank 0: exact code match — exact equality on the uppercased input, since
  // codes are stored UPPERCASE. Not a regex.
  const exactCode = await Product.findOne({ code: searchUpper }, { _id: 1 }).lean();
  if (exactCode) {
    ranks.set(exactCode._id.toString(), 0);
  }

  // Rank 1: code prefix (case-insensitive), excluding an exact code match.
  const codePrefix: any = {
    code: { $regex: `^${escapedSource}`, $options: "i" },
  };
  if (exactCode) {
    codePrefix._id = { $ne: exactCode._id };
  }
  const codePrefixMatches = await Product.find(codePrefix, { _id: 1 }).lean();
  for (const m of codePrefixMatches) {
    ranks.set(m._id.toString(), 1);
  }

  // Rank 2: whole-token name or tag match; rank 3: substring match on name/tags.
  const direct = await Product.find({
    $or: [
      { name: { $regex: escapedSource, $options: "i" } },
      { tags: { $regex: escapedSource, $options: "i" } },
    ],
  }, { _id: 1, name: 1, tags: 1 }).lean();

  for (const m of direct) {
    const id = m._id.toString();
    if (ranks.has(id)) {
      continue;
    }
    const nameTokens = String(m.name).split(/\s+/).map((t) => t.toLowerCase());
    const tagsLower = (m.tags || []).map((t) => String(t).toLowerCase());
    const isExactToken = nameTokens.includes(searchLower) || tagsLower.includes(searchLower);
    ranks.set(id, isExactToken ? 2 : 3);
  }

  // Rank 4: combos whose component matched above (code, name or tag).
  const comboMatches = await Product.find({
    isCombo: true,
    'comboItems.productId': { $in: Array.from(ranks.keys()) },
  }, { _id: 1 }).lean();

  for (const m of comboMatches) {
    const id = m._id.toString();
    if (!ranks.has(id)) {
      ranks.set(id, 4);
    }
  }

  const ids = Array.from(ranks.keys()).sort((a, b) => ranks.get(a)! - ranks.get(b)!);
  return { ids, ranks };
}

async function ensureConnection() {
  if (!isConnected) {
    try {
      await connectDB();
      isConnected = true;
    } catch (error) {
      console.error("MongoDB connection error - continuing without database");
      return false;
    }
  }
  return true;
}

/**
 * Fetch all active categories
 */
export async function getCategories() {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];
    
    const categories = await Category.find({ isActive: true })
      .sort({ sortOrder: 1 })
      .lean()
      .exec();

    return categories;
  } catch (error) {
    console.error("Error fetching categories:", error);
    return [];
  }
}

/**
 * Fetch a single category by slug
 */
export async function getCategoryBySlug(slug: string) {
  try {
    const connected = await ensureConnection();
    if (!connected) return null;
    
    const category = await Category.findOne({ slug, isActive: true })
      .lean()
      .exec();

    return category;
  } catch (error) {
    console.error("Error fetching category:", error);
    return null;
  }
}

/**
 * Resolve a category filter value to a product category _id string.
 *
 * The value may be a Category slug or a valid 24-character hex ObjectId. A
 * hex ObjectId is used as-is; otherwise Category is looked up by slug and its
 * _id is returned. Returns null when nothing matches so callers can return an
 * empty result instead of throwing a CastError.
 */
export async function resolveCategoryId(category: string): Promise<string | null> {
  if (!category) {
    return null;
  }
  if (/^[0-9a-fA-F]{24}$/.test(category)) {
    return category;
  }
  const connected = await ensureConnection();
  if (!connected) {
    return null;
  }
  try {
    const found = await Category.findOne({ slug: category, isActive: true })
      .select("_id")
      .lean()
      .exec();
    return found ? found._id.toString() : null;
  } catch (error) {
    console.error("Error resolving category:", error);
    return null;
  }
}

/**
 * Fetch products with optional filtering, sorting, and pagination
 */
export async function getProducts(query: GetProductsQuery = {}) {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const {
      category,
      search,
      sort = "-createdAt",
      featured,
      bestSeller,
      newArrival,
      combo,
      limit = 20,
      page = 1,
    } = query;

    // Build the filter object
    const filter: Record<string, unknown> = { isActive: true };

    // Category filter — accept a slug or an ObjectId
    if (category) {
      const categoryId = await resolveCategoryId(category);
      if (categoryId === null) {
        // Unknown category slug: no products match, return empty instead of
        // throwing a CastError.
        return [];
      }
      filter.category = categoryId;
    }

    // Search filter (searches name, tags and product code; exact code matches
    // are ranked first; combos whose components match are also returned, ranked
    // last).
    let ranks: Map<string, number> | undefined;
    if (search) {
      const searchResult = await resolveSearchIds(search);
      filter._id = { $in: searchResult.ids };
      ranks = searchResult.ranks;
    }

    // Featured filter
    if (featured) {
      filter.isFeatured = true;
    }

    // Best seller filter
    if (bestSeller) {
      filter.isBestSeller = true;
    }

    // New arrival filter
    if (newArrival) {
      filter.isNewArrival = true;
    }

    // Combo filter
    if (combo) {
      filter.isCombo = true;
    }

    // Calculate pagination
    const skip = (page - 1) * limit;

    if (ranks) {
      // Search: apply exact-match-first ranking to the FULL matching set,
      // then paginate. `ids` from resolveSearchIds is already rank-sorted,
      // but MongoDB $in does not preserve order, so we fetch the full set,
      // sort by rank in JS, and only then apply skip/limit. This guarantees
      // an exact match lands on page 1 even when many substring matches exist.
      const found = await Product.find(filter)
        .populate("category", "name slug")
        .lean()
        .exec();

      found.sort(
        (a, b) =>
          (ranks.get(a._id.toString()) ?? 99) -
          (ranks.get(b._id.toString()) ?? 99),
      );

      return attachComboMeta(found.slice(skip, skip + limit));
    }

    // Execute query with sorting and pagination (no search)
    const products = await Product.find(filter)
      .populate("category", "name slug")
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean()
      .exec();

    return attachComboMeta(products);
  } catch (error) {
    console.error("Error fetching products:", error);
    return [];
  }
}

/**
 * Get total count of products matching the filter
 */
export async function getProductsCount(query: Omit<GetProductsQuery, "page" | "limit"> = {}) {
  try {
    const connected = await ensureConnection();
    if (!connected) return 0;

    const { category, search, featured, bestSeller, newArrival, combo } = query;

    const filter: Record<string, unknown> = { isActive: true };

    // Category filter — accept a slug or an ObjectId
    if (category) {
      const categoryId = await resolveCategoryId(category);
      if (categoryId === null) {
        // Unknown category slug: no products match, count 0 instead of
        // throwing a CastError.
        return 0;
      }
      filter.category = categoryId;
    }

    if (search) {
      const { ids } = await resolveSearchIds(search);
      filter._id = { $in: ids };
    }

    if (featured) {
      filter.isFeatured = true;
    }

    if (bestSeller) {
      filter.isBestSeller = true;
    }

    if (newArrival) {
      filter.isNewArrival = true;
    }

    // Combo filter
    if (combo) {
      filter.isCombo = true;
    }

    const count = await Product.countDocuments(filter).exec();
    return count;
  } catch (error) {
    console.error("Error counting products:", error);
    return 0;
  }
}

/**
 * Fetch a single product by slug
 */
export async function getProductBySlug(slug: string) {
  try {
    const connected = await ensureConnection();
    if (!connected) return null;

    const product = await Product.findOne({ slug, isActive: true })
      .populate("category", "name slug")
      .lean()
      .exec();

    if (!product) return null;
    return attachComboMeta([product]).then((res) => res[0]);
  } catch (error) {
    console.error("Error fetching product:", error);
    return null;
  }
}

/**
 * Fetch related products based on category
 */
export async function getRelatedProducts(
  productId: string,
  categoryId: string,
  limit = 4
) {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const resolvedCategory = await resolveCategoryId(categoryId);
    if (resolvedCategory === null) {
      // Unknown category: no related products.
      return [];
    }

    const products = await Product.find({
      _id: { $ne: productId },
      category: resolvedCategory,
      isActive: true,
    })
      .populate("category", "name slug")
      .limit(limit)
      .lean()
      .exec();

    return products;
  } catch (error) {
    console.error("Error fetching related products:", error);
    return [];
  }
}

/**
 * Fetch featured products
 */
export async function getFeaturedProducts(limit = 8) {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const products = await Product.find({
      isFeatured: true,
      isActive: true,
    })
      .populate("category", "name slug")
      .sort("-createdAt")
      .limit(limit)
      .lean()
      .exec();

    return products;
  } catch (error) {
    console.error("Error fetching featured products:", error);
    return [];
  }
}

/**
 * Fetch best seller products
 */
export async function getBestSellerProducts(limit = 8) {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const products = await Product.find({
      isBestSeller: true,
      isActive: true,
    })
      .populate("category", "name slug")
      .sort("-createdAt")
      .limit(limit)
      .lean()
      .exec();

    return products;
  } catch (error) {
    console.error("Error fetching best sellers:", error);
    return [];
  }
}

/**
 * Fetch new arrival products
 */
export async function getNewArrivalProducts(limit = 8) {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const products = await Product.find({
      isNewArrival: true,
      isActive: true,
    })
      .populate("category", "name slug")
      .sort("-createdAt")
      .limit(limit)
      .lean()
      .exec();

    return products;
  } catch (error) {
    console.error("Error fetching new arrivals:", error);
    return [];
  }
}

/**
 * Fetch all active services
 */
export async function getServices() {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const services = await Service.find({ isActive: true })
      .sort({ sortOrder: 1 })
      .lean()
      .exec();

    return services;
  } catch (error) {
    console.error("Error fetching services:", error);
    return [];
  }
}

/**
 * Fetch visible reviews
 */
export async function getVisibleReviews(limit = 10) {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const reviews = await Review.find({ isVisible: true })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
      .exec();

    return reviews;
  } catch (error) {
    console.error("Error fetching reviews:", error);
    return [];
  }
}

/**
 * Fetch all visible reviews (for reviews page)
 */
export async function getAllVisibleReviews(limit = 50) {
  try {
    const connected = await ensureConnection();
    if (!connected) return [];

    const reviews = await Review.find({ isVisible: true })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
      .exec();

    return reviews;
  } catch (error) {
    console.error("Error fetching all reviews:", error);
    return [];
  }
}

/**
 * Get total count of visible reviews
 */
export async function getReviewsCount() {
  try {
    const connected = await ensureConnection();
    if (!connected) return 0;

    const count = await Review.countDocuments({ isVisible: true }).exec();
    return count;
  } catch (error) {
    console.error("Error counting reviews:", error);
    return 0;
  }
}

/**
 * Calculate average rating from visible reviews
 */
export async function getAverageRating() {
  try {
    const connected = await ensureConnection();
    if (!connected) return 0;

    const result = await Review.aggregate([
      { $match: { isVisible: true } },
      { $group: { _id: null, avg: { $avg: "$rating" } } },
    ]).exec();

    if (!result || result.length === 0) return 0;
    return result[0].avg;
  } catch (error) {
    console.error("Error calculating average rating:", error);
    return 0;
  }
}
