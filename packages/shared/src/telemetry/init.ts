import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { rootLogger } from "../logger/index.js";

let sdk: NodeSDK | undefined;

/**
 * Call once, as early as possible, in each process entrypoint (apps/api's
 * server.ts, trigger/init.ts). Every `withSpan()` call in
 * packages/shared/src/telemetry/index.ts — used by every agent invocation
 * and every tool call — starts exporting the moment this runs; without it,
 * @opentelemetry/api's default no-op tracer just silently drops spans, which
 * is the correct, safe behavior for local dev with no collector running.
 *
 * Reads OTEL_EXPORTER_OTLP_ENDPOINT itself via the exporter's standard
 * environment-variable resolution (no need to construct the `/v1/traces`
 * suffix by hand) — if it's unset, this is a deliberate no-op rather than
 * defaulting to localhost and logging connection-refused errors.
 */
export function initTelemetry(serviceName: string): void {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) {
    rootLogger.info("OTEL_EXPORTER_OTLP_ENDPOINT not set — tracing spans will not be exported");
    return;
  }

  sdk = new NodeSDK({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: serviceName }),
    traceExporter: new OTLPTraceExporter(),
  });
  sdk.start();
  rootLogger.info({ endpoint }, "OpenTelemetry tracing initialized");
}

/** Flushes any buffered spans before the process exits. */
export async function shutdownTelemetry(): Promise<void> {
  await sdk?.shutdown();
}
