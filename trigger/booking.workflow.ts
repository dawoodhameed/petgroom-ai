import { schemaTask, logger } from "@trigger.dev/sdk";
import { bookingFormSchema, IdempotencyConflictError, loadPlatformConfig } from "@petgroom/shared";
import { TenantRepository, BookingRepository, GroomerRepository, WorkflowRunRepository, AuditLogRepository } from "@petgroom/db";
import { runCustomerAgent } from "@petgroom/agent-customer";
import { runCrmAgent } from "@petgroom/agent-crm";
import { runSchedulingAgent } from "@petgroom/agent-scheduling";
import { runBookingAgent } from "@petgroom/agent-booking";
import { runNotificationAgent } from "@petgroom/agent-notification";
import { unwrapAgentResult } from "./src/agentSteps.js";
import { idempotencyKeyFrom } from "./src/idempotency.js";
import { outboundCallWorkflow } from "./outbound-call.workflow.js";
import { reminderWorkflow } from "./reminder.workflow.js";
import { followupWorkflow } from "./followup.workflow.js";

const REMINDER_LEAD_TIME_MS = 24 * 60 * 60 * 1000; // 24h before the appointment
const FOLLOWUP_DELAY_MS = 2 * 60 * 60 * 1000; // 2h after the appointment ends

const config = loadPlatformConfig();
const tenantRepository = new TenantRepository(config.TENANT_SECRETS_ENCRYPTION_KEY);
const bookingRepository = new BookingRepository();
const groomerRepository = new GroomerRepository();
const workflowRunRepository = new WorkflowRunRepository();
const auditLogRepository = new AuditLogRepository();

/**
 * The booking flow, simplified per product decision: form -> Customer Agent
 * -> CRM Agent -> Booking Agent (create pending record) -> a plain REST
 * confirmation callback (paused/resumed via a Trigger.dev waitpoint, see
 * outbound-call.workflow.ts — no Vapi/voice call) -> Scheduling Agent ->
 * Booking Agent (schedule + Calendar) -> Notification Agent (confirmation
 * email) -> reminder/followup workflows scheduled with `delay`.
 *
 * No payment step in this pass — see ./src/agentSteps.ts for why Voice and
 * Payment are intentionally not part of the active flow.
 */
