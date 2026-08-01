import { schemaTask, wait, logger } from "@trigger.dev/sdk";
import { z } from "zod";
import { loadPlatformConfig, IdempotencyConflictError } from "@petgroom/shared";
import { TenantRepository, WorkflowRunRepository } from "@petgroom/db";
import { startOutboundCallTool } from "@petgroom/tool-vapi";

const config = loadPlatformConfig();
const tenantRepository = new TenantRepository(config.TENANT_SECRETS_ENCRYPTION_KEY);
const workflowRunRepository = new WorkflowRunRepository();

export const outboundCallPayloadSchema = z.object({
  tenantId: z.string(),
  bookingId: z.string(),
  customerId: z.string(),
  customerName: z.string(),
  customerPhone: z.string(),
  serviceName: z.string(),
  requestedDate: z.string(),
  requestedTime: z.string(),
});

/** What POST /api/v1/bookings/:bookingId/confirm — or the Vapi webhook's confirm_booking tool call — completes the waitpoint token with. */
export const outboundCallResultSchema = z.object({
  confirmed: z.boolean(),
});
export type OutboundCallResult = z.infer<typeof outboundCallResultSchema>;

/**
 * Places a real Vapi voice call to confirm the booking, then PAUSES the run on a Trigger.dev
 * waitpoint token until either the call's assistant reports a decision (via the confirm_booking
 * tool call → apps/api/src/routes/vapi.routes.ts → wait.completeToken) or an ops/manual override
 * hits the same waitpoint through `POST /api/v1/bookings/:bookingId/confirm`.
 */
export const outboundCallWorkflow = schemaTask({
  id: "outbound-call-workflow",
  schema: outboundCallPayloadSchema,
  retry: { maxAttempts: 1 },
  run: async (payload, { ctx }) => {
    // This task's own WorkflowRun row — markWaiting below updates it by triggerRunId, so it
    // must exist first. (Distinct from the parent booking-workflow's row, which start() records
    // separately with its own triggerRunId.)
    try {
      await workflowRunRepository.start({
        tenantId: payload.tenantId,
        workflowName: "outbound-call-workflow",
        triggerRunId: ctx.run.id,
        bookingId: payload.bookingId,
        idempotencyKey: ctx.run.id,
      });
    } catch (err) {
      if (!(err instanceof IdempotencyConflictError)) throw err;
    }

    const token = await wait.createToken({ timeout: "24h" });
    await workflowRunRepository.markWaiting(ctx.run.id, token.id, "awaiting_confirmation");

    const tenant = await tenantRepository.getTenantContext(payload.tenantId);
    const call = await startOutboundCallTool.handler(
      {
        customerPhone: payload.customerPhone,
        metadata: { tenantId: payload.tenantId, bookingId: payload.bookingId },
        variableValues: {
          customerName: payload.customerName,
          businessName: tenant.businessName,
          serviceName: payload.serviceName,
          requestedDate: payload.requestedDate,
          requestedTime: payload.requestedTime,
        },
      },
      { tenant, runId: ctx.run.id, traceId: ctx.run.id },
    );
    logger.info("Outbound confirmation call placed", { bookingId: payload.bookingId, vapiCallId: call.vapiCallId });

    const result = await wait.forToken<OutboundCallResult>(token);
    if (!result.ok) {
      throw new Error(`Timed out waiting for confirmation on booking ${payload.bookingId}`);
    }

    return result.output;
  },
});
