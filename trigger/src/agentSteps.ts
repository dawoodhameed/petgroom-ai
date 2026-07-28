import type { AgentResult } from "@petgroom/shared";

/**
 * This platform's spec includes a Vapi voice call (Voice Agent) and a Stripe
 * payment link (Payment Agent) as part of the full booking flow. For this
 * pass, both are deliberately out of the ACTIVE workflow: confirmation is a
 * plain REST callback instead of a voice call (see outbound-call.workflow.ts
 * and POST /api/v1/bookings/:bookingId/confirm), and there is no payment
 * step at all. `packages/agents/voice`, `packages/agents/payment`,
 * `packages/tools/vapi`, and `packages/tools/payment` remain the M1-era
 * stubs — real implementations are future work, not a gap in this pass.
 *
 * Customer/CRM/Scheduling/Booking/Notification all use real `invokeAgent()`
 * calls now — see @petgroom/agent-{customer,crm,scheduling,booking,notification}.
 */

/** Throws a descriptive error if an agent invocation failed, otherwise returns its data. */
export function unwrapAgentResult<T>(agentName: string, result: AgentResult<T>): T {
  if (!result.ok) {
    throw new Error(`${agentName} agent failed (${result.error.code}): ${result.error.message}`);
  }
  return result.data;
}
