import pino from "pino";
import pretty from "pino-pretty";

const level = process.env.LOG_LEVEL ?? "info";
const isDev = (process.env.NODE_ENV ?? "development") !== "production";

/**
 * Root logger. Every log line is structured JSON in production (consumed by
 * whatever log pipeline feeds the observability stack) and pretty-printed in
 * development. Callers should always bind tenantId/agentName/etc rather than
 * interpolating them into the message string, so logs stay queryable.
 *
 * pino-pretty is wired in directly as a synchronous stream rather than via
 * pino's `transport` option — `transport` spawns a worker thread whose entry
 * file (thread-stream's lib/worker.js) is resolved relative to wherever this
 * code ends up bundled, which breaks under esbuild-bundled runtimes (e.g. the
 * Trigger.dev worker) where that file doesn't exist at the bundled path.
 */
export const rootLogger = pino(
  {
    level,
    base: { service: process.env.OTEL_SERVICE_NAME ?? "petgroom-api" },
  },
  isDev ? pretty({ colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" }) : undefined,
);

export type Logger = pino.Logger;

export interface LogBindings {
  tenantId?: string;
  agentName?: string;
  toolName?: string;
  workflowRunId?: string;
  bookingId?: string;
  traceId?: string;
  [key: string]: unknown;
}

export function createLogger(bindings: LogBindings): Logger {
  return rootLogger.child(bindings);
}
