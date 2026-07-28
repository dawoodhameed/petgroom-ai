import { describe, it, expect } from "vitest";
import { idempotencyKeyFrom } from "./idempotency.js";

describe("idempotencyKeyFrom", () => {
  it("is deterministic for the same inputs", () => {
    const a = idempotencyKeyFrom(["tenant-1", "+15551234567", "2026-06-15"]);
    const b = idempotencyKeyFrom(["tenant-1", "+15551234567", "2026-06-15"]);
    expect(a).toBe(b);
  });

  it("differs when any part changes", () => {
    const a = idempotencyKeyFrom(["tenant-1", "+15551234567", "2026-06-15"]);
    const b = idempotencyKeyFrom(["tenant-1", "+15551234567", "2026-06-16"]);
    expect(a).not.toBe(b);
  });

  it("does not collide across a naive join boundary (['ab','c'] vs ['a','bc'])", () => {
    const a = idempotencyKeyFrom(["ab", "c"]);
    const b = idempotencyKeyFrom(["a", "bc"]);
    // Would collide if parts were joined with no separator — the "|" separator prevents this.
    expect(a).not.toBe(b);
  });

  it("returns a 64-character lowercase hex sha256 digest", () => {
    const key = idempotencyKeyFrom(["x"]);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });
});
