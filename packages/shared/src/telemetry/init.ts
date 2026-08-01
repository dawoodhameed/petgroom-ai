import { BasicTracerProvider, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { rootLogger } from "../logger/index.js";

let provider: BasicTracerProvider | undefined;

/**
 * Call once, as early as possible, in each process entrypoint (apps/api's
 * server.ts, trigger/init.ts). `getTracer()` in
 * packages/shared/src/telemetry/index.ts — used by every agent invocation
 * and every tool call — reads the provider created here directly, rather
 * than the @opentelemetry/api *global* tracer provider: inside a Trigger.dev
 * task run, Trigger.dev's own runtime registers its own global provider at
 * worker bootstrap, before this file ever loads. @opentelemetry/api only
 * allows one global registration per process — first caller wins, every
 * later `registerGlobalTracerProvider` call silently no-ops — so a plain
 * `NodeSDK.start()` here would lose that race and our spans would silently
 * flow into Trigger.dev's own telemetry instead of ours. Keeping our own
 * provider instance and reading it directly sidesteps the shared global
 * entirely.
 *
 * `endpointOverride`, when given, is passed straight to the exporter's `url`
 * option instead of letting it resolve OTEL_EXPORTER_OTLP_ENDPOINT itself.
 * This matters inside a Trigger.dev task run: the Trigger.dev runtime
 * overwrites that env var in the process environment (routing its own
 * telemetry to its collector) before any of our code runs, so reading it
 * ourselves would silently pick up their endpoint instead of ours — see
 * trigger/init.ts, which passes a separately-named env var here for exactly
 * this reason.
 *
 * With no override, this reads OTEL_EXPORTER_OTLP_ENDPOINT via the
 * exporter's standard environment-variable resolution (no need to construct
 * the `/v1/traces` suffix by hand) — if neither is set, this is a deliberate
 * no-op rather than defaulting to localhost and logging connection-refused
 * errors.
 *
 * Uses SimpleSpanProcessor (exports each span immediately) rather than the
 * default batching processor: a Trigger.dev task run process can exit
 * shortly after the task's run() function returns, before a batch's flush
 * timer would otherwise fire, silently dropping every span from that run.
 */
export function initTelemetry(serviceName: string, endpointOverride?: string): void {
  const endpoint = endpointOverride ?? process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) {
    rootLogger.info("OTEL_EXPORTER_OTLP_ENDPOINT not set — tracing spans will not be exported");
    return;
  }

  const exporter = new OTLPTraceExporter(endpointOverride ? { url: `${endpointOverride}/v1/traces` } : undefined);
  provider = new BasicTracerProvider({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: serviceName }),
    spanProcessors: [new SimpleSpanProcessor(exporter)],
  });
  rootLogger.info({ endpoint, serviceName }, "OpenTelemetry tracing initialized");
}

/** Used by getTracer() in ./index.ts — see the comment on initTelemetry() for why this bypasses the OTel API global registry. */
export function getConfiguredTracerProvider(): BasicTracerProvider | undefined {
  return provider;
}

/** Flushes any buffered spans before the process exits. */
export async function shutdownTelemetry(): Promise<void> {
  await provider?.shutdown();
}
