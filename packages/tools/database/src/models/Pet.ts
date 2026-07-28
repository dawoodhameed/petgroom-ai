import { Schema, Types, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export interface PetAttrs extends TenantScoped {
  customerId: Types.ObjectId;
  name: string;
  /** Free text vertical-specific entity type: "dog", "cat", ... */
  type: string;
  breed?: string;
  size?: "small" | "medium" | "large" | "xlarge";
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PetDoc = HydratedDocument<PetAttrs>;

const petSchema = new Schema<PetAttrs>({
  ...tenantScopedSchemaFields,
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
  name: { type: String, required: true },
  type: { type: String, required: true },
  breed: { type: String },
  size: { type: String, enum: ["small", "medium", "large", "xlarge"] },
  notes: { type: String },
});

applyBaseSchemaConventions(petSchema);

export const PetModel = getOrCreateModel<PetAttrs>("Pet", petSchema);
