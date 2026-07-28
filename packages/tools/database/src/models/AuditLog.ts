import { Schema, type HydratedDocument } from "mongoose";
import type { TenantScoped } from "./base.js";
import { tenantScopedSchemaFields, applyBaseSchemaConventions, getOrCreateModel } from "./base.js";

/** Append-only. Never updated or deleted by application code. */
export interface AuditLogAttrs extends TenantScoped {
  /** Agent name, "system", a Trigger.dev workflow name, or a human user id */
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

export type AuditLogDoc = HydratedDocument<AuditLogAttrs>;

const auditLogSchema = new Schema<AuditLogAttrs>({
  ...tenantScopedSchemaFields,
  actor: { type: String, required: true },
  action: { type: String, required: true },
  entityType: { type: String, required: true, index: true },
  entityId: { type: String, required: true, index: true },
  metadata: { type: Schema.Types.Mixed },
});

applyBaseSchemaConventions(auditLogSchema);
// Append-only: override the base convention's updatedAt — audit rows never update.
auditLogSchema.set("timestamps", { createdAt: true, updatedAt: false });

export const AuditLogModel = getOrCreateModel<AuditLogAttrs>("AuditLog", auditLogSchema);
