import { createHash, randomBytes } from "node:crypto";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1_000;

/** Creates a high-entropy invitation token; only its SHA-256 digest is persisted. */
export function createInvitationSecret(): { token: string; tokenHash: string; expiresAt: Date } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInvitationToken(token), expiresAt: new Date(Date.now() + INVITATION_TTL_MS) };
}

/** Hashes a presented token for exact database lookup without retaining the bearer credential. */
export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function normalizeInvitationEmail(email: string): string {
  return email.trim().toLowerCase();
}
