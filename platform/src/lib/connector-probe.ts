import "server-only";

import { decryptConnectorConfig, isConnectorEncryptionConfigured } from "@/lib/connector-crypto";
import { probeDatabaseConnection, type SupportedDatabaseSlug } from "@/lib/db-probe";
import { prisma } from "@/lib/prisma";

export type ConnectorVerificationLevel = "provider_verified" | "format_validated";

export type StoredConnectorProbeResult =
  | { ok: true; testedAt: Date; verificationLevel: ConnectorVerificationLevel; message: string }
  | { ok: false; status: number; code: string; message: string };

function failedProbe(status: number, code: string, message: string): StoredConnectorProbeResult {
  return { ok: false, status, code, message };
}

/**
 * Verifies a caller-owned stored connector without returning its credential.
 *
 * Failure modes:
 * - Never attempts a provider request without a live, owner-bound credential.
 * - Returns sanitized provider failures; credentials and connection strings are
 *   never logged or included in the response.
 * - Unsupported providers receive only a credential-format check, explicitly
 *   marked as such rather than a fabricated connectivity result.
 */
export async function probeStoredConnector(input: { userId: string; slug: string }): Promise<StoredConnectorProbeResult> {
  const connector = await prisma.connector.findUnique({ where: { slug: input.slug } });
  if (!connector || connector.status !== "active") {
    return failedProbe(404, "CONNECTOR_NOT_FOUND", "Connector not found or inactive.");
  }

  const connection = await prisma.userConnector.findUnique({
    where: { userId_connectorId: { userId: input.userId, connectorId: connector.id } },
  });
  if (!connection || connection.revokedAt) {
    return failedProbe(404, "CREDENTIAL_NOT_FOUND", "No active credential is stored for this connector.");
  }
  if (!isConnectorEncryptionConfigured()) {
    return failedProbe(503, "ENCRYPTION_UNAVAILABLE", "Connector encryption is not configured on this platform instance.");
  }

  let secret: string;
  try {
    secret = decryptConnectorConfig(connection.encryptedConfig).secret || "";
  } catch {
    return failedProbe(500, "CREDENTIAL_DECRYPT_FAILED", "Stored connector credentials could not be decrypted.");
  }
  if (!secret) return failedProbe(400, "CREDENTIAL_EMPTY", "The stored credential is empty.");

  let verificationLevel: ConnectorVerificationLevel = "provider_verified";
  let message: string;
  try {
    switch (connector.slug) {
      case "github": {
        const response = await fetch("https://api.github.com/user", {
          headers: { Authorization: `Bearer ${secret}`, "User-Agent": "SkillOS Labs Inc-Connector/1.0", Accept: "application/vnd.github+json" },
          signal: AbortSignal.timeout(5_000),
        });
        if (!response.ok) return failedProbe(400, "PROVIDER_REJECTED", `GitHub rejected the credential (HTTP ${response.status}). Verify token scopes.`);
        message = "GitHub credential was verified.";
        break;
      }
      case "slack": {
        const response = await fetch("https://slack.com/api/auth.test", {
          method: "POST",
          headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(5_000),
        });
        const body = await response.json().catch(() => null) as { ok?: unknown } | null;
        if (!response.ok || body?.ok !== true) return failedProbe(400, "PROVIDER_REJECTED", "Slack rejected the credential. Verify the token and workspace authorization.");
        message = "Slack credential was verified.";
        break;
      }
      case "resend": {
        const response = await fetch("https://api.resend.com/api-keys", {
          headers: { Authorization: `Bearer ${secret}` },
          signal: AbortSignal.timeout(5_000),
        });
        if (!response.ok) return failedProbe(400, "PROVIDER_REJECTED", `Resend rejected the credential (HTTP ${response.status}).`);
        message = "Resend credential was verified.";
        break;
      }
      case "postgresql":
      case "supabase":
      case "neon":
      case "planetscale": {
        const result = await probeDatabaseConnection(connector.slug as SupportedDatabaseSlug, secret);
        if (!result.ok) return failedProbe(400, "PROVIDER_REJECTED", result.error || "Database connectivity probe failed.");
        message = `Database credential was verified${result.latencyMs !== undefined ? ` (${result.latencyMs}ms)` : ""}.`;
        break;
      }
      default:
        if (secret.length < 8) return failedProbe(400, "CREDENTIAL_INVALID", "The credential appears too short to be valid.");
        verificationLevel = "format_validated";
        message = "Credential format passed basic validation; no provider-specific probe exists for this connector.";
    }
  } catch {
    return failedProbe(502, "PROVIDER_UNAVAILABLE", "The provider could not be reached for verification.");
  }

  const testedAt = new Date();
  await prisma.userConnector.update({
    where: { id: connection.id },
    data: { testedAt, verificationLevel },
  });
  return { ok: true, testedAt, verificationLevel, message };
}
