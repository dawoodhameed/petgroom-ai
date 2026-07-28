/**
 * createPaymentLink via Stripe, with a dummy-payment-link fallback when the tenant has no Stripe credentials.
 *
 * M1 scaffold only — real tool functions (AgentTool from @petgroom/agent-core)
 * land in M2/M3 once real credentials/clients are wired in.
 */
export const TOOL_PACKAGE_NAME = "payment" as const;
