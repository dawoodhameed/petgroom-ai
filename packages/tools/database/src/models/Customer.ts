import { Schema, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export interface AddressSubdoc {
  raw: string;
  line1?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
  lat?: number;
  lng?: number;
}

export interface CustomerAttrs extends TenantScoped {
  name: string;
  /** E.164, unique per tenant — the primary duplicate-detection key */
  phone: string;
  email: string;
  address: AddressSubdoc;
  hubspotContactId?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type CustomerDoc = HydratedDocument<CustomerAttrs>;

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

const customerSchema = new Schema<CustomerAttrs>({
  ...tenantScopedSchemaFields,
  name: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String, required: true },
  address: { type: addressSchema, required: true },
  hubspotContactId: { type: String },
  notes: { type: String },
});

customerSchema.index({ tenantId: 1, phone: 1 }, { unique: true });
customerSchema.index({ tenantId: 1, email: 1 });

applyBaseSchemaConventions(customerSchema);

export const CustomerModel = getOrCreateModel<CustomerAttrs>("Customer", customerSchema);
