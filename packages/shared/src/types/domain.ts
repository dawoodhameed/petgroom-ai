/**
 * Plain-object DTOs shared between agents, tools, and the REST layer.
 * Agents and controllers depend only on these — never on Mongoose Documents
 * directly — so the persistence layer (packages/tools/database) can change
 * without rippling through business logic (Repository Pattern boundary).
 */

export type BookingStatus =
  | "pending_confirmation" // form submitted, outbound call not yet completed
  | "confirmed" // customer confirmed on the call, groomer assigned
  | "scheduled" // calendar event + booking record created
  | "payment_pending"
  | "payment_completed"
  | "completed"
  | "cancelled"
  | "no_show";

export interface Address {
  raw: string;
  line1?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
  lat?: number;
  lng?: number;
}

export interface CustomerDTO {
  id: string;
  tenantId: string;
  name: string;
  /** E.164 */
  phone: string;
  email: string;
  address: Address;
  hubspotContactId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PetDTO {
  id: string;
  tenantId: string;
  customerId: string;
  name: string;
  type: string; // "dog", "cat", ... (vertical-specific, free text)
  breed?: string;
  size?: "small" | "medium" | "large" | "xlarge";
  notes?: string;
}

/** "Groomer" in the grooming vertical; the generic entity is a service Provider. */
export interface ProviderDTO {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  skillTags: string[];
  homeBaseLat: number;
  homeBaseLng: number;
  serviceAreaRadiusKm: number;
  workingHours: Array<{
    day: string;
    isOpen: boolean;
    opensAt?: string;
    closesAt?: string;
  }>;
  maxDailyCapacity: number;
  googleCalendarId?: string;
}

export interface BookingDTO {
  id: string;
  tenantId: string;
  customerId: string;
  petIds: string[];
  providerId?: string;
  serviceCatalogItemId: string;
  status: BookingStatus;
  requestedDate: string; // ISO date
  requestedTimeWindow: string; // e.g. "09:00-12:00" preference from the form
  scheduledStart?: string; // ISO datetime, once Scheduling/Booking Agent commit
  scheduledEnd?: string;
  address: Address;
  notes?: string;
  googleCalendarEventId?: string;
  paymentId?: string;
  confidenceScore?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CallDTO {
  id: string;
  tenantId: string;
  bookingId: string;
  customerId: string;
  vapiCallId: string;
  direction: "outbound" | "inbound";
  status: "queued" | "ringing" | "in-progress" | "completed" | "failed" | "no-answer";
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  recordingUrl?: string;
}

export interface ConversationDTO {
  id: string;
  tenantId: string;
  callId?: string;
  bookingId?: string;
  customerId: string;
  channel: "voice" | "sms" | "email";
  transcript: Array<{ role: "agent" | "customer"; text: string; at: string }>;
  summary?: string;
  extractedData?: Record<string, unknown>;
}

export interface PaymentDTO {
  id: string;
  tenantId: string;
  bookingId: string;
  customerId: string;
  amountCents: number;
  currency: string;
  provider: "stripe" | "dummy";
  status: "created" | "pending" | "paid" | "failed" | "cancelled";
  paymentLinkUrl: string;
  stripePaymentLinkId?: string;
  stripePaymentIntentId?: string;
}

export interface EmailLogDTO {
  id: string;
  tenantId: string;
  bookingId?: string;
  customerId: string;
  type: "confirmation" | "reminder" | "receipt" | "followup";
  to: string;
  subject: string;
  resendMessageId?: string;
  status: "sent" | "failed";
  error?: string;
}

export interface SmsLogDTO {
  id: string;
  tenantId: string;
  bookingId?: string;
  customerId: string;
  type: "confirmation" | "reminder" | "followup";
  to: string;
  body: string;
  twilioSid?: string;
  status: "sent" | "failed";
  error?: string;
}

export type WorkflowRunStatus = "running" | "waiting" | "completed" | "failed" | "cancelled";

export interface WorkflowRunDTO {
  id: string;
  tenantId: string;
  workflowName: string;
  triggerRunId: string;
  bookingId?: string;
  status: WorkflowRunStatus;
  idempotencyKey: string;
  waitpointToken?: string;
  lastStep?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface AuditLogDTO {
  id: string;
  tenantId: string;
  actor: string; // agent name, "system", or a user id
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}
