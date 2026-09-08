import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";

export function isConnectorEncryptionConfigured(): boolean {
  const value = process.env.CONNECTOR_ENCRYPTION_KEY;
  return Boolean(value && /^[a-fA-F0-9]{64}$/.test(value) && !/^0{64}$/i.test(value));
}

function encryptionKey(): Buffer {
  const value = process.env.CONNECTOR_ENCRYPTION_KEY;
  if (!isConnectorEncryptionConfigured() || !value) {
    throw new Error("CONNECTOR_ENCRYPTION_KEY must be a unique 64-character hexadecimal value.");
  }
  return Buffer.from(value, "hex");
}

/** Encrypts connector configuration; the result is safe to persist but never log. */
export function encryptConnectorConfig(config: Record<string, string>): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(config), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), ciphertext.toString("base64url"), tag.toString("base64url")].join(".");
}

/** For server-side connector executors only. Never return decrypted data to a client. */
export function decryptConnectorConfig(payload: string): Record<string, string> {
  const [version, ivValue, ciphertextValue, tagValue] = payload.split(".");
  if (version !== "v1" || !ivValue || !ciphertextValue || !tagValue) throw new Error("Invalid encrypted connector configuration.");
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(ivValue, "base64url"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(ciphertextValue, "base64url")), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8")) as Record<string, string>;
}
