import { z } from "zod";
import { defineTool } from "@petgroom/agent-core";
import { BookingRepository } from "@petgroom/db";
import { IdempotencyConflictError } from "@petgroom/shared";

const bookingRepository = new BookingRepository();

const addressInputSchema = {
  raw: z.string(),
  line1: z.string().optional(),
  city: z.string().optional(),
  region: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
};

export const createBookingTool = defineTool({
  name: "createBooking",
  description: "Create a new booking record in pending_confirmation status.",
  inputSchema: {
    customerId: z.string(),
    petIds: z.array(z.string()).default([]),
    serviceCatalogItemId: z.string(),
    requestedDate: z.string(),
    requestedTimeWindow: z.string(),
    address: z.object(addressInputSchema),
    notes: z.string().optional(),
    idempotencyKey: z.string(),
  },
  handler: async (args, ctx) => {
    try {
      const booking = await bookingRepository.create({ ...args, tenantId: ctx.tenant.tenantId });
      return { bookingId: booking.id, status: booking.status, isDuplicate: false as const };
    } catch (err) {
      if (err instanceof IdempotencyConflictError) {
        const existing = await bookingRepository.findByIdempotencyKey(args.idempotencyKey);
        if (existing) {
          return { bookingId: existing.id, status: existing.status, isDuplicate: true as const };
        }
      }
      throw err;
    }
  },
});

export const updateBookingTool = defineTool({
  name: "updateBooking",
  description:
    "Update a booking record: assign a provider and confirmed schedule, and/or patch notes or the requested date/time window.",
  inputSchema: {
    bookingId: z.string(),
    providerId: z.string().optional(),
    scheduledStartIso: z.string().optional(),
    scheduledEndIso: z.string().optional(),
    confidenceScore: z.number().min(0).max(1).optional(),
    notes: z.string().optional(),
    requestedDate: z.string().optional(),
    requestedTimeWindow: z.string().optional(),
  },
  handler: async (args, ctx) => {
    if (args.providerId && args.scheduledStartIso && args.scheduledEndIso) {
      await bookingRepository.assignProviderAndSchedule(ctx.tenant.tenantId, args.bookingId, {
        providerId: args.providerId,
        scheduledStart: new Date(args.scheduledStartIso),
        scheduledEnd: new Date(args.scheduledEndIso),
        confidenceScore: args.confidenceScore ?? 0,
      });
    }

    const patch: { notes?: string; requestedDate?: string; requestedTimeWindow?: string } = {};
    if (args.notes !== undefined) patch.notes = args.notes;
    if (args.requestedDate !== undefined) patch.requestedDate = args.requestedDate;
    if (args.requestedTimeWindow !== undefined) patch.requestedTimeWindow = args.requestedTimeWindow;
    if (Object.keys(patch).length > 0) {
      await bookingRepository.update(ctx.tenant.tenantId, args.bookingId, patch);
    }

    return { bookingId: args.bookingId, updated: true as const };
  },
});

export const cancelBookingTool = defineTool({
  name: "cancelBooking",
  description: "Cancel a booking record.",
  inputSchema: {
    bookingId: z.string(),
  },
  handler: async (args, ctx) => {
    await bookingRepository.cancel(ctx.tenant.tenantId, args.bookingId);
    return { bookingId: args.bookingId, cancelled: true as const };
  },
});

export const bookingRecordTools = [createBookingTool, updateBookingTool, cancelBookingTool];
