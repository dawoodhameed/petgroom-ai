/**
 * startOutboundCall — the only package allowed to call the Vapi API.
 */
import { z } from "zod";
import { ExternalServiceError } from "@petgroom/shared";
import { defineTool, type ToolContext } from "@petgroom/agent-core";

const VAPI_API_BASE = "https://api.vapi.ai";

async function callVapi<T>(ctx: ToolContext, path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`${VAPI_API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${ctx.tenant.credentials.vapi.apiKey}`,
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new ExternalServiceError("vapi", `HTTP ${res.status}: ${body}`, { retryable: res.status >= 500 });
  }
  return res.json() as Promise<T>;
}

export const startOutboundCallTool = defineTool({
  name: "startOutboundCall",
  description:
    "Places an outbound voice call via Vapi to the given phone number, using the tenant's configured " +
    "assistant and phone number. `variableValues` are substituted into the assistant's first message and " +
    "system prompt template (e.g. {{customerName}}); `metadata` is echoed back on every webhook event for " +
    "this call, so the caller should include enough to correlate the call to a booking (tenantId, bookingId).",
  inputSchema: {
    customerPhone: z.string(),
    variableValues: z.record(z.string(), z.string()),
    metadata: z.record(z.string(), z.string()),
  },
  handler: async (args, ctx) => {
    const { phoneNumberId, assistantId } = ctx.tenant.credentials.vapi;
    const result = await callVapi<{ id: string }>(ctx, "/call", {
      method: "POST",
      body: JSON.stringify({
        assistantId,
        phoneNumberId,
        customer: { number: args.customerPhone },
        assistantOverrides: { variableValues: args.variableValues },
        metadata: args.metadata,
      }),
    });
    return { vapiCallId: result.id };
  },
});

export const vapiTools = [startOutboundCallTool];
