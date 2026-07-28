import type { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { AgentName, TenantContext } from "@petgroom/shared";

/** Everything a tool handler needs, bound per-invocation (never per-process — tenant varies per call). */
export interface ToolContext {
  tenant: TenantContext;
  runId: string;
  traceId: string;
}

/**
 * One backend capability an agent may call. Defined once per tool package
 * (packages/tools/*) and wired into whichever agent(s) are allowed to use it
 * — the same convention every tool package follows, so agents never reach
 * into another package's internals to call a capability directly.
 */
export interface AgentTool<Shape extends z.ZodRawShape = z.ZodRawShape, TOutput = unknown> {
  name: string;
  description: string;
  inputSchema: Shape;
  handler: (args: z.infer<z.ZodObject<Shape>>, ctx: ToolContext) => Promise<TOutput>;
}

/**
 * `TOutput` is inferred from the handler's real return type (not widened to
 * `unknown`) so higher-level deterministic tools — e.g. rankGroomers calling
 * calculateTravelTime directly, in-process — get a typed result back instead
 * of having to re-cast it. The SDK wrapper (runner.ts) still JSON-serializes
 * whatever comes back, so this is purely a compile-time convenience.
 */
export function defineTool<Shape extends z.ZodRawShape, TOutput>(
  tool: AgentTool<Shape, TOutput>,
): AgentTool<Shape, TOutput> {
  return tool;
}

/**
 * Declarative definition of one single-responsibility agent. `inputSchema`
 * and `outputSchema` are the structured JSON contract other agents (and the
 * Parent Agent) rely on — the model never returns free text as "the answer".
 */
export interface AgentDefinition<TInput, TOutput extends Record<string, unknown>> {
  name: AgentName;
  /** One-line statement of this agent's single responsibility, surfaced in logs/traces. */
  responsibility: string;
  /** Base system prompt. Tenant.agentPromptOverrides[name] is appended at invoke time. */
  basePrompt: string;
  inputSchema: z.ZodType<TInput>;
  /** Must be an object schema — the JSON Schema output-format contract requires a top-level object. */
  outputSchema: z.ZodType<TOutput>;
  /**
   * `AgentTool<any, any>` deliberately: a real agent's tools array mixes many
   * distinct Shape/TOutput pairs, and TS checks a tool's `handler` parameter
   * contravariantly, so a heterogeneous array can't unify under one concrete
   * Shape. `any` here only affects this field's element type, not what
   * `defineTool` infers when you author each tool.
   */
  tools: AgentTool<any, any>[];
  model?: string;
  maxTurns?: number;
}

export function defineAgent<TInput, TOutput extends Record<string, unknown>>(
  def: AgentDefinition<TInput, TOutput>,
): AgentDefinition<TInput, TOutput> {
  return def;
}

export interface InvokeAgentParams<TInput> {
  input: TInput;
  tenant: TenantContext;
  /** Ties this invocation back to the Trigger.dev run that started it, for audit/log correlation */
  runId: string;
  traceId: string;
}

export type { CallToolResult };
