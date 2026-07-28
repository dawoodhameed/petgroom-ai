import { Schema, Types, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export type CallStatus = "queued" | "ringing" | "in-progress" | "completed" | "failed" | "no-answer";

export interface CallAttrs extends TenantScoped {
  bookingId: Types.ObjectId;
  customerId: Types.ObjectId;
  /** Vapi's own call id — the join key the transcript webhook arrives with */
  vapiCallId: string;
  direction: "outbound" | "inbound";
  status: CallStatus;
  startedAt?: Date;
  endedAt?: Date;
  durationSeconds?: number;
  recordingUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type CallDoc = HydratedDocument<CallAttrs>;

const callSchema = new Schema<CallAttrs>({
  ...tenantScopedSchemaFields,
  bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
  vapiCallId: { type: String, required: true, unique: true },
  direction: { type: String, enum: ["outbound", "inbound"], required: true },
  status: {
    type: String,
    enum: ["queued", "ringing", "in-progress", "completed", "failed", "no-answer"],
    required: true,
    default: "queued",
  },
  startedAt: { type: Date },
  endedAt: { type: Date },
  durationSeconds: { type: Number },
  recordingUrl: { type: String },
});

applyBaseSchemaConventions(callSchema);

export const CallModel = getOrCreateModel<CallAttrs>("Call", callSchema);
