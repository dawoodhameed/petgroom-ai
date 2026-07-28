import type { AnyKeys, FilterQuery, UpdateQuery } from "mongoose";
import type { Address, BookingDTO, BookingStatus } from "@petgroom/shared";
import { NotFoundError, IdempotencyConflictError } from "@petgroom/shared";
import { BookingModel, type BookingAttrs, type BookingDoc } from "../models/Booking.js";

export interface CreateBookingInput {
  tenantId: string;
  customerId: string;
  petIds: string[];
  serviceCatalogItemId: string;
  requestedDate: string;
  requestedTimeWindow: string;
  address: Address;
  notes?: string;
  idempotencyKey: string;
}

export class BookingRepository {
  /** Throws IdempotencyConflictError if this exact request was already submitted (dup form POST, retried webhook, ...). */
  async create(input: CreateBookingInput): Promise<BookingDTO> {
    const existingFilter: FilterQuery<BookingAttrs> = { idempotencyKey: input.idempotencyKey };
    const existing = await BookingModel.findOne(existingFilter).exec();
    if (existing) throw new IdempotencyConflictError(input.idempotencyKey);

    const attrs: AnyKeys<BookingAttrs> = {
      ...input,
      status: "pending_confirmation",
    };
    const doc = await BookingModel.create(attrs);
    return doc.toJSON() as unknown as BookingDTO;
  }

  async findById(tenantId: string, id: string): Promise<BookingDTO | null> {
    const filter: FilterQuery<BookingAttrs> = { _id: id, tenantId };
    const doc = await BookingModel.findOne(filter).exec();
    return doc ? (doc.toJSON() as unknown as BookingDTO) : null;
  }

  async findByIdempotencyKey(idempotencyKey: string): Promise<BookingDTO | null> {
    const filter: FilterQuery<BookingAttrs> = { idempotencyKey };
    const doc = await BookingModel.findOne(filter).exec();
    return doc ? (doc.toJSON() as unknown as BookingDTO) : null;
  }

  async setStatus(tenantId: string, id: string, status: BookingStatus): Promise<void> {
    const filter: FilterQuery<BookingAttrs> = { _id: id, tenantId };
    const update: UpdateQuery<BookingAttrs> = { status };
    const result = await BookingModel.updateOne(filter, update).exec();
    if (result.matchedCount === 0) throw new NotFoundError("Booking", id);
  }

  async assignProviderAndSchedule(
    tenantId: string,
    id: string,
    fields: { providerId: string; scheduledStart: Date; scheduledEnd: Date; confidenceScore: number },
  ): Promise<void> {
    const filter: FilterQuery<BookingAttrs> = { _id: id, tenantId };
    const update: UpdateQuery<BookingAttrs> = { ...fields, status: "scheduled" };
    const result = await BookingModel.updateOne(filter, update).exec();
    if (result.matchedCount === 0) throw new NotFoundError("Booking", id);
  }

  async setCalendarEvent(tenantId: string, id: string, googleCalendarEventId: string): Promise<void> {
    const filter: FilterQuery<BookingAttrs> = { _id: id, tenantId };
    const update: UpdateQuery<BookingAttrs> = { googleCalendarEventId };
    const result = await BookingModel.updateOne(filter, update).exec();
    if (result.matchedCount === 0) throw new NotFoundError("Booking", id);
  }

  async setPayment(tenantId: string, id: string, paymentId: string): Promise<void> {
    const filter: FilterQuery<BookingAttrs> = { _id: id, tenantId };
    const update: UpdateQuery<BookingAttrs> = { paymentId, status: "payment_pending" };
    const result = await BookingModel.updateOne(filter, update).exec();
    if (result.matchedCount === 0) throw new NotFoundError("Booking", id);
  }

  /** Used by the Scheduling Agent's workload calculation — active bookings for a provider on a given day. */
  async findByProviderAndDateRange(
    tenantId: string,
    providerId: string,
    startOfDay: Date,
    endOfDay: Date,
  ): Promise<BookingDTO[]> {
    const filter: FilterQuery<BookingAttrs> = {
      tenantId,
      providerId,
      scheduledStart: { $gte: startOfDay, $lte: endOfDay },
      status: { $nin: ["cancelled", "no_show"] },
    };
    const docs = await BookingModel.find(filter).exec();
    return docs.map((d: BookingDoc) => d.toJSON() as unknown as BookingDTO);
  }

  /** Used by the CRM Agent to attach booking history to a customer profile. */
  async findByCustomerId(tenantId: string, customerId: string): Promise<BookingDTO[]> {
    const filter: FilterQuery<BookingAttrs> = { tenantId, customerId };
    const docs = await BookingModel.find(filter).sort({ createdAt: -1 }).exec();
    return docs.map((d: BookingDoc) => d.toJSON() as unknown as BookingDTO);
  }

  /** Generic patch used by the Booking Agent's updateBooking() tool for fields not covered by a dedicated setter. */
  async update(
    tenantId: string,
    id: string,
    patch: Partial<Pick<BookingAttrs, "notes" | "requestedDate" | "requestedTimeWindow">>,
  ): Promise<BookingDTO> {
    const filter: FilterQuery<BookingAttrs> = { _id: id, tenantId };
    const update: UpdateQuery<BookingAttrs> = patch;
    const doc = await BookingModel.findOneAndUpdate(filter, update, { new: true }).exec();
    if (!doc) throw new NotFoundError("Booking", id);
    return doc.toJSON() as unknown as BookingDTO;
  }

  /** Used by the Booking Agent's cancelBooking() tool. */
  async cancel(tenantId: string, id: string): Promise<void> {
    await this.setStatus(tenantId, id, "cancelled");
  }
}
