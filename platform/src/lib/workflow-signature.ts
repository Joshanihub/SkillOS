import { createHmac, timingSafeEqual } from "node:crypto";

export function signGitHubPayload(payload: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

export function matchesGitHubSignature(payload: string, secret: string | undefined, signature: string | null): boolean {
  if (!secret || !signature?.startsWith("sha256=")) return false;
  const expected = signGitHubPayload(payload, secret);
  return expected.length === signature.length && timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
