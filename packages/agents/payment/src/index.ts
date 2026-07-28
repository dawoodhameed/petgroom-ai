/**
 * Generates a Stripe payment link, falling back to a dummy payment link when the tenant has no Stripe credentials configured.
 *
 * M1 scaffold only — AgentDefinition (input/output schemas, tools, prompt)
 * lands in M2/M3 once this agent's tool packages are implemented.
 */
export const AGENT_PACKAGE_NAME = "payment" as const;
