import { Schema, Types, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export interface TranscriptTurnSubdoc {
  role: "agent" | "customer";
  text: string;
  at: Date;
}

export interface ConversationAttrs extends TenantScoped {
  callId?: Types.ObjectId;
  bookingId?: Types.ObjectId;
  customerId: Types.ObjectId;
  channel: "voice" | "sms" | "email";
  transcript: TranscriptTurnSubdoc[];
  summary?: string;
  /** Structured facts the Voice Agent pulled out of the call (confirmed slot, special instructions, ...) */
  extractedData?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export type ConversationDoc = HydratedDocument<ConversationAttrs>;

const transcriptTurnSchema = new Schema<TranscriptTurnSubdoc>(
  {
    role: { type: String, enum: ["agent", "customer"], required: true },
    text: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const conversationSchema = new Schema<ConversationAttrs>({
  ...tenantScopedSchemaFields,
  callId: { type: Schema.Types.ObjectId, ref: "Call" },
  bookingId: { type: Schema.Types.ObjectId, ref: "Booking", index: true },
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
  channel: { type: String, enum: ["voice", "sms", "email"], required: true },
  transcript: { type: [transcriptTurnSchema], default: [] },
  summary: { type: String },
  extractedData: { type: Schema.Types.Mixed },
});

applyBaseSchemaConventions(conversationSchema);

export const ConversationModel = getOrCreateModel<ConversationAttrs>("Conversation", conversationSchema);
