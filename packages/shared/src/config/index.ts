import { z } from "zod";

/**
 * Platform-level configuration only — infrastructure shared by every tenant
 * (DB, reasoning engine, orchestration engine, encryption key). Per-tenant
 * integration credentials live on the Tenant document, never in process.env;
 * see packages/tools/database/src/crypto/tenantSecrets.ts.
 */
const platformEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.string().default("info"),

  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),

  ANTHROPIC_API_KEY: z.string().min(1, "ANTHROPIC_API_KEY is required"),

  TRIGGER_SECRET_KEY: z.string().min(1, "TRIGGER_SECRET_KEY is required"),
  TRIGGER_API_URL: z.string().url().default("https://api.trigger.dev"),
  TRIGGER_PROJECT_ID: z.string().min(1, "TRIGGER_PROJECT_ID is required"),

  GOOGLE_MAPS_API_KEY: z.string().min(1, "GOOGLE_MAPS_API_KEY is required"),

  TENANT_SECRETS_ENCRYPTION_KEY: z
    .string()
    .length(64, "TENANT_SECRETS_ENCRYPTION_KEY must be a 32-byte hex string (64 hex chars)"),

  PUBLIC_API_BASE_URL: z.string().url(),

  /** Shared secret Vapi echoes back on webhook requests so we can verify they're really from Vapi. */
  VAPI_WEBHOOK_SECRET: z.string().min(1, "VAPI_WEBHOOK_SECRET is required"),

  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
  OTEL_SERVICE_NAME: z.string().default("petgroom-api"),

  /**
   * Same value as OTEL_EXPORTER_OTLP_ENDPOINT is meant to have, but under a name
   * Trigger.dev's runtime doesn't overwrite — it rewrites OTEL_EXPORTER_OTLP_ENDPOINT
   * itself inside every task run to route to its own collector, before any of our
   * code executes. trigger/init.ts reads this one instead so worker-side spans
   * (agent invocations, tool calls) reach our own collector, not Trigger.dev's.
   */
  WORKER_OTEL_ENDPOINT: z.string().url().optional(),

  REDIS_URL: z.string().optional(),

  /** All three optional together — LLM-specific tracing (prompts/completions/tokens/cost) is a nice-to-have, never a boot blocker. */
  LANGFUSE_BASE_URL: z.string().url().optional(),
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  LANGFUSE_SECRET_KEY: z.string().optional(),
});

export type PlatformConfig = z.infer<typeof platformEnvSchema>;

let cached: PlatformConfig | undefined;

/**
 * Parses and validates process.env once, then caches. Throws immediately
 * with the full list of missing/invalid vars — fail fast at boot, not on
 * the first request that happens to touch the missing var.
 */
export function loadPlatformConfig(env: NodeJS.ProcessEnv = process.env): PlatformConfig {
  if (cached) return cached;
  const parsed = platformEnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid platform configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Test-only escape hatch to force re-parsing env in the next loadPlatformConfig() call. */
export function resetPlatformConfigCache(): void {
  cached = undefined;
}
