/**
 * Owns customer conversations via Vapi only. Never books appointments, touches the database, Google Calendar, HubSpot, or creates payments directly.
 *
 * M1 scaffold only — AgentDefinition (input/output schemas, tools, prompt)
 * lands in M2/M3 once this agent's tool packages are implemented.
 */
export const AGENT_PACKAGE_NAME = "voice" as const;
