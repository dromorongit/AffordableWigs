import mongoose, { Schema, Document, Model } from "mongoose";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orderStatus";

export interface IOrderItem {
  productId: string;
  name: string;
  slug: string;
  code?: string;
  price: number;
  quantity: number;
  mainImage?: string;
  stylingType: string;
  stylingName: string;
  stylingPrice: number;
  stylingInstructions?: string;
  estimatedDuration?: string;
  isCombo: boolean;
  components: { productId: string; name: string; slug: string; quantity: number }[];
}

export interface ICustomerInfo {
  fullName: string;
  phone: string;
  email: string;
  deliveryAddress: string;
  cityOrTown: string;
  regionOrArea: string;
  orderNotes?: string;
}

export interface IOrder extends Document {
  orderNumber: string;
  customer: ICustomerInfo;
  items: IOrderItem[];
  subtotal: number;
  stylingTotal: number;
  shipping: number;
  total: number;
  currency: string;
  paymentReference?: string;
  paymentStatus: "pending" | "paid" | "failed" | "cancelled";
  paymentFlagged?: boolean;
  orderStatus: OrderStatus;
  userId?: string;
  stockDeducted: boolean;
  stockDeductions: { productId: string; quantity: number }[];
  stockIssue: boolean;
  stockIssueDetails: { productId: string; name?: string; required?: number; available?: number; shortfall?: number }[];
  stockRestored: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    productId: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    code: {
      type: String,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    mainImage: {
      type: String,
    },
    stylingType: {
      type: String,
      required: true,
      default: "none",
    },
    stylingName: {
      type: String,
      required: true,
      trim: true,
    },
    stylingPrice: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    stylingInstructions: {
      type: String,
      trim: true,
      maxlength: [500, "Styling instructions cannot exceed 500 characters"],
    },
    estimatedDuration: {
      type: String,
      trim: true,
      maxlength: [50, "Estimated duration cannot exceed 50 characters"],
    },
    isCombo: {
      type: Boolean,
      default: false,
    },
    components: [
      {
        productId: { type: String, required: true },
        name: { type: String, required: true },
        slug: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],
  },
  { _id: false }
);

const CustomerInfoSchema = new Schema<ICustomerInfo>(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    deliveryAddress: {
      type: String,
      required: true,
      trim: true,
    },
    cityOrTown: {
      type: String,
      required: true,
      trim: true,
    },
    regionOrArea: {
      type: String,
      required: true,
      trim: true,
    },
    orderNotes: {
      type: String,
      trim: true,
    },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
    },
    customer: {
      type: CustomerInfoSchema,
      required: true,
    },
    items: {
      type: [OrderItemSchema],
      required: true,
      validate: {
        validator: function (v: IOrderItem[]) {
          return v.length > 0;
        },
        message: "Order must have at least one item",
      },
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    stylingTotal: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    shipping: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    total: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      required: true,
      default: "GHS",
    },
    paymentReference: {
      type: String,
      trim: true,
    },
    paymentFlagged: {
      type: Boolean,
      default: false,
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "cancelled"],
      default: "pending",
    },
    orderStatus: {
      type: String,
       enum: [...ORDER_STATUSES],
      default: "Processing",
    },
    userId: {
      type: String,
      trim: true,
    },
    stockDeducted: {
      type: Boolean,
      default: false,
    },
    stockDeductions: [
      {
        productId: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],
    stockIssue: {
      type: Boolean,
      default: false,
    },
    stockIssueDetails: [
      {
        productId: { type: String, required: true },
        name: { type: String },
        required: { type: Number },
        available: { type: Number },
        shortfall: { type: Number },
      },
    ],
    stockRestored: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Index for faster queries
OrderSchema.index({ orderNumber: 1 });
OrderSchema.index({ "customer.email": 1 });
OrderSchema.index({ "customer.phone": 1 });
OrderSchema.index({ paymentReference: 1 });
OrderSchema.index({ paymentStatus: 1 });
OrderSchema.index({ orderStatus: 1 });
OrderSchema.index({ createdAt: -1 });
OrderSchema.index({ userId: 1 });
OrderSchema.index({ stockDeducted: 1 });
OrderSchema.index({ stockIssue: 1 });

const Order: Model<IOrder> =
  mongoose.models?.Order || mongoose.model<IOrder>("Order", OrderSchema);

export default Order;