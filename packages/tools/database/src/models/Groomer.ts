import { Schema, type HydratedDocument } from "mongoose";
import { WEEKDAYS, type Weekday } from "@petgroom/shared";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export interface ProviderWorkingHoursSubdoc {
  day: Weekday;
  isOpen: boolean;
  opensAt?: string;
  closesAt?: string;
}

/**
 * "Groomer" is the grooming-vertical name for the generic service Provider
 * entity — the collection is named `groomers` per the spec, but every field
 * here (skillTags, homeBase, serviceAreaRadiusKm, maxDailyCapacity) is
 * vertical-agnostic so other verticals reuse this exact schema.
 */
export interface GroomerAttrs extends TenantScoped {
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  skillTags: string[];
  homeBaseLat: number;
  homeBaseLng: number;
  serviceAreaRadiusKm: number;
  workingHours: ProviderWorkingHoursSubdoc[];
  maxDailyCapacity: number;
  googleCalendarId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type GroomerDoc = HydratedDocument<GroomerAttrs>;

const workingHoursSchema = new Schema<ProviderWorkingHoursSubdoc>(
  {
    day: { type: String, enum: WEEKDAYS, required: true },
    isOpen: { type: Boolean, required: true },
    opensAt: { type: String },
    closesAt: { type: String },
  },
  { _id: false },
);

const groomerSchema = new Schema<GroomerAttrs>({
  ...tenantScopedSchemaFields,
  name: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  isActive: { type: Boolean, required: true, default: true, index: true },
  skillTags: { type: [String], default: [] },
  homeBaseLat: { type: Number, required: true },
  homeBaseLng: { type: Number, required: true },
  serviceAreaRadiusKm: { type: Number, required: true },
  workingHours: { type: [workingHoursSchema], default: [] },
  maxDailyCapacity: { type: Number, required: true, default: 8 },
  googleCalendarId: { type: String },
});

applyBaseSchemaConventions(groomerSchema);

export const GroomerModel = getOrCreateModel<GroomerAttrs>("Groomer", groomerSchema);
