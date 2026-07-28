import { Router, type Router as RouterType } from "express";
import { z } from "zod";
import { tasks, wait } from "@trigger.dev/sdk";
import { bookingFormSchema, NotFoundError, ValidationError } from "@petgroom/shared";
import { bookingRepository, workflowRunRepository } from "../container.js";

export const bookingRouter: RouterType = Router();

const bookingRequestBodySchema = bookingFormSchema.omit({ tenantId: true });
const confirmRequestBodySchema = z.object({ confirmed: z.boolean() });

/**
 * Accepts the public booking form and hands it straight to the
 * booking-workflow Trigger.dev task — no business logic here, per the
 * "Parent Agent never performs business logic" rule extended to this
 * boundary too. `tenantId` always comes from the tenant-context middleware
 * (the already-authenticated x-tenant-id header), never from the request
 * body, so a client can't book against a different tenant than the one it
 * authenticated as.
 */
bookingRouter.post("/", async (req, res, next) => {
  try {
    const parsed = bookingRequestBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError("Invalid booking form submission", { issues: parsed.error.issues });
    }

    const handle = await tasks.trigger("booking-workflow", { ...parsed.data, tenantId: req.tenant.tenantId });
    res.status(202).json({ runId: handle.id });
  } catch (err) {
    next(err);
  }
});

/**
 * The simplified stand-in for a voice confirmation call: whoever/whatever
 * confirms the appointment (front-end button, ops tool, a future real call)
 * hits this endpoint, which completes the Trigger.dev waitpoint token that
 * outbound-call.workflow.ts is paused on — resuming booking-workflow.ts
 * straight into Scheduling.
 */
bookingRouter.post("/:bookingId/confirm", async (req, res, next) => {
  try {
    const parsed = confirmRequestBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError("Invalid confirmation payload", { issues: parsed.error.issues });
    }

    const { bookingId } = req.params;
    const booking = await bookingRepository.findById(req.tenant.tenantId, bookingId);
    if (!booking) throw new NotFoundError("Booking", bookingId);

    const waitingRun = await workflowRunRepository.findWaitingByBookingId(
      req.tenant.tenantId,
      bookingId,
      "outbound-call-workflow",
    );
    if (!waitingRun?.waitpointToken) {
      throw new NotFoundError("Pending confirmation for booking", bookingId);
    }

    await wait.completeToken(waitingRun.waitpointToken, { confirmed: parsed.data.confirmed });
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
});
