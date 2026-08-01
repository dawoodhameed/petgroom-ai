import { Router, type Router as RouterType } from "express";
import { wait } from "@trigger.dev/sdk";
import { rootLogger } from "@petgroom/shared";
import { config } from "../config/index.js";
import { workflowRunRepository } from "../container.js";

export const vapiRouter: RouterType = Router();
const log = rootLogger.child({ route: "vapi-webhook" });

interface NormalizedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

/**
 * Vapi's server-webhook message shape for tool/function calls has shifted between API
 * versions (`toolCallList` vs. the older single `functionCall`) — normalize both so the
 * handler below doesn't care which one this account's API version sends.
 */
function extractToolCalls(message: Record<string, unknown>): NormalizedToolCall[] {
  const toolCallList = message.toolCallList;
  if (Array.isArray(toolCallList)) {
    return toolCallList.map((tc: Record<string, unknown>) => ({
      id: String(tc.id ?? tc.toolCallId ?? ""),
      name: String((tc.function as Record<string, unknown> | undefined)?.name ?? tc.name ?? ""),
      arguments: ((tc.function as Record<string, unknown> | undefined)?.arguments ?? tc.arguments ?? {}) as Record<
        string,
        unknown
      >,
    }));
  }
  const functionCall = message.functionCall as Record<string, unknown> | undefined;
  if (functionCall) {
    return [
      {
        id: String(functionCall.name ?? "function-call"),
        name: String(functionCall.name ?? ""),
        arguments: (functionCall.parameters ?? {}) as Record<string, unknown>,
      },
    ];
  }
  return [];
}

/**
 * Vapi calls this for every configured server event — we only act on the
 * `confirm_booking` tool call, which the assistant invokes once the customer has given
 * a clear yes/no on their appointment (see apps/api/src/scripts/createVapiAssistant.ts
 * for the assistant's prompt/tool config). That completes the same Trigger.dev
 * waitpoint token that POST /api/v1/bookings/:bookingId/confirm completes, so
 * booking-workflow resumes into Scheduling exactly as it would from a manual confirm.
 */
vapiRouter.post("/", async (req, res, next) => {
  try {
    if (req.header("x-vapi-secret") !== config.VAPI_WEBHOOK_SECRET) {
      res.status(401).json({ error: "invalid webhook secret" });
      return;
    }

    const message = req.body?.message as Record<string, unknown> | undefined;
    if (!message) {
      res.status(200).json({});
      return;
    }

    const call = message.call as Record<string, unknown> | undefined;
    const metadata = (call?.metadata ?? {}) as { tenantId?: string; bookingId?: string };
    const toolCalls = extractToolCalls(message);

    const results: Array<{ toolCallId: string; result: string }> = [];
    for (const toolCall of toolCalls) {
      if (toolCall.name !== "confirm_booking") continue;

      if (!metadata.tenantId || !metadata.bookingId) {
        log.error({ toolCall }, "confirm_booking call is missing tenantId/bookingId metadata");
        results.push({ toolCallId: toolCall.id, result: "Sorry, something went wrong on our end." });
        continue;
      }

      const confirmed = Boolean(toolCall.arguments.confirmed);
      const run = await workflowRunRepository.findWaitingByBookingId(
        metadata.tenantId,
        metadata.bookingId,
        "outbound-call-workflow",
      );

      if (!run?.waitpointToken) {
        log.error({ metadata }, "No waiting outbound-call-workflow run found for this booking");
        results.push({ toolCallId: toolCall.id, result: "Sorry, I couldn't find that booking to confirm." });
        continue;
      }

      await wait.completeToken(run.waitpointToken, { confirmed });
      log.info({ bookingId: metadata.bookingId, confirmed }, "Booking confirmation received via Vapi call");
      results.push({
        toolCallId: toolCall.id,
        result: confirmed ? "Great, your appointment is confirmed!" : "No problem, I've cancelled that appointment.",
      });
    }

    res.status(200).json({ results });
  } catch (err) {
    next(err);
  }
});
