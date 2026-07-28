import { Schema, Types, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

export type WorkflowRunStatus = "running" | "waiting" | "completed" | "failed" | "cancelled";

/**
 * One row per Trigger.dev run. `idempotencyKey` is how a workflow that gets
 * retried (or re-triggered by a duplicate webhook) recognizes it already
 * processed this exact request instead of double-booking/double-charging.
 * `waitpointToken` is set while a workflow is parked on a Trigger.dev
 * waitpoint (e.g. booking.workflow.ts waiting on the Vapi transcript
 * webhook) so the webhook handler knows which token to complete.
 */
export interface WorkflowRunAttrs extends TenantScoped {
  workflowName: string;
  triggerRunId: string;
  bookingId?: Types.ObjectId;
  status: WorkflowRunStatus;
  idempotencyKey: string;
  waitpointToken?: string;
  lastStep?: string;
  error?: string;
  startedAt: Date;
  finishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type WorkflowRunDoc = HydratedDocument<WorkflowRunAttrs>;

const workflowRunSchema = new Schema<WorkflowRunAttrs>({
  ...tenantScopedSchemaFields,
  workflowName: { type: String, required: true, index: true },
  triggerRunId: { type: String, required: true, unique: true },
  bookingId: { type: Schema.Types.ObjectId, ref: "Booking", index: true },
  status: { type: String, enum: ["running", "waiting", "completed", "failed", "cancelled"], required: true, default: "running" },
  idempotencyKey: { type: String, required: true, unique: true },
  waitpointToken: { type: String, index: true },
  lastStep: { type: String },
  error: { type: String },
  startedAt: { type: Date, required: true },
  finishedAt: { type: Date },
});

applyBaseSchemaConventions(workflowRunSchema);

export const WorkflowRunModel = getOrCreateModel<WorkflowRunAttrs>("WorkflowRun", workflowRunSchema);
