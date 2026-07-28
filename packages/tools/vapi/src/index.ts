/**
 * startOutboundCall and logConversation — the only package allowed to call the Vapi API.
 *
 * M1 scaffold only — real tool functions (AgentTool from @petgroom/agent-core)
 * land in M2/M3 once real credentials/clients are wired in.
 */
export const TOOL_PACKAGE_NAME = "vapi" as const;
