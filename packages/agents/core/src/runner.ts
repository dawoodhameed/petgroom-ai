import { query, tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import {
  createLogger,
  withSpan,
  spanName,
  type AgentResult,
  type AgentError,
  type AgentInvocationMeta,
  type Logger,
} from "@petgroom/shared";
import { buildSystemPrompt } from "./systemPrompt.js";
import type { AgentDefinition, AgentTool, InvokeAgentParams, ToolContext } from "./types.js";

const DEFAULT_MODEL = "claude-sonnet-5";
const DEFAULT_MAX_TURNS = 12;

/**
 * Wraps one AgentTool as an SDK tool(): every call gets its own OTel span
 * (tool.<agentName>.<toolName>) and structured log line, and thrown errors
 * are turned into an MCP `isError` result instead of crashing the run — the
 * model gets a chance to see the failure and reflect it in its structured
 * output rather than the whole invocation aborting on one flaky tool call.
 */
function wrapTool(agentName: string, agentTool: AgentTool, ctx: ToolContext, log: Logger) {
  return tool(agentTool.name, agentTool.description, agentTool.inputSchema, async (args) => {
    return withSpan(
      spanName.toolCall(agentName, agentTool.name),
      { "tenant.id": ctx.tenant.tenantId, "tool.name": agentTool.name },
      async () => {
        const startedAt = Date.now();
        try {
          const result = await agentTool.handler(args, ctx);
          log.info({ toolName: agentTool.name, durationMs: Date.now() - startedAt }, "tool call succeeded");
          return { content: [{ type: "text" as const, text: JSON.stringify(result ?? null) }] };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          log.error({ toolName: agentTool.name, err, durationMs: Date.now() - startedAt }, "tool call failed");
          return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true };
        }
      },
    );
  });
}

/**
 * Runs one agent to completion against the Claude Agent SDK and returns a
 * structured AgentResult — never a raw SDK message. This is the ONLY place
 * in the codebase that talks to the SDK directly; every concrete agent
 * (packages/agents/{parent,customer,crm,...}) is just an AgentDefinition
 * plus its tool list, handed to this function.
 *
 * Structured output is enforced by the SDK's native `outputFormat:
 * {type:'json_schema'}` (not a hand-rolled "call a submit_result tool"
 * convention) — the SDK itself retries internally on schema mismatches and
 * surfaces `error_max_structured_output_retries` if it still can't comply,
 * which we map to a retryable AgentError. We re-validate `structured_output`
 * against the Zod schema ourselves anyway (defense in depth + to get a typed
 * result instead of `unknown`).
 *
 * All built-in Claude Code tools (Bash, Read, Edit, ...) are disabled
 * (`tools: []`) and `permissionMode: 'bypassPermissions'` is set — there is
 * no interactive human on the other end of a backend agent call, so the
 * security boundary is the explicit MCP tool allow-list built from
 * `def.tools`, not an interactive prompt.
 */
