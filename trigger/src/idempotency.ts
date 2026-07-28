import { createHash } from "node:crypto";

/** Deterministic idempotency key from a request's identifying fields — same inputs always hash the same. */
export function idempotencyKeyFrom(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex");
}
