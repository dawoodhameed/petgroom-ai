import type { AnyKeys } from "mongoose";
import type { EmailLogDTO } from "@petgroom/shared";
import { EmailLogModel, type EmailLogAttrs, type EmailType } from "../models/EmailLog.js";

export interface RecordEmailInput {
  tenantId: string;
  bookingId?: string;
  customerId: string;
  type: EmailType;
  to: string;
  subject: string;
  resendMessageId?: string;
  status: "sent" | "failed";
  error?: string;
}

export class EmailLogRepository {
  async record(input: RecordEmailInput): Promise<EmailLogDTO> {
    const attrs: AnyKeys<EmailLogAttrs> = input;
    const doc = await EmailLogModel.create(attrs);
    return doc.toJSON() as unknown as EmailLogDTO;
  }
}
