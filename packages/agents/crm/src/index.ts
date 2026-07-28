import { z } from "zod";
import { defineAgent, invokeAgent } from "@petgroom/agent-core";
import type { AgentResult, TenantContext } from "@petgroom/shared";
import { hubspotTools } from "@petgroom/tool-hubspot";
import { upsertCustomerRecordTool, getPreviousBookingsTool } from "./tools.js";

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

const inputSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email(),
  address: addressSchema,
  notes: z.string().optional(),
});
export type CrmAgentInput = z.infer<typeof inputSchema>;

const outputSchema = z.object({
  customerId: z.string(),
  hubspotContactId: z.string(),
  isNewCustomer: z.boolean(),
  previousBookingsCount: z.number().int().nonnegative(),
  customerNotes: z.string().optional(),
});
export type CrmAgentOutput = z.infer<typeof outputSchema>;

export const crmAgentDefinition = defineAgent({
  name: "crm",
  responsibility:
    "Own all HubSpot interaction (search/create/update contacts) and store the resulting contact id " +
    "against this tenant's Customer record in MongoDB. The only agent allowed to call HubSpot.",
  basePrompt: `Sync one customer's contact record between HubSpot and MongoDB, then attach their booking history.

Steps:
1. Call searchHubSpotContact with the phone and email you were given.
2. If found, call updateHubSpotContact with any changed properties (name split into firstname/lastname,
   phone, address) using the existing contactId. If not found, call createHubSpotContact.
3. Call upsertCustomerRecord with the (possibly updated) contact details and the resulting hubspotContactId
   — this writes/updates the MongoDB Customer document and is the only step allowed to do so.
4. Call getPreviousBookings with the customerId from step 3 to report previousBookingsCount.
5. If the input included notes, echo them back as customerNotes verbatim — do not invent notes that
   weren't provided.

Never call any tool outside this list. Never skip the MongoDB write in step 3, even if the HubSpot
contact already existed — that is how the platform learns the mapping between the two systems.`,
  inputSchema,
  outputSchema,
  tools: [...hubspotTools, upsertCustomerRecordTool, getPreviousBookingsTool],
  maxTurns: 10,
});

export async function runCrmAgent(
  input: CrmAgentInput,
  tenant: TenantContext,
  runId: string,
  traceId: string,
): Promise<AgentResult<CrmAgentOutput>> {
  return invokeAgent(crmAgentDefinition, { input, tenant, runId, traceId });
}