export async function invokeAgent<TInput, TOutput extends Record<string, unknown>>(
  def: AgentDefinition<TInput, TOutput>,
  params: InvokeAgentParams<TInput>,
): Promise<AgentResult<TOutput>> {
  const startedAt = new Date().toISOString();
  const model = def.model ?? DEFAULT_MODEL;
  const log = createLogger({
    agentName: def.name,
    tenantId: params.tenant.tenantId,
    runId: params.runId,
    traceId: params.traceId,
  });

  const result = await withSpan(
    spanName.agentInvoke(def.name),
    { "tenant.id": params.tenant.tenantId, "agent.name": def.name, "run.id": params.runId },
    async (span): Promise<AgentResult<TOutput>> => {
      const outcome = await runInvocation();
      // Recognized by Langfuse's OTel ingestion (self-hosted v4+) to render this span as a
      // Generation with input/output/token usage, rather than a bare trace span — see
      // https://langfuse.com/docs/opentelemetry/get-started.
      span.setAttributes({
        "langfuse.observation.type": "generation",
        // Set every plausible name variant — the GenAI OTel semantic convention has renamed
        // these across draft versions, and it's cheap to cover all of them at once.
        "gen_ai.request.model": model,
        "gen_ai.response.model": model,
        "langfuse.observation.model.name": model,
        "langfuse.observation.input": JSON.stringify(params.input),
        "langfuse.observation.output": JSON.stringify(outcome.ok ? outcome.data : { error: outcome.error.message }),
        "gen_ai.usage.input_tokens": outcome.meta.inputTokens,
        "gen_ai.usage.output_tokens": outcome.meta.outputTokens,
        "gen_ai.usage.input_token_count": outcome.meta.inputTokens,
        "gen_ai.usage.output_token_count": outcome.meta.outputTokens,
        "langfuse.observation.usage_details": JSON.stringify({
          input: outcome.meta.inputTokens,
          output: outcome.meta.outputTokens,
        }),
      });
      return outcome;

      async function runInvocation(): Promise<AgentResult<TOutput>> {
        const buildMeta = (turns: number, inputTokens: number, outputTokens: number): AgentInvocationMeta => ({
          agentName: def.name,
          tenantId: params.tenant.tenantId,
          traceId: params.traceId,
          runId: params.runId,
          startedAt,
          finishedAt: new Date().toISOString(),
          model,
          inputTokens,
          outputTokens,
          turns,
        });

        const parsedInput = def.inputSchema.safeParse(params.input);
        if (!parsedInput.success) {
          const error: AgentError = {
            code: "VALIDATION_FAILED",
            message: `Input failed schema validation: ${parsedInput.error.message}`,
            retryable: false,
            cause: parsedInput.error,
          };
          log.warn({ error }, "agent input failed validation");
          return { ok: false, error, meta: buildMeta(0, 0, 0) };
        }

        const ctx: ToolContext = { tenant: params.tenant, runId: params.runId, traceId: params.traceId };
        const serverName = `${def.name}-tools`;
        const mcpServer = createSdkMcpServer({
          name: serverName,
          version: "1.0.0",
          tools: def.tools.map((t) => wrapTool(def.name, t, ctx, log)),
        });

        const systemPrompt = buildSystemPrompt(def, params.tenant);
        const outputJsonSchema = z.toJSONSchema(def.outputSchema, { target: "draft-07" }) as Record<string, unknown>;
        const allowedTools = def.tools.map((t) => `mcp__${serverName}__${t.name}`);
        const instruction = `Handle this request.\n\nInput (already schema-validated):\n${JSON.stringify(
          parsedInput.data,
          null,
          2,
        )}`;

        try {
          const stream = query({
            prompt: instruction,
            options: {
              model,
              systemPrompt,
              tools: [],
              allowedTools,
              mcpServers: { [serverName]: mcpServer },
              outputFormat: { type: "json_schema", schema: outputJsonSchema },
              permissionMode: "bypassPermissions",
              maxTurns: def.maxTurns ?? DEFAULT_MAX_TURNS,
              env: { ...process.env },
            },
          });

          for await (const message of stream) {
            if (message.type !== "result") continue;

            const turns = message.num_turns;
            const inputTokens = message.usage.input_tokens;
            const outputTokens = message.usage.output_tokens;
            const meta = buildMeta(turns, inputTokens, outputTokens);

            if (message.subtype !== "success") {
              const error: AgentError = {
                code: message.subtype === "error_max_turns" ? "MAX_TURNS_EXCEEDED" : "UNKNOWN",
                message: `Agent run terminated (${message.subtype}): ${message.errors.join("; ")}`,
                retryable: message.subtype !== "error_max_structured_output_retries",
              };
              log.error({ error }, "agent run did not complete successfully");
              return { ok: false, error, meta };
            }

            const parsedOutput = def.outputSchema.safeParse(message.structured_output);
            if (!parsedOutput.success) {
              const error: AgentError = {
                code: "OUTPUT_SCHEMA_MISMATCH",
                message: "Agent structured_output failed local re-validation against the output schema",
                retryable: true,
                cause: parsedOutput.error,
              };
              log.error({ error, raw: message.structured_output }, "agent output failed re-validation");
              return { ok: false, error, meta };
            }

            log.info({ turns, inputTokens, outputTokens }, "agent invocation succeeded");
            return { ok: true, data: parsedOutput.data, meta };
          }

          throw new Error("Agent query stream ended without a result message");
        } catch (err) {
          const error: AgentError = {
            code: "TOOL_EXECUTION_FAILED",
            message: err instanceof Error ? err.message : String(err),
            retryable: true,
            cause: err,
          };
          log.error({ error }, "agent invocation threw");
          return { ok: false, error, meta: buildMeta(0, 0, 0) };
        }
      }
    },
  );

  return result;
}
