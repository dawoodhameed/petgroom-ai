import { Schema, Types, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export type PaymentStatus = "created" | "pending" | "paid" | "failed" | "cancelled";

export interface PaymentAttrs extends TenantScoped {
  bookingId: Types.ObjectId;
  customerId: Types.ObjectId;
  amountCents: number;
  currency: string;
  /** "dummy" when the tenant has no Stripe credentials configured — the documented fallback, not a runtime mock */
  provider: "stripe" | "dummy";
  status: PaymentStatus;
  paymentLinkUrl: string;
  stripePaymentLinkId?: string;
  stripePaymentIntentId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentDoc = HydratedDocument<PaymentAttrs>;

const paymentSchema = new Schema<PaymentAttrs>({
  ...tenantScopedSchemaFields,
  bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true, unique: true },
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  amountCents: { type: Number, required: true },
  currency: { type: String, required: true },
  provider: { type: String, enum: ["stripe", "dummy"], required: true },
  status: { type: String, enum: ["created", "pending", "paid", "failed", "cancelled"], required: true, default: "created" },
  paymentLinkUrl: { type: String, required: true },
  stripePaymentLinkId: { type: String },
  stripePaymentIntentId: { type: String },
});

applyBaseSchemaConventions(paymentSchema);

export const PaymentModel = getOrCreateModel<PaymentAttrs>("Payment", paymentSchema);
