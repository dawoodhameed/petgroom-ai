import { z } from "zod";
import { defineTool } from "@petgroom/agent-core";
import { EmailLogRepository } from "@petgroom/db";

const emailLogRepository = new EmailLogRepository();

export const logEmailSentTool = defineTool({
  name: "logEmailSent",
  description: "Record an email send attempt (success or failure) in the audit log.",
  inputSchema: {
    bookingId: z.string().optional(),
    customerId: z.string(),
    type: z.enum(["confirmation", "reminder", "receipt", "followup"]),
    to: z.string().email(),
    subject: z.string(),
    resendMessageId: z.string().optional(),
    status: z.enum(["sent", "failed"]),
    error: z.string().optional(),
  },
  handler: async (args, ctx) => {
    const record = await emailLogRepository.record({ ...args, tenantId: ctx.tenant.tenantId });
    return { emailLogId: record.id };
  },
});

export const notificationAgentLocalTools = [logEmailSentTool];
