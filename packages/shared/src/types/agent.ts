export const AGENT_NAMES = [
  "parent",
  "customer",
  "crm",
  "voice",
  "scheduling",
  "booking",
  "payment",
  "notification",
] as const;
export type AgentName = (typeof AGENT_NAMES)[number];

export interface AgentInvocationMeta {
  agentName: AgentName;
  tenantId: string;
  /** Correlates one agent call to its parent Trigger.dev run and OTel trace */
  traceId: string;
  runId: string;
  startedAt: string;
  finishedAt: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Number of internal tool-use turns the agent took before submitting its result */
  turns: number;
}

export interface AgentError {
  code:
    | "VALIDATION_FAILED"
    | "TOOL_EXECUTION_FAILED"
    | "OUTPUT_SCHEMA_MISMATCH"
    | "MAX_TURNS_EXCEEDED"
    | "UPSTREAM_SERVICE_ERROR"
    | "UNKNOWN";
  message: string;
  retryable: boolean;
  cause?: unknown;
}

/**
 * Every agent invocation resolves to one of these — never free text. Agents
 * only ever exchange this envelope with each other and with the Parent Agent.
 */
export type AgentResult<T> =
  | { ok: true; data: T; meta: AgentInvocationMeta }
  | { ok: false; error: AgentError; meta: AgentInvocationMeta };
