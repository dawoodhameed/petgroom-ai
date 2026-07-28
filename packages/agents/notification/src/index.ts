import { z } from "zod";
import { defineAgent, invokeAgent } from "@petgroom/agent-core";
import type { AgentResult, TenantContext } from "@petgroom/shared";
import { sendEmailTool } from "@petgroom/tool-resend";
import { logEmailSentTool } from "./tools.js";

const inputSchema = z.object({
  bookingId: z.string().optional(),
  customerId: z.string(),
  recipientEmail: z.string().email(),
  recipientName: z.string(),
  type: z.enum(["confirmation", "reminder", "receipt", "followup"]),
  /** Free-form details to weave into the email: serviceName, scheduledStart, providerName, address, etc. */
  context: z.record(z.string(), z.string()).default({}),
});
export type NotificationAgentInput = z.infer<typeof inputSchema>;

const outputSchema = z.object({
  sent: z.boolean(),
  resendMessageId: z.string().optional(),
});
export type NotificationAgentOutput = z.infer<typeof outputSchema>;

/**
 * Email only for now — SMS/Twilio is out of scope for this pass (per the
 * simplified flow: form -> confirm -> time slot assigned -> email sent).
 * packages/tools/twilio stays an unimplemented stub.
 */
export const notificationAgentDefinition = defineAgent({
  name: "notification",
  responsibility: "Send transactional email (confirmation, reminder, receipt, follow-up) via Resend.",
  basePrompt: `Compose and send one email for this notification.

Steps:
1. Based on "type" and the "context" details you were given, write a short, friendly subject line and
   an HTML body appropriate for that type:
   - "confirmation": confirm the appointment is booked, mention the service/date/time/provider if present
     in context.
   - "reminder": remind the customer of an upcoming appointment.
   - "receipt": confirm payment/service completion.
   - "followup": thank the customer and invite feedback.
   Use only the details present in context — never invent a date, price, or provider name that wasn't
   given to you.
2. Call sendEmail with recipientEmail, your subject, and your html body.
3. Call logEmailSent with the same to/subject, the type, bookingId/customerId, and the outcome
   (resendMessageId and status: "sent" if sendEmail succeeded; status: "failed" with the error message
   if it didn't — logEmailSent must be called either way, it is the audit trail).
4. Return { sent, resendMessageId }.`,
  inputSchema,
  outputSchema,
  tools: [sendEmailTool, logEmailSentTool],
  maxTurns: 6,
});

export async function runNotificationAgent(
  input: NotificationAgentInput,
  tenant: TenantContext,
  runId: string,
  traceId: string,
): Promise<AgentResult<NotificationAgentOutput>> {
  return invokeAgent(notificationAgentDefinition, { input, tenant, runId, traceId });
}
