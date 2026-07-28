import { Schema, Types, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export type EmailType = "confirmation" | "reminder" | "receipt" | "followup";

export interface EmailLogAttrs extends TenantScoped {
  bookingId?: Types.ObjectId;
  customerId: Types.ObjectId;
  type: EmailType;
  to: string;
  subject: string;
  resendMessageId?: string;
  status: "sent" | "failed";
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type EmailLogDoc = HydratedDocument<EmailLogAttrs>;

const emailLogSchema = new Schema<EmailLogAttrs>({
  ...tenantScopedSchemaFields,
  bookingId: { type: Schema.Types.ObjectId, ref: "Booking", index: true },
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  type: { type: String, enum: ["confirmation", "reminder", "receipt", "followup"], required: true },
  to: { type: String, required: true },
  subject: { type: String, required: true },
  resendMessageId: { type: String },
  status: { type: String, enum: ["sent", "failed"], required: true },
  error: { type: String },
});

applyBaseSchemaConventions(emailLogSchema);

export const EmailLogModel = getOrCreateModel<EmailLogAttrs>("EmailLog", emailLogSchema);
