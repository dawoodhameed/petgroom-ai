import { Resend } from "resend";
import { z } from "zod";
import { ExternalServiceError } from "@petgroom/shared";
import { defineTool, type ToolContext } from "@petgroom/agent-core";

function clientFor(ctx: ToolContext): Resend {
  return new Resend(ctx.tenant.credentials.resend.apiKey);
}

/**
 * Generalizes the spec's `sendConfirmationEmail()` into one email-sending
 * capability — confirmation, reminder, and follow-up all differ only in
 * subject/body, which is the Notification Agent's job to compose, not a
 * reason for three near-identical tools.
 */
export const sendEmailTool = defineTool({
  name: "sendEmail",
  description: "Send a transactional email via Resend.",
  inputSchema: {
    to: z.string().email(),
    subject: z.string(),
    html: z.string(),
  },
  handler: async (args, ctx) => {
    const client = clientFor(ctx);
    const result = await client.emails.send({
      from: ctx.tenant.credentials.resend.fromEmail,
      to: args.to,
      subject: args.subject,
      html: args.html,
    });

    if (result.error) {
      throw new ExternalServiceError("resend", `${result.error.name}: ${result.error.message}`, {
        retryable: result.error.statusCode === null || result.error.statusCode >= 500,
      });
    }

    return { resendMessageId: result.data.id };
  },
});

export const resendTools = [sendEmailTool];
