import { randomBytes } from "node:crypto";
import { describe, it, expect } from "vitest";
import type { TenantIntegrationCredentials } from "@petgroom/shared";
import { encryptTenantCredentials, decryptTenantCredentials } from "./tenantSecrets.js";

const KEY = randomBytes(32).toString("hex");

const SAMPLE: TenantIntegrationCredentials = {
  hubspot: { accessToken: "hs-token-abc" },
  googleCalendar: {
    clientId: "gc-client-id",
    clientSecret: "gc-client-secret",
    refreshToken: "gc-refresh-token",
    calendarId: "primary",
  },
  vapi: { apiKey: "vapi-key", phoneNumberId: "phone-id", assistantId: "assistant-id" },
  twilio: { accountSid: "AC123", authToken: "twilio-token", fromNumber: "+15551234567" },
  resend: { apiKey: "re_123", fromEmail: "hello@example.com" },
};

describe("tenantSecrets encrypt/decrypt round trip", () => {
  it("decrypts back to the exact original credentials object", () => {
    const envelope = encryptTenantCredentials(SAMPLE, KEY);
    const decrypted = decryptTenantCredentials(envelope, KEY);
    expect(decrypted).toEqual(SAMPLE);
  });

  it("produces a different ciphertext each time (random IV)", () => {
    const envelopeA = encryptTenantCredentials(SAMPLE, KEY);
    const envelopeB = encryptTenantCredentials(SAMPLE, KEY);
    expect(envelopeA.iv).not.toBe(envelopeB.iv);
    expect(envelopeA.ciphertext).not.toBe(envelopeB.ciphertext);
  });

  it("fails to decrypt with the wrong key", () => {
    const envelope = encryptTenantCredentials(SAMPLE, KEY);
    const wrongKey = randomBytes(32).toString("hex");
    expect(() => decryptTenantCredentials(envelope, wrongKey)).toThrow();
  });

  it("fails to decrypt if the ciphertext was tampered with", () => {
    const envelope = encryptTenantCredentials(SAMPLE, KEY);
    const tampered = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -2) + "ff" };
    expect(() => decryptTenantCredentials(tampered, KEY)).toThrow();
  });

  it("rejects a key that isn't exactly 32 bytes", () => {
    expect(() => encryptTenantCredentials(SAMPLE, "tooshort")).toThrow();
  });
});
