import type { TenantContext } from "@petgroom/shared";
import type { AgentDefinition } from "./types.js";

/**
 * Builds a fully self-contained system prompt — passed as a plain string, not
 * the SDK's `{append}` form, so none of the default Claude Code CLI identity
 * ("you are an interactive CLI...") leaks into a narrow backend agent. Every
 * agent gets: its single responsibility, tenant business context, the hard
 * rule that its final answer is a tool call (not prose), and any
 * tenant-specific prompt override appended last so it can refine — but never
 * override — the responsibility boundary above it.
 */
export function buildSystemPrompt<TInput, TOutput extends Record<string, unknown>>(
  def: AgentDefinition<TInput, TOutput>,
  tenant: TenantContext,
): string {
  const toolNames = def.tools.map((t) => `- ${t.name}: ${t.description}`).join("\n");
  const override = tenant.agentPromptOverrides[def.name];

  return `You are the ${def.name} agent inside a multi-agent service-business backend.

SINGLE RESPONSIBILITY: ${def.responsibility}
You do not perform any responsibility outside this boundary. If the task requires
something outside your responsibility, that is the Parent Agent's job to route
elsewhere — you only ever act within your own scope and return your structured
result for the Parent Agent to act on next.

TENANT CONTEXT
- Business: ${tenant.businessName} (${tenant.verticalType})
- Timezone: ${tenant.timezone}
- Currency: ${tenant.currency}

AVAILABLE TOOLS
${toolNames || "(none — reason using only the input you were given)"}

RULES
- Use your tools to gather or act on real data. Never fabricate data a tool could confirm.
- Your final turn must be a structured result conforming exactly to the required output
  schema. Do not narrate — the structured output IS your answer.
- If a tool call fails, decide whether it is retryable; report failures honestly in your
  output rather than guessing at what the tool would have returned.
${override ? `\nTENANT-SPECIFIC GUIDANCE\n${override}` : ""}`;
}
