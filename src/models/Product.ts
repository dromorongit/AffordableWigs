import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface IProduct extends Document {
  name: string;
  code?: string;
  slug: string;
  category: Types.ObjectId;
  shortDescription?: string;
  description?: string;
  price: number;
  compareAtPrice?: number;
  stockQuantity: number;
  mainImage: string;
  images: string[];
  isFeatured: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  isActive: boolean;
  tags: string[];
  isCombo: boolean;
  comboItems: { productId: Types.ObjectId; quantity: number }[];
  comboEndsAt?: Date;
  // Future-ready optional fields
  length?: string;
  texture?: string;
  color?: string;
  capSize?: string;
  laceType?: string;
  density?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProductSchema = new Schema<IProduct>(
  {
    name: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
      maxlength: [200, "Product name cannot exceed 200 characters"],
    },
    // Optional customer-facing product code. Stored UPPERCASE, unique across
    // all products (sparse index: products without a code do not conflict).
    code: {
      type: String,
      trim: true,
      maxlength: [20, "Product code cannot exceed 20 characters"],
      set: (v: string | undefined): string | undefined => {
        if (v === undefined || v === null) return undefined;
        const trimmed = String(v).trim();
        if (!trimmed) return undefined;
        return trimmed.toUpperCase();
      },
    },
    slug: {
      type: String,
      required: [true, "Product slug is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    category: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: [true, "Product category is required"],
    },
    shortDescription: {
      type: String,
      trim: true,
      maxlength: [300, "Short description cannot exceed 300 characters"],
    },
    description: {
      type: String,
      trim: true,
    },
    price: {
      type: Number,
      required: [true, "Product price is required"],
      min: [0, "Price cannot be negative"],
    },
    compareAtPrice: {
      type: Number,
      min: [0, "Compare-at price cannot be negative"],
    },
    stockQuantity: {
      type: Number,
      required: [true, "Stock quantity is required"],
      min: [0, "Stock quantity cannot be negative"],
      default: 0,
    },
    mainImage: {
      type: String,
      required: [true, "Main product image is required"],
      trim: true,
    },
    images: {
      type: [String],
      default: [],
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isBestSeller: {
      type: Boolean,
      default: false,
    },
    isNewArrival: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    tags: {
      type: [String],
      default: [],
    },
    isCombo: {
      type: Boolean,
      default: false,
    },
    comboItems: [
      {
        productId: {
          type: Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
        quantity: {
          type: Number,
          required: true,
          min: [1, "Combo item quantity must be at least 1"],
          max: [5, "Combo item quantity cannot exceed 5"],
        },
      },
    ],
    comboEndsAt: {
      type: Date,
    },
    // Future-ready optional fields
    length: {
      type: String,
      trim: true,
    },
    texture: {
      type: String,
      trim: true,
    },
    color: {
      type: String,
      trim: true,
    },
    capSize: {
      type: String,
      trim: true,
    },
    laceType: {
      type: String,
      trim: true,
    },
    density: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Create indexes for better query performance
ProductSchema.index({ category: 1 });
ProductSchema.index({ isActive: 1 });
ProductSchema.index({ isFeatured: 1 });
ProductSchema.index({ isBestSeller: 1 });
ProductSchema.index({ isNewArrival: 1 });
ProductSchema.index({ isCombo: 1 });
ProductSchema.index({ price: 1 });
ProductSchema.index({ createdAt: -1 });
ProductSchema.index({ name: "text", tags: "text" });
ProductSchema.index({ code: 1 }, { unique: true, sparse: true, collation: { locale: "en", strength: 2 } });

// Safely create the model - check if mongoose is properly initialized
const Product: Model<IProduct> =
  mongoose.models?.Product || mongoose.model<IProduct>("Product", ProductSchema);

export default Product;
