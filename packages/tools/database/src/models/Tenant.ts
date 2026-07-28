import { Schema, type HydratedDocument } from "mongoose";
import { VERTICAL_TYPES, WEEKDAYS, type VerticalType, type Weekday } from "@petgroom/shared";
import { applyBaseSchemaConventions, getOrCreateModel } from "./base.js";
import type { EncryptedSecretsEnvelope } from "../crypto/tenantSecrets.js";

export interface WorkingHoursSubdoc {
  day: Weekday;
  isOpen: boolean;
  opensAt?: string;
  closesAt?: string;
}

export interface ServiceAreaSubdoc {
  baseAddress: string;
  baseLat: number;
  baseLng: number;
  radiusKm: number;
  postalCodes?: string[];
}

export interface ServiceCatalogItemSubdoc {
  id: string;
  name: string;
  description?: string;
  durationMinutes: number;
  basePriceCents: number;
  requiredSkillTags: string[];
}

/** Plain document shape — the schema/model generic. Use `TenantDoc` (below) when handling a hydrated instance. */
export interface TenantAttrs {
  businessName: string;
  verticalType: VerticalType;
  timezone: string;
  currency: string;
  isActive: boolean;
  serviceArea: ServiceAreaSubdoc;
  workingHours: WorkingHoursSubdoc[];
  serviceCatalog: ServiceCatalogItemSubdoc[];
  agentPromptOverrides: Partial<
    Record<"parent" | "customer" | "crm" | "voice" | "scheduling" | "booking" | "payment" | "notification", string>
  >;
  maxProviderDailyCapacity: number;
  /** AES-256-GCM envelope over a TenantIntegrationCredentials JSON blob — see crypto/tenantSecrets.ts */
  encryptedCredentials: EncryptedSecretsEnvelope;
  createdAt: Date;
  updatedAt: Date;
}

export type TenantDoc = HydratedDocument<TenantAttrs>;

const workingHoursSchema = new Schema<WorkingHoursSubdoc>(
  {
    day: { type: String, enum: WEEKDAYS, required: true },
    isOpen: { type: Boolean, required: true },
    opensAt: { type: String },
    closesAt: { type: String },
  },
  { _id: false },
);

const serviceAreaSchema = new Schema<ServiceAreaSubdoc>(
  {
    baseAddress: { type: String, required: true },
    baseLat: { type: Number, required: true },
    baseLng: { type: Number, required: true },
    radiusKm: { type: Number, required: true },
    postalCodes: { type: [String] },
  },
  { _id: false },
);

const serviceCatalogItemSchema = new Schema<ServiceCatalogItemSubdoc>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String },
    durationMinutes: { type: Number, required: true },
    basePriceCents: { type: Number, required: true },
    requiredSkillTags: { type: [String], default: [] },
  },
  { _id: false },
);

const encryptedSecretsSchema = new Schema<EncryptedSecretsEnvelope>(
  {
    iv: { type: String, required: true },
    authTag: { type: String, required: true },
    ciphertext: { type: String, required: true },
  },
  { _id: false },
);

const tenantSchema = new Schema<TenantAttrs>({
  businessName: { type: String, required: true },
  verticalType: { type: String, enum: VERTICAL_TYPES, required: true },
  timezone: { type: String, required: true },
  currency: { type: String, required: true, default: "USD" },
  isActive: { type: Boolean, required: true, default: true },
  serviceArea: { type: serviceAreaSchema, required: true },
  workingHours: { type: [workingHoursSchema], default: [] },
  serviceCatalog: { type: [serviceCatalogItemSchema], default: [] },
  agentPromptOverrides: { type: Schema.Types.Mixed, default: {} },
  maxProviderDailyCapacity: { type: Number, required: true, default: 8 },
  encryptedCredentials: { type: encryptedSecretsSchema, required: true },
});

applyBaseSchemaConventions(tenantSchema);

export const TenantModel = getOrCreateModel<TenantAttrs>("Tenant", tenantSchema);
