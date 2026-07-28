import { Schema, Types, type HydratedDocument } from "mongoose";
import type { BookingStatus } from "@petgroom/shared";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";
import type { AddressSubdoc } from "./Customer.js";

const BOOKING_STATUSES: BookingStatus[] = [
  "pending_confirmation",
  "confirmed",
  "scheduled",
  "payment_pending",
  "payment_completed",
  "completed",
  "cancelled",
  "no_show",
];

const addressSchema = new Schema<AddressSubdoc>(
  {
    raw: { type: String, required: true },
    line1: String,
    city: String,
    region: String,
    postalCode: String,
    country: String,
    lat: Number,
    lng: Number,
  },
  { _id: false },
);

export interface BookingAttrs extends TenantScoped {
  customerId: Types.ObjectId;
  petIds: Types.ObjectId[];
  providerId?: Types.ObjectId;
  serviceCatalogItemId: string;
  status: BookingStatus;
  requestedDate: string;
  requestedTimeWindow: string;
  scheduledStart?: Date;
  scheduledEnd?: Date;
  address: AddressSubdoc;
  notes?: string;
  googleCalendarEventId?: string;
  paymentId?: Types.ObjectId;
  confidenceScore?: number;
  /** Set by whichever Trigger.dev workflow step created/mutated this booking — guards double-processing */
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BookingDoc = HydratedDocument<BookingAttrs>;

const bookingSchema = new Schema<BookingAttrs>({
  ...tenantScopedSchemaFields,
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
  petIds: { type: [Schema.Types.ObjectId], ref: "Pet", default: [] },
  providerId: { type: Schema.Types.ObjectId, ref: "Groomer", index: true },
  serviceCatalogItemId: { type: String, required: true },
  status: { type: String, enum: BOOKING_STATUSES, required: true, default: "pending_confirmation", index: true },
  requestedDate: { type: String, required: true },
  requestedTimeWindow: { type: String, required: true },
  scheduledStart: { type: Date },
  scheduledEnd: { type: Date },
  address: { type: addressSchema, required: true },
  notes: { type: String },
  googleCalendarEventId: { type: String },
  paymentId: { type: Schema.Types.ObjectId, ref: "Payment" },
  confidenceScore: { type: Number, min: 0, max: 1 },
  idempotencyKey: { type: String, required: true, unique: true },
});

bookingSchema.index({ tenantId: 1, providerId: 1, scheduledStart: 1 });

applyBaseSchemaConventions(bookingSchema);

export const BookingModel = getOrCreateModel<BookingAttrs>("Booking", bookingSchema);
