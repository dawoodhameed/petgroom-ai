import { AsyncLocalStorage } from "node:async_hooks";
import type { TenantContext } from "../types/tenant.js";

/**
 * Explicit `TenantContext` parameters remain the primary propagation
 * mechanism (agents/tools take it as an argument — easy to unit test with a
 * fixture, no hidden global state). This AsyncLocalStorage store is a
 * secondary, cross-cutting channel for concerns that would otherwise need
 * threading through every call: request logging and OTel span attributes.
 * Set once by Express tenant-context middleware / the Trigger.dev task
 * entrypoint; read by the logger and telemetry helpers.
 */
const storage = new AsyncLocalStorage<TenantContext>();

export function runWithTenantContext<T>(ctx: TenantContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function getCurrentTenantContext(): TenantContext | undefined {
  return storage.getStore();
}

export function requireCurrentTenantContext(): TenantContext {
  const ctx = storage.getStore();
  if (!ctx) {
    throw new Error("No TenantContext bound to the current execution — call runWithTenantContext() first");
  }
  return ctx;
}
