import { z } from "zod";
import { defineAgent, invokeAgent, type AgentTool } from "@petgroom/agent-core";
import type { AgentResult, TenantContext } from "@petgroom/shared";
import { createCalendarEventTool } from "@petgroom/tool-calendar";
import { createBookingTool, updateBookingTool, cancelBookingTool } from "@petgroom/tool-booking";

const addressSchema = z.object({
  raw: z.string(),
  line1: z.string().optional(),
  city: z.string().optional(),
  region: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

/**
 * One agent, two call shapes — matches the spec's single Booking Agent
 * folder while covering both of its responsibilities (create the record;
 * later, once Scheduling has run, assign the provider/slot and book the
 * calendar event). Fields for the shape you're not using are simply
 * omitted; `action` tells the agent which of its two jobs this call is.
 * Flattened-optional rather than a Zod discriminated union: keeps the
 * JSON-schema the SDK's structured-output enforcement sees simple and
 * uniform, which is the pattern already verified working in the other
 * agents in this codebase.
 */
const inputSchema = z.object({
  action: z.enum(["create", "schedule", "cancel"]),

  // action: "create"
  customerId: z.string().optional(),
  petIds: z.array(z.string()).optional(),
  serviceCatalogItemId: z.string().optional(),
  requestedDate: z.string().optional(),
  requestedTimeWindow: z.string().optional(),
  address: addressSchema.optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),

  // action: "schedule"
  bookingId: z.string().optional(),
  providerId: z.string().optional(),
  scheduledStartIso: z.string().optional(),
  scheduledEndIso: z.string().optional(),
  confidenceScore: z.number().min(0).max(1).optional(),
  calendarId: z.string().optional(),
  timeZone: z.string().optional(),
  eventSummary: z.string().optional(),
});
export type BookingAgentInput = z.infer<typeof inputSchema>;

const outputSchema = z.object({
  bookingId: z.string().optional(),
  status: z.string().optional(),
  isDuplicate: z.boolean().optional(),
  googleCalendarEventId: z.string().optional(),
  cancelled: z.boolean().optional(),
});
export type BookingAgentOutput = z.infer<typeof outputSchema>;

export const bookingAgentDefinition = defineAgent({
  name: "booking",
  responsibility:
    "Own the booking record's lifecycle in MongoDB and the corresponding Google Calendar event. The only " +
    "agent allowed to create/update/cancel a booking or a calendar event.",
  basePrompt: `You handle exactly one of three actions per call, given as the "action" input field.

If action is "create":
- Call createBooking with customerId, petIds, serviceCatalogItemId, requestedDate, requestedTimeWindow,
  address, notes, and idempotencyKey exactly as given.
- Return { bookingId, status, isDuplicate } from the tool's result.
- Do NOT call any calendar tool for this action — no provider or schedule is known yet.

If action is "schedule":
- Call createCalendarEvent with the given calendarId, an eventSummary-based summary, startIso/endIso
  from scheduledStartIso/scheduledEndIso, and timeZone.
- Call updateBooking with the bookingId, providerId, scheduledStartIso, scheduledEndIso, and
  confidenceScore you were given, so the booking record reflects the confirmed schedule.
- Return { bookingId, googleCalendarEventId } from the tools' results.
- Do NOT call createBooking for this action — the record already exists.

If action is "cancel":
- Call cancelBooking with the given bookingId.
- Return { bookingId, cancelled: true }.
- There is no calendar event to cancel yet at this point in the flow (cancellation before a provider
  was ever assigned) — do not call any calendar tool.

Only ever touch the booking/calendar identified by the ids you were given. Never guess an id.`,
  inputSchema,
  outputSchema,
  // Overridden per-call in runBookingAgent() below — every action gets only the tools its
  // step of the prompt actually names. Never used as-is; kept non-empty so the definition
  // isn't misleading about what this agent can do in general.
  tools: [createBookingTool, createCalendarEventTool, updateBookingTool, cancelBookingTool],
  maxTurns: 10,
});

/**
 * The prompt tells the model which tool(s) each action may call, but a prompt is a request,
 * not a constraint — nothing stops the model from calling a tool it was told not to. This
 * silently created orphaned Google Calendar events in practice: the "create" action's LLM
 * call had createCalendarEvent available (from the agent's full tool list) and occasionally
 * called it before any provider/schedule existed, well before the "schedule" action was ever
 * reached. Restricting the actual MCP tool list per action closes that off at the source
 * instead of relying on the model reading the prompt correctly.
 */
const TOOLS_BY_ACTION: Record<BookingAgentInput["action"], AgentTool<any, any>[]> = {
  create: [createBookingTool],
  schedule: [createCalendarEventTool, updateBookingTool],
  cancel: [cancelBookingTool],
};

export async function runBookingAgent(
  input: BookingAgentInput,
  tenant: TenantContext,
  runId: string,
  traceId: string,
): Promise<AgentResult<BookingAgentOutput>> {
  const def = { ...bookingAgentDefinition, tools: TOOLS_BY_ACTION[input.action] };
  return invokeAgent(def, { input, tenant, runId, traceId });
}
