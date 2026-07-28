import { describe, it, expect } from "vitest";
import { normalizePhone } from "./tools.js";

describe("normalizePhone", () => {
  it("normalizes a US number without a country code to E.164", () => {
    const result = normalizePhone("(202) 555-0173");
    expect(result).toEqual({ valid: true, e164: "+12025550173" });
  });

  it("accepts a number already in E.164 format", () => {
    const result = normalizePhone("+12025550173");
    expect(result).toEqual({ valid: true, e164: "+12025550173" });
  });

  it("normalizes a number with dots or dashes as separators", () => {
    expect(normalizePhone("202.555.0173")).toEqual({ valid: true, e164: "+12025550173" });
    expect(normalizePhone("202-555-0173")).toEqual({ valid: true, e164: "+12025550173" });
  });

  it("marks an obviously too-short number as invalid", () => {
    const result = normalizePhone("123");
    expect(result.valid).toBe(false);
  });

  it("marks non-numeric garbage as invalid rather than throwing", () => {
    const result = normalizePhone("not-a-phone-number");
    expect(result.valid).toBe(false);
  });
});
