import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { TenantIntegrationCredentials } from "@petgroom/shared";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // recommended for GCM

/**
 * Tenant integration credentials (HubSpot token, Google Calendar refresh
 * token, Vapi/Stripe/Twilio/Resend keys) are stored on the Tenant document
 * only in this encrypted envelope form — never as plaintext, never logged.
 * Encrypted with TENANT_SECRETS_ENCRYPTION_KEY (platform-level, one key for
 * all tenants; rotating it requires re-encrypting every tenant document).
 */
export interface EncryptedSecretsEnvelope {
  iv: string; // hex
  authTag: string; // hex
  ciphertext: string; // hex
}

function getKey(hexKey: string): Buffer {
  const key = Buffer.from(hexKey, "hex");
  if (key.length !== 32) {
    throw new Error("TENANT_SECRETS_ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex chars)");
  }
  return key;
}

export function encryptTenantCredentials(
  credentials: TenantIntegrationCredentials,
  encryptionKeyHex: string,
): EncryptedSecretsEnvelope {
  const key = getKey(encryptionKeyHex);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(credentials), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
    ciphertext: ciphertext.toString("hex"),
  };
}

export function decryptTenantCredentials(
  envelope: EncryptedSecretsEnvelope,
  encryptionKeyHex: string,
): TenantIntegrationCredentials {
  const key = getKey(encryptionKeyHex);
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(envelope.iv, "hex"));
  decipher.setAuthTag(Buffer.from(envelope.authTag, "hex"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "hex")),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString("utf8")) as TenantIntegrationCredentials;
}
