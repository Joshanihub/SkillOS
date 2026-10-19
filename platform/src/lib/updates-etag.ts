import { createHash } from "node:crypto";

/** Makes a private validator that changes when either identity or response changes. */
export function createUpdatesEtag(userId: string, responseBody: unknown): string {
  const digest = createHash("sha256")
    .update(JSON.stringify([userId, responseBody]))
    .digest("base64url");
  return `W/"${digest}"`;
}

export function ifNoneMatchMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((candidate) => {
    const normalized = candidate.trim();
    return normalized === "*" || normalized === etag || normalized.replace(/^W\//, "") === etag.replace(/^W\//, "");
  });
}
