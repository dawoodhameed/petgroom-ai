import type { AnyKeys, FilterQuery, UpdateQuery } from "mongoose";
import type { WorkflowRunDTO, WorkflowRunStatus } from "@petgroom/shared";
import { NotFoundError, IdempotencyConflictError } from "@petgroom/shared";
import { WorkflowRunModel, type WorkflowRunAttrs } from "../models/WorkflowRun.js";

export interface StartWorkflowRunInput {
  tenantId: string;
  workflowName: string;
  triggerRunId: string;
  bookingId?: string;
  idempotencyKey: string;
}

/**
 * Backs the retry/resume/DLQ story: every Trigger.dev task run is recorded
 * here first. A retried run with the same idempotencyKey is rejected before
 * it can re-execute side effects (double-book, double-charge, double-call);
 * a run parked on a waitpoint (see outbound-call.workflow.ts) is `waiting`
 * with a `waitpointToken` the booking-confirmation endpoint looks up (by
 * bookingId, via findWaitingByBookingId) to resume it.
 */
export class WorkflowRunRepository {
  async start(input: StartWorkflowRunInput): Promise<WorkflowRunDTO> {
    const existingFilter: FilterQuery<WorkflowRunAttrs> = { idempotencyKey: input.idempotencyKey };
    const existing = await WorkflowRunModel.findOne(existingFilter).exec();
    if (existing) throw new IdempotencyConflictError(input.idempotencyKey);

    const attrs: AnyKeys<WorkflowRunAttrs> = {
      ...input,
      status: "running",
      startedAt: new Date(),
    };
    const doc = await WorkflowRunModel.create(attrs);
    return doc.toJSON() as unknown as WorkflowRunDTO;
  }

  async markWaiting(triggerRunId: string, waitpointToken: string, lastStep: string): Promise<void> {
    const filter: FilterQuery<WorkflowRunAttrs> = { triggerRunId };
    const update: UpdateQuery<WorkflowRunAttrs> = {
      status: "waiting" satisfies WorkflowRunStatus,
      waitpointToken,
      lastStep,
    };
    const result = await WorkflowRunModel.updateOne(filter, update).exec();
    if (result.matchedCount === 0) throw new NotFoundError("WorkflowRun", triggerRunId);
  }

  async findByWaitpointToken(waitpointToken: string): Promise<WorkflowRunDTO | null> {
    const filter: FilterQuery<WorkflowRunAttrs> = { waitpointToken };
    const doc = await WorkflowRunModel.findOne(filter).exec();
    return doc ? (doc.toJSON() as unknown as WorkflowRunDTO) : null;
  }

  /** Used by the booking-confirmation REST endpoint to find the paused outbound-call-workflow run for a booking. */
  async findWaitingByBookingId(tenantId: string, bookingId: string, workflowName: string): Promise<WorkflowRunDTO | null> {
    const filter: FilterQuery<WorkflowRunAttrs> = {
      tenantId,
      bookingId,
      workflowName,
      status: "waiting" satisfies WorkflowRunStatus,
    };
    const doc = await WorkflowRunModel.findOne(filter).sort({ createdAt: -1 }).exec();
    return doc ? (doc.toJSON() as unknown as WorkflowRunDTO) : null;
  }

  async markStep(triggerRunId: string, lastStep: string): Promise<void> {
    const filter: FilterQuery<WorkflowRunAttrs> = { triggerRunId };
    const update: UpdateQuery<WorkflowRunAttrs> = { lastStep };
    await WorkflowRunModel.updateOne(filter, update).exec();
  }

  async complete(triggerRunId: string): Promise<void> {
    const filter: FilterQuery<WorkflowRunAttrs> = { triggerRunId };
    const update: UpdateQuery<WorkflowRunAttrs> = { status: "completed" satisfies WorkflowRunStatus, finishedAt: new Date() };
    await WorkflowRunModel.updateOne(filter, update).exec();
  }

  async fail(triggerRunId: string, error: string): Promise<void> {
    const filter: FilterQuery<WorkflowRunAttrs> = { triggerRunId };
    const update: UpdateQuery<WorkflowRunAttrs> = {
      status: "failed" satisfies WorkflowRunStatus,
      error,
      finishedAt: new Date(),
    };
    await WorkflowRunModel.updateOne(filter, update).exec();
  }
}