export const bookingWorkflow = schemaTask({
  id: "booking-workflow",
  schema: bookingFormSchema,
  retry: { maxAttempts: 3 },
  run: async (form, { ctx }) => {
    const idempotencyKey = idempotencyKeyFrom([
      form.tenantId,
      form.phone,
      form.email,
      form.preferredDate,
      form.preferredTime,
      form.packageId,
    ]);

    try {
      await workflowRunRepository.start({
        tenantId: form.tenantId,
        workflowName: "booking-workflow",
        triggerRunId: ctx.run.id,
        idempotencyKey,
      });
    } catch (err) {
      if (err instanceof IdempotencyConflictError) {
        logger.info("Duplicate booking form submission — returning existing booking", { idempotencyKey });
        const existing = await bookingRepository.findByIdempotencyKey(idempotencyKey);
        return { bookingId: existing?.id, status: "duplicate" as const };
      }
      throw err;
    }

    const tenant = await tenantRepository.getTenantContext(form.tenantId);
    const catalogItem = tenant.serviceCatalog.find((item) => item.id === form.packageId);
    if (!catalogItem) {
      throw new Error(`Unknown serviceCatalogItemId "${form.packageId}" for tenant ${tenant.tenantId}`);
    }

    logger.info("Validating customer", { tenantId: tenant.tenantId });
    const customerAgentOutput = unwrapAgentResult(
      "customer",
      await runCustomerAgent(
        { name: form.name, phone: form.phone, email: form.email, address: form.address, notes: form.notes },
        tenant,
        ctx.run.id,
        ctx.run.id,
      ),
    );

    logger.info("Syncing HubSpot contact");
    const crmAgentOutput = unwrapAgentResult(
      "crm",
      await runCrmAgent(
        {
          name: form.name,
          phone: customerAgentOutput.normalizedPhone,
          email: customerAgentOutput.normalizedEmail,
          address: customerAgentOutput.normalizedAddress,
          notes: form.notes,
        },
        tenant,
        ctx.run.id,
        ctx.run.id,
      ),
    );

    const createBookingOutput = unwrapAgentResult(
      "booking",
      await runBookingAgent(
        {
          action: "create",
          customerId: crmAgentOutput.customerId,
          petIds: [],
          serviceCatalogItemId: form.packageId,
          requestedDate: form.preferredDate,
          requestedTimeWindow: form.preferredTime,
          address: customerAgentOutput.normalizedAddress,
          notes: form.notes,
          idempotencyKey,
        },
        tenant,
        ctx.run.id,
        ctx.run.id,
      ),
    );
    const bookingId = createBookingOutput.bookingId;
    if (!bookingId) throw new Error("Booking Agent's create action did not return a bookingId");

    await auditLogRepository.record({
      tenantId: tenant.tenantId,
      actor: "booking-workflow",
      action: "booking.created",
      entityType: "Booking",
      entityId: bookingId,
    });

    await workflowRunRepository.markStep(ctx.run.id, "awaiting_confirmation");
    const confirmResult = await outboundCallWorkflow.triggerAndWait({
      tenantId: tenant.tenantId,
      bookingId,
      customerId: crmAgentOutput.customerId,
      customerName: form.name,
      customerPhone: customerAgentOutput.normalizedPhone,
      serviceName: catalogItem.name,
      requestedDate: form.preferredDate,
      requestedTime: form.preferredTime,
    });

    if (!confirmResult.ok) {
      const message = confirmResult.error instanceof Error ? confirmResult.error.message : String(confirmResult.error);
      await workflowRunRepository.fail(ctx.run.id, message);
      throw new Error(`Booking confirmation step failed: ${message}`);
    }

    if (!confirmResult.output.confirmed) {
      await runBookingAgent({ action: "cancel", bookingId }, tenant, ctx.run.id, ctx.run.id);
      await workflowRunRepository.complete(ctx.run.id);
      return { bookingId, status: "customer_declined" as const };
    }

    await workflowRunRepository.markStep(ctx.run.id, "scheduling");
    const schedulingOutput = unwrapAgentResult(
      "scheduling",
      await runSchedulingAgent(
        {
          serviceLat: customerAgentOutput.normalizedAddress.lat ?? 0,
          serviceLng: customerAgentOutput.normalizedAddress.lng ?? 0,
          requiredSkillTags: catalogItem.requiredSkillTags,
          requestedDate: form.preferredDate,
          serviceDurationMinutes: catalogItem.durationMinutes,
        },
        tenant,
        ctx.run.id,
        ctx.run.id,
      ),
    );

    if (!schedulingOutput.bestProviderId || !schedulingOutput.recommendedSlotStart || !schedulingOutput.recommendedSlotEnd) {
      await bookingRepository.setStatus(tenant.tenantId, bookingId, "pending_confirmation");
      await workflowRunRepository.complete(ctx.run.id);
      return { bookingId, status: "no_provider_available" as const };
    }

    await workflowRunRepository.markStep(ctx.run.id, "booking_calendar");
    const calendarId = tenant.credentials.googleCalendar.calendarId;
    const scheduleOutput = unwrapAgentResult(
      "booking",
      await runBookingAgent(
        {
          action: "schedule",
          bookingId,
          providerId: schedulingOutput.bestProviderId,
          scheduledStartIso: schedulingOutput.recommendedSlotStart,
          scheduledEndIso: schedulingOutput.recommendedSlotEnd,
          confidenceScore: schedulingOutput.confidenceScore,
          calendarId,
          timeZone: tenant.timezone,
          eventSummary: `${catalogItem.name} — ${form.name}`,
        },
        tenant,
        ctx.run.id,
        ctx.run.id,
      ),
    );
    if (!scheduleOutput.googleCalendarEventId) {
      throw new Error("Booking Agent's schedule action did not return a googleCalendarEventId");
    }

    await workflowRunRepository.markStep(ctx.run.id, "notification");
    const provider = await groomerRepository.findById(tenant.tenantId, schedulingOutput.bestProviderId);
    const notificationOutput = unwrapAgentResult(
      "notification",
      await runNotificationAgent(
        {
          bookingId,
          customerId: crmAgentOutput.customerId,
          recipientEmail: customerAgentOutput.normalizedEmail,
          recipientName: form.name,
          type: "confirmation",
          context: {
            businessName: tenant.businessName,
            serviceName: catalogItem.name,
            scheduledStart: schedulingOutput.recommendedSlotStart,
            scheduledEnd: schedulingOutput.recommendedSlotEnd,
            providerName: provider?.name ?? "",
            address: customerAgentOutput.normalizedAddress.raw,
          },
        },
        tenant,
        ctx.run.id,
        ctx.run.id,
      ),
    );
    logger.info("Confirmation email sent", { sent: notificationOutput.sent });

    const scheduledStart = new Date(schedulingOutput.recommendedSlotStart);
    const scheduledEnd = new Date(schedulingOutput.recommendedSlotEnd);

    await reminderWorkflow.trigger(
      { tenantId: tenant.tenantId, bookingId },
      { delay: new Date(scheduledStart.getTime() - REMINDER_LEAD_TIME_MS) },
    );
    await followupWorkflow.trigger(
      { tenantId: tenant.tenantId, bookingId },
      { delay: new Date(scheduledEnd.getTime() + FOLLOWUP_DELAY_MS) },
    );

    await workflowRunRepository.complete(ctx.run.id);
    return { bookingId, status: "scheduled" as const };
  },
});
