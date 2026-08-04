import { BasicTracerProvider, SimpleSpanProcessor, type SpanProcessor } from "@opentelemetry/sdk-trace-base";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { rootLogger } from "../logger/index.js";

let provider: BasicTracerProvider | undefined;

export interface LangfuseExportConfig {
  baseUrl: string;
  publicKey: string;
  secretKey: string;
}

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
 * `langfuse`, when given, adds a second exporter/processor sending the same
 * spans to a self-hosted Langfuse instance's OTel endpoint, authenticated
 * via HTTP Basic (public:secret key). All span processors for a
 * BasicTracerProvider must be supplied at construction time — there is no
 * `addSpanProcessor()` to call later — hence taking both destinations in one
 * function rather than configuring Langfuse in a separate call.
 *
 * Uses SimpleSpanProcessor (exports each span immediately) rather than the
 * default batching processor: a Trigger.dev task run process can exit
 * shortly after the task's run() function returns, before a batch's flush
 * timer would otherwise fire, silently dropping every span from that run.
 */
export function initTelemetry(serviceName: string, endpointOverride?: string, langfuse?: LangfuseExportConfig): void {
  const endpoint = endpointOverride ?? process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  const processors: SpanProcessor[] = [];

  if (endpoint) {
    const exporter = new OTLPTraceExporter(endpointOverride ? { url: `${endpointOverride}/v1/traces` } : undefined);
    processors.push(new SimpleSpanProcessor(exporter));
  }

  if (langfuse) {
    const authHeader = `Basic ${Buffer.from(`${langfuse.publicKey}:${langfuse.secretKey}`).toString("base64")}`;
    const langfuseExporter = new OTLPTraceExporter({
      url: `${langfuse.baseUrl}/api/public/otel/v1/traces`,
      headers: { Authorization: authHeader, "x-langfuse-ingestion-version": "4" },
    });
    processors.push(new SimpleSpanProcessor(langfuseExporter));
  }

  if (processors.length === 0) {
    rootLogger.info("No tracing destinations configured — spans will not be exported");
    return;
  }

  provider = new BasicTracerProvider({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: serviceName }),
    spanProcessors: processors,
  });
  rootLogger.info({ endpoint, serviceName, langfuseEnabled: Boolean(langfuse) }, "OpenTelemetry tracing initialized");
}

/** Used by getTracer() in ./index.ts — see the comment on initTelemetry() for why this bypasses the OTel API global registry. */
export function getConfiguredTracerProvider(): BasicTracerProvider | undefined {
  return provider;
}

/** Flushes any buffered spans before the process exits. */
export async function shutdownTelemetry(): Promise<void> {
  await provider?.shutdown();
}
