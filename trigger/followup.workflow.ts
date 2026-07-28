import { schemaTask, logger } from "@trigger.dev/sdk";
import { z } from "zod";
import { IdempotencyConflictError, loadPlatformConfig } from "@petgroom/shared";
import { TenantRepository, BookingRepository, CustomerRepository, WorkflowRunRepository } from "@petgroom/db";
import { runNotificationAgent } from "@petgroom/agent-notification";
import { unwrapAgentResult } from "./src/agentSteps.js";
import { idempotencyKeyFrom } from "./src/idempotency.js";

const config = loadPlatformConfig();
const tenantRepository = new TenantRepository(config.TENANT_SECRETS_ENCRYPTION_KEY);
const bookingRepository = new BookingRepository();
const customerRepository = new CustomerRepository();
const workflowRunRepository = new WorkflowRunRepository();

export const followupPayloadSchema = z.object({
  tenantId: z.string(),
  bookingId: z.string(),
});

/**
 * Triggered by booking.workflow.ts with a `delay` computed from the
 * confirmed appointment's scheduledEnd (a couple hours after service
 * completion) — sends the post-appointment follow-up. Nothing in this pass
 * transitions a booking to "completed" (that needs an ops/groomer action
 * this codebase doesn't model yet), so by the time this fires — after
 * scheduledEnd has already passed — "scheduled" is treated as done; only
 * cancelled/no-show bookings are skipped.
 */
export const followupWorkflow = schemaTask({
  id: "followup-workflow",
  schema: followupPayloadSchema,
  retry: { maxAttempts: 3 },
  run: async (payload, { ctx }) => {
    try {
      await workflowRunRepository.start({
        tenantId: payload.tenantId,
        workflowName: "followup-workflow",
        triggerRunId: ctx.run.id,
        bookingId: payload.bookingId,
        idempotencyKey: idempotencyKeyFrom(["followup-workflow", payload.tenantId, payload.bookingId]),
      });
    } catch (err) {
      if (err instanceof IdempotencyConflictError) {
        logger.info("Follow-up already sent for this booking — skipping duplicate trigger", {
          bookingId: payload.bookingId,
        });
        return { sent: false as const };
      }
      throw err;
    }

    const tenant = await tenantRepository.getTenantContext(payload.tenantId);
    const booking = await bookingRepository.findById(tenant.tenantId, payload.bookingId);

    if (!booking || booking.status === "cancelled" || booking.status === "no_show") {
      logger.info("Skipping follow-up — booking was cancelled or a no-show", { bookingId: payload.bookingId });
      await workflowRunRepository.complete(ctx.run.id);
      return { sent: false as const };
    }

    const customer = await customerRepository.findById(tenant.tenantId, booking.customerId);
    if (!customer) throw new Error(`Customer ${booking.customerId} not found for booking ${booking.id}`);

    const catalogItem = tenant.serviceCatalog.find((item) => item.id === booking.serviceCatalogItemId);

    unwrapAgentResult(
      "notification",
      await runNotificationAgent(
        {
          bookingId: booking.id,
          customerId: booking.customerId,
          recipientEmail: customer.email,
          recipientName: customer.name,
          type: "followup",
          context: {
            businessName: tenant.businessName,
            serviceName: catalogItem?.name ?? booking.serviceCatalogItemId,
          },
        },
        tenant,
        ctx.run.id,
        ctx.run.id,
      ),
    );

    await workflowRunRepository.complete(ctx.run.id);
    return { sent: true as const };
  },
});
