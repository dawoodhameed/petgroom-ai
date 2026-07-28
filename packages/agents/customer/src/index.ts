import { z } from "zod";
import { defineAgent, invokeAgent } from "@petgroom/agent-core";
import type { AgentResult, TenantContext } from "@petgroom/shared";
import { geocodeAddressTool } from "@petgroom/tool-maps";
import { checkDuplicateCustomerTool, normalizePhoneTool } from "./tools.js";

const inputSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email(),
  address: z.string().min(1),
  notes: z.string().optional(),
});
export type CustomerAgentInput = z.infer<typeof inputSchema>;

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

const outputSchema = z.object({
  normalizedPhone: z.string(),
  normalizedEmail: z.string(),
  normalizedAddress: addressSchema,
  isDuplicateCustomer: z.boolean(),
  duplicateCustomerId: z.string().optional(),
});
export type CustomerAgentOutput = z.infer<typeof outputSchema>;

export const customerAgentDefinition = defineAgent({
  name: "customer",
  responsibility:
    "Validate and normalize a booking form's customer contact details (phone, email, address) and detect " +
    "duplicate customers. Never call HubSpot — hand normalized data to the CRM Agent for that.",
  basePrompt: `Process one booking form submission for this customer.

Steps:
1. Call normalizePhone on the phone number. If it comes back invalid, still produce your best-effort
   normalizedPhone (trimmed, digits preserved) but note the issue is not blocking — booking can proceed
   with a human following up on the phone number later.
2. Call geocodeAddress on the address to resolve city/region/postalCode/country/lat/lng. If geocoding
   fails, fall back to normalizedAddress = { raw: <the original address string> } with the other fields
   omitted — never fabricate a city, region, or coordinates you don't have.
3. Call checkDuplicateCustomer with the normalized phone and the email (lowercased, trimmed) to determine
   isDuplicateCustomer and, if true, duplicateCustomerId.
4. Lowercase and trim the email for normalizedEmail.

Return the structured result — do not decide whether to create or update a HubSpot/database record
yourself, that is the CRM Agent's responsibility.`,
  inputSchema,
  outputSchema,
  tools: [checkDuplicateCustomerTool, normalizePhoneTool, geocodeAddressTool],
  maxTurns: 8,
});

export async function runCustomerAgent(
  input: CustomerAgentInput,
  tenant: TenantContext,
  runId: string,
  traceId: string,
): Promise<AgentResult<CustomerAgentOutput>> {
  return invokeAgent(customerAgentDefinition, { input, tenant, runId, traceId });
}
