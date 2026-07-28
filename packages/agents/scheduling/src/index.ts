import { z } from "zod";
import { defineAgent, invokeAgent } from "@petgroom/agent-core";
import type { AgentResult, TenantContext } from "@petgroom/shared";
import { groomersTools } from "@petgroom/tool-groomers";

const inputSchema = z.object({
  serviceLat: z.number(),
  serviceLng: z.number(),
  requiredSkillTags: z.array(z.string()).default([]),
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  serviceDurationMinutes: z.number().int().positive(),
});
export type SchedulingAgentInput = z.infer<typeof inputSchema>;

const outputSchema = z.object({
  candidatesConsidered: z.number().int().nonnegative(),
  bestProviderId: z.string().optional(),
  recommendedSlotStart: z.string().optional(),
  recommendedSlotEnd: z.string().optional(),
  confidenceScore: z.number().min(0).max(1),
});
export type SchedulingAgentOutput = z.infer<typeof outputSchema>;

export const schedulingAgentDefinition = defineAgent({
  name: "scheduling",
  responsibility:
    "Own all scheduling decisions via the deterministic ranking engine (packages/tools/groomers) — " +
    "working hours, daily capacity, service area, skill match, and real Google Calendar availability. " +
    "Travel-time and workload-based ranking are disabled for now; assignment is availability-only. " +
    "Never pick a provider from reasoning alone.",
  basePrompt: `Find and select the best available provider for one service request.

Steps:
1. Call findAvailableGroomers with the service location and requiredSkillTags to get a candidate list.
2. If there are no candidates, return candidatesConsidered: 0, confidenceScore: 0, and omit the other
   optional fields — that is a legitimate "no eligible provider" outcome, not an error to work around.
3. Otherwise call rankGroomers with every candidate's providerId, the service location, requestedDate,
   and serviceDurationMinutes.
4. Report rankGroomers' own top result (bestProviderId, recommendedSlot, confidenceScore) EXACTLY as
   returned. You do not re-rank, override, or second-guess the engine's choice — it already accounts
   for working hours, daily capacity, and calendar availability deterministically (travel-time and
   workload scoring are disabled for now, so it simply returns the first available candidate).`,
  inputSchema,
  outputSchema,
  tools: groomersTools,
  maxTurns: 8,
});

export async function runSchedulingAgent(
  input: SchedulingAgentInput,
  tenant: TenantContext,
  runId: string,
  traceId: string,
): Promise<AgentResult<SchedulingAgentOutput>> {
  return invokeAgent(schedulingAgentDefinition, { input, tenant, runId, traceId });
}
