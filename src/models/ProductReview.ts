import mongoose, { Schema, Document, Model } from "mongoose";

export interface IProductReview extends Document {
  userId: string;
  productId: string;
  productSlug?: string;
  productName?: string;
  orderId: string;
  orderNumber?: string;
  customerName: string;
  rating: number;
  title?: string;
  comment: string;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  moderatedAt?: Date;
  moderatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProductReviewSchema = new Schema<IProductReview>(
  {
    userId: {
      type: String,
      required: [true, "User ID is required"],
      trim: true,
      index: true,
    },
    productId: {
      type: String,
      required: [true, "Product ID is required"],
      trim: true,
      index: true,
    },
    productSlug: {
      type: String,
      trim: true,
    },
    productName: {
      type: String,
      trim: true,
    },
    orderId: {
      type: String,
      required: [true, "Order ID is required"],
      trim: true,
      index: true,
    },
    orderNumber: {
      type: String,
      trim: true,
    },
    customerName: {
      type: String,
      required: [true, "Customer name is required"],
      trim: true,
      maxlength: [100, "Customer name cannot exceed 100 characters"],
    },
    rating: {
      type: Number,
      required: [true, "Rating is required"],
      min: [1, "Rating must be at least 1"],
      max: [5, "Rating cannot exceed 5"],
    },
    title: {
      type: String,
      trim: true,
      maxlength: [100, "Title cannot exceed 100 characters"],
    },
    comment: {
      type: String,
      required: [true, "Comment is required"],
      trim: true,
      minlength: [10, "Comment must be at least 10 characters"],
      maxlength: [1000, "Comment cannot exceed 1000 characters"],
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
    },
    moderatedAt: {
      type: Date,
    },
    moderatedBy: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// One review per customer, product, and order
ProductReviewSchema.index({ userId: 1, productId: 1, orderId: 1 }, { unique: true });

// Queries for public product reviews (newest first)
ProductReviewSchema.index({ productId: 1, status: 1, createdAt: -1 });

// Safely create the model - check if mongoose is properly initialized
const ProductReview: Model<IProductReview> =
  mongoose.models?.ProductReview ||
  mongoose.model<IProductReview>("ProductReview", ProductReviewSchema);

export default ProductReview;
