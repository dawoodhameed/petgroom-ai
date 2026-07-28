import { schemaTask, wait, logger } from "@trigger.dev/sdk";
import { z } from "zod";
import { WorkflowRunRepository } from "@petgroom/db";

const workflowRunRepository = new WorkflowRunRepository();

export const outboundCallPayloadSchema = z.object({
  tenantId: z.string(),
  bookingId: z.string(),
  customerId: z.string(),
});

/** What POST /api/v1/bookings/:bookingId/confirm completes the waitpoint token with. */
export const outboundCallResultSchema = z.object({
  confirmed: z.boolean(),
});
export type OutboundCallResult = z.infer<typeof outboundCallResultSchema>;

/**
 * Simplified confirmation step: PAUSES the run on a Trigger.dev waitpoint
 * token until a customer/ops confirms the booking via a plain REST call —
 * `POST /api/v1/bookings/:bookingId/confirm` in apps/api, which looks this
 * run up by bookingId (WorkflowRunRepository.findWaitingByBookingId) and
 * calls `wait.completeToken()`. No Vapi, no AI phone call: this is
 * intentionally the simple version of the spec's voice-confirmation step.
 */
export const outboundCallWorkflow = schemaTask({
  id: "outbound-call-workflow",
  schema: outboundCallPayloadSchema,
  retry: { maxAttempts: 1 },
  run: async (payload, { ctx }) => {
    const token = await wait.createToken({ timeout: "24h" });
    await workflowRunRepository.markWaiting(ctx.run.id, token.id, "awaiting_confirmation");

    logger.info("Waiting for booking confirmation", { bookingId: payload.bookingId, tokenId: token.id });

    const result = await wait.forToken<OutboundCallResult>(token);
    if (!result.ok) {
      throw new Error(`Timed out waiting for confirmation on booking ${payload.bookingId}`);
    }

    return result.output;
  },
});
