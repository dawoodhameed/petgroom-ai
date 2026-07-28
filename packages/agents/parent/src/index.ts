/**
 * Orchestrates the other agents by composing their structured outputs into the next workflow step. Never performs business logic itself.
 *
 * M1 scaffold only — AgentDefinition (input/output schemas, tools, prompt)
 * lands in M2/M3 once this agent's tool packages are implemented.
 */
export const AGENT_PACKAGE_NAME = "parent" as const;
