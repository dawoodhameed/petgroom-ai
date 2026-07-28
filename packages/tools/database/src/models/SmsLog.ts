import { Schema, Types, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export type SmsType = "confirmation" | "reminder" | "followup";

export interface SmsLogAttrs extends TenantScoped {
  bookingId?: Types.ObjectId;
  customerId: Types.ObjectId;
  type: SmsType;
  to: string;
  body: string;
  twilioSid?: string;
  status: "sent" | "failed";
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type SmsLogDoc = HydratedDocument<SmsLogAttrs>;

const smsLogSchema = new Schema<SmsLogAttrs>({
  ...tenantScopedSchemaFields,
  bookingId: { type: Schema.Types.ObjectId, ref: "Booking", index: true },
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  type: { type: String, enum: ["confirmation", "reminder", "followup"], required: true },
  to: { type: String, required: true },
  body: { type: String, required: true },
  twilioSid: { type: String },
  status: { type: String, enum: ["sent", "failed"], required: true },
  error: { type: String },
});

applyBaseSchemaConventions(smsLogSchema);

export const SmsLogModel = getOrCreateModel<SmsLogAttrs>("SmsLog", smsLogSchema);
