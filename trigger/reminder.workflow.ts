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

export const reminderPayloadSchema = z.object({
  tenantId: z.string(),
  bookingId: z.string(),
});

/**
 * Triggered by booking.workflow.ts with a `delay` computed from the
 * confirmed appointment's scheduledStart (e.g. `{ delay: reminderTime }`
 * where reminderTime is scheduledStart minus the tenant's reminder lead
 * time). Skips quietly if the booking was cancelled between scheduling and
 * now — this is not an error, just a stale reminder.
 */
export const reminderWorkflow = schemaTask({
  id: "reminder-workflow",
  schema: reminderPayloadSchema,
  retry: { maxAttempts: 3 },
  run: async (payload, { ctx }) => {
    try {
      await workflowRunRepository.start({
        tenantId: payload.tenantId,
        workflowName: "reminder-workflow",
        triggerRunId: ctx.run.id,
        bookingId: payload.bookingId,
        idempotencyKey: idempotencyKeyFrom(["reminder-workflow", payload.tenantId, payload.bookingId]),
      });
    } catch (err) {
      if (err instanceof IdempotencyConflictError) {
        logger.info("Reminder already sent for this booking — skipping duplicate trigger", {
          bookingId: payload.bookingId,
        });
        return { sent: false as const };
      }
      throw err;
    }

    const tenant = await tenantRepository.getTenantContext(payload.tenantId);
    const booking = await bookingRepository.findById(tenant.tenantId, payload.bookingId);

    if (!booking || booking.status === "cancelled" || booking.status === "no_show") {
      logger.info("Skipping reminder — booking no longer active", { bookingId: payload.bookingId });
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
          type: "reminder",
          context: {
            businessName: tenant.businessName,
            serviceName: catalogItem?.name ?? booking.serviceCatalogItemId,
            scheduledStart: booking.scheduledStart ?? "",
            scheduledEnd: booking.scheduledEnd ?? "",
            address: booking.address.raw,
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
