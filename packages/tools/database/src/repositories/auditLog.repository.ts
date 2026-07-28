import type { AnyKeys } from "mongoose";
import { AuditLogModel, type AuditLogAttrs } from "../models/AuditLog.js";

export interface RecordAuditEventInput {
  tenantId: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}

export class AuditLogRepository {
  async record(input: RecordAuditEventInput): Promise<void> {
    const attrs: AnyKeys<AuditLogAttrs> = input;
    await AuditLogModel.create(attrs);
  }
}
