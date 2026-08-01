import { trace, SpanStatusCode, type Span, type Attributes } from "@opentelemetry/api";
import { getConfiguredTracerProvider } from "./init.js";

const TRACER_NAME = "petgroom-ai";

/** Prefers our own provider (see initTelemetry()) over the OTel API global registry, which a host process (e.g. Trigger.dev) may have already claimed. */
export function getTracer() {
  const provider = getConfiguredTracerProvider();
  return provider ? provider.getTracer(TRACER_NAME) : trace.getTracer(TRACER_NAME);
}

/** Span naming convention — keep every caller on this so traces are filterable by kind. */
export const spanName = {
  agentInvoke: (agentName: string) => `agent.${agentName}.invoke`,
  toolCall: (toolPackage: string, toolName: string) => `tool.${toolPackage}.${toolName}`,
  workflowStep: (workflowName: string, step: string) => `workflow.${workflowName}.${step}`,
};

/**
 * Wraps `fn` in a span, records exceptions, and always ends the span. Used by
 * both the agent runner (per agent invocation) and every tool wrapper (per
 * external call) so the trace tree mirrors the agent/tool call graph 1:1.
 */
export async function withSpan<T>(
  name: string,
  attributes: Attributes,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  const tracer = getTracer();
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (err) {
      span.recordException(err as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
      throw err;
    } finally {
      span.end();
    }
  });
}
