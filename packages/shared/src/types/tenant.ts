import { z } from "zod";

/**
 * The platform is vertical-agnostic. New businesses (dental clinic, salon,
 * HVAC, plumbing, cleaning, ...) are onboarded by adding a string here and
 * writing a tenant config + prompt overrides — never by branching agent code.
 */
export const VERTICAL_TYPES = [
  "mobile-dog-grooming",
  "dental-clinic",
  "salon",
  "hvac",
  "plumbing",
  "electrical",
  "cleaning",
] as const;
export type VerticalType = (typeof VERTICAL_TYPES)[number];

export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const workingHoursSchema = z.object({
  day: z.enum(WEEKDAYS),
  isOpen: z.boolean(),
  /** 24h "HH:mm", tenant-local time (see TenantConfig.timezone) */
  opensAt: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  closesAt: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});
export type WorkingHours = z.infer<typeof workingHoursSchema>;

/**
 * Generic service-area definition. Most mobile-service verticals (grooming,
 * cleaning, HVAC) work with a radius from a base address; salons/clinics with
 * a fixed location can set radiusKm: 0 and rely on a single serviceable point.
 */
export const serviceAreaSchema = z.object({
  baseAddress: z.string(),
  baseLat: z.number(),
  baseLng: z.number(),
  radiusKm: z.number().positive(),
  /** Optional allow-list of postal codes; if set, radius AND postal code must both pass */
  postalCodes: z.array(z.string()).optional(),
});
export type ServiceArea = z.infer<typeof serviceAreaSchema>;

/**
 * requiredSkillTags generalizes "pet type skill matching" from the grooming
 * spec into vertical-agnostic skill-tag matching: a provider (groomer,
 * hygienist, technician, ...) qualifies for a service only if their
 * skillTags is a superset of the service's requiredSkillTags.
 */
export const serviceCatalogItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  durationMinutes: z.number().int().positive(),
  basePriceCents: z.number().int().nonnegative(),
  requiredSkillTags: z.array(z.string()).default([]),
});
export type ServiceCatalogItem = z.infer<typeof serviceCatalogItemSchema>;

/** Per-agent free-text additions appended to that agent's base system prompt. */
export const agentPromptOverridesSchema = z
  .object({
    parent: z.string().optional(),
    customer: z.string().optional(),
    crm: z.string().optional(),
    voice: z.string().optional(),
    scheduling: z.string().optional(),
    booking: z.string().optional(),
    payment: z.string().optional(),
    notification: z.string().optional(),
  })
  .partial();
export type AgentPromptOverrides = z.infer<typeof agentPromptOverridesSchema>;

/**
 * Decrypted, request-scoped view of a tenant's third-party credentials.
 * Never persisted or logged in this shape — see
 * packages/tools/database TenantModel for the encrypted-at-rest form and
 * packages/tools/database/src/crypto/tenantSecrets.ts for the decrypt step.
 * Only `stripe` is optional: absence is the documented trigger for the
 * Payment Agent's dummy-payment-link fallback, not a runtime mock.
 */
export interface TenantIntegrationCredentials {
  hubspot: {
    accessToken: string;
  };
  googleCalendar: {
    clientId: string;
    clientSecret: string;
    refreshToken: string;
    calendarId: string;
  };
  googleMaps?: {
    /** Falls back to the platform-level GOOGLE_MAPS_API_KEY when unset */
    apiKey?: string;
  };
  vapi: {
    apiKey: string;
    phoneNumberId: string;
    assistantId: string;
  };
  stripe?: {
    secretKey: string;
    webhookSecret: string;
  };
  twilio: {
    accountSid: string;
    authToken: string;
    fromNumber: string;
  };
  resend: {
    apiKey: string;
    fromEmail: string;
  };
}

export interface TenantContext {
  tenantId: string;
  businessName: string;
  verticalType: VerticalType;
  /** IANA timezone, e.g. "America/New_York" */
  timezone: string;
  currency: string;
  isActive: boolean;
  serviceArea: ServiceArea;
  workingHours: WorkingHours[];
  serviceCatalog: ServiceCatalogItem[];
  agentPromptOverrides: AgentPromptOverrides;
  /** Max daily appointments per provider, used by the Scheduling Agent's ranking engine */
  maxProviderDailyCapacity: number;
  credentials: TenantIntegrationCredentials;
}
