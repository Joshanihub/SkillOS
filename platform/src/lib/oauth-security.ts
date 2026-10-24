import { createHash, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";

export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const OAUTH_REFRESH_TOKEN_TTL_DAYS = 30;

export interface OAuthClientCredentials {
  clientId: string | null;
  clientSecret: string | null;
  malformed: boolean;
}

const OAUTH_CLIENT_SECRET_HASH_PREFIX = "sha256-v1$";

export function hashOAuthClientSecret(secret: string): string {
  return `${OAUTH_CLIENT_SECRET_HASH_PREFIX}${createHash("sha256").update(secret).digest("hex")}`;
}

function decodeBasicCredentials(authorization: string): { clientId: string; clientSecret: string } | null {
  const match = authorization.match(/^Basic\s+([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) return null;

  try {
    const decoded = Buffer.from(match[1], "base64").toString("utf8");
    const separator = decoded.indexOf(":");
    if (separator <= 0) return null;
    return {
      clientId: decoded.slice(0, separator),
      clientSecret: decoded.slice(separator + 1),
    };
  } catch {
    return null;
  }
}

/** Read client credentials from form/JSON fields or HTTP Basic without logging them. */
export function parseOAuthClientCredentials(input: {
  authorization: string | null;
  clientId: string | undefined;
  clientSecret: string | undefined;
}): OAuthClientCredentials {
  const authorization = input.authorization?.trim() ?? "";
  if (authorization && !/^Basic\s/i.test(authorization)) {
    return { clientId: input.clientId ?? null, clientSecret: input.clientSecret ?? null, malformed: true };
  }

  if (authorization) {
    const basic = decodeBasicCredentials(authorization);
    if (!basic || input.clientSecret !== undefined ||
      (input.clientId && input.clientId !== basic.clientId)) {
      return { clientId: input.clientId ?? null, clientSecret: input.clientSecret ?? null, malformed: true };
    }
    return { clientId: basic.clientId, clientSecret: basic.clientSecret, malformed: false };
  }

  return {
    clientId: input.clientId ?? null,
    clientSecret: input.clientSecret ?? null,
    malformed: false,
  };
}

/** Public clients use no secret; confidential registrations require a matching secret. */
export function isOAuthClientAuthenticated(
  expectedClientId: string,
  registeredSecret: string | null,
  credentials: OAuthClientCredentials,
): boolean {
  if (credentials.malformed || credentials.clientId !== expectedClientId) return false;
  if (registeredSecret === null) return credentials.clientSecret === null;
  if (credentials.clientSecret === null) return false;

  const expected = Buffer.from(registeredSecret.startsWith(OAUTH_CLIENT_SECRET_HASH_PREFIX)
    ? registeredSecret.slice(OAUTH_CLIENT_SECRET_HASH_PREFIX.length)
    : registeredSecret);
  const received = Buffer.from(registeredSecret.startsWith(OAUTH_CLIENT_SECRET_HASH_PREFIX)
    ? createHash("sha256").update(credentials.clientSecret).digest("hex")
    : credentials.clientSecret);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function supportsOAuthGrant(serializedGrantTypes: string, grantType: string): boolean {
  try {
    const grantTypes: unknown = JSON.parse(serializedGrantTypes);
    return Array.isArray(grantTypes) && grantTypes.every((value) => typeof value === "string") && grantTypes.includes(grantType);
  } catch {
    return false;
  }
}

export function isSafeOAuthRedirectUri(value: string): boolean {
  try {
    if (!value || value !== value.trim()) return false;
    const url = new URL(value);
    if (!url.protocol || url.username || url.password || url.hash) return false;
    if (url.protocol === "https:") return Boolean(url.hostname);
    if (url.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (["javascript:", "data:", "file:", "vbscript:", "ftp:", "ws:", "wss:", "blob:"].includes(url.protocol.toLowerCase())) return false;
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) &&
      Boolean(url.hostname);
  } catch {
    return false;
  }
}

/** Match registered redirects exactly, except for loopback ports per RFC 8252. */
export function isRegisteredOAuthRedirectUriAllowed(serializedUris: string, requested: string): boolean {
  if (!isSafeOAuthRedirectUri(requested)) return false;
  try {
    const registeredUris: unknown = JSON.parse(serializedUris);
    if (!Array.isArray(registeredUris) || !registeredUris.every((uri) => typeof uri === "string")) return false;
    return registeredUris.some((registeredUri) => {
      if (!isSafeOAuthRedirectUri(registeredUri)) return false;
      if (registeredUri === requested) return true;

      const registeredUrl = new URL(registeredUri);
      const requestedUrl = new URL(requested);
      return ["127.0.0.1", "localhost", "[::1]"].includes(registeredUrl.hostname) &&
        registeredUrl.hostname === requestedUrl.hostname &&
        registeredUrl.protocol === "http:" && requestedUrl.protocol === "http:" &&
        registeredUrl.pathname === requestedUrl.pathname &&
        registeredUrl.search === requestedUrl.search;
    });
  } catch {
    return false;
  }
}

const SUPPORTED_OAUTH_SCOPES = new Set(["openid", "profile", "email", "mcp:read", "mcp:write", "mcp:admin"]);

export function areSupportedOAuthScopes(scope: string): boolean {
  const requestedScopes = scope.split(/\s+/).filter(Boolean);
  return requestedScopes.length > 0 && requestedScopes.every((entry) => SUPPORTED_OAUTH_SCOPES.has(entry));
}

/** Prisma user predicate that excludes a revoked access token or grant family. */
export function activeOAuthTokenUserWhere(input: {
  userId: string;
  jti?: string;
  familyId?: string;
  now?: Date;
}): Prisma.UserWhereInput {
  const tokenConditions = [
    ...(input.jti ? [{ jti: input.jti }] : []),
    ...(input.familyId ? [{ familyId: input.familyId }] : []),
  ];
  return {
    id: input.userId,
    ...(tokenConditions.length > 0
      ? {
          oauthAccessTokenRevocations: {
            none: {
              expiresAt: { gt: input.now ?? new Date() },
              OR: tokenConditions,
            },
          },
        }
      : {}),
  };
}

export function isValidS256CodeChallenge(challenge: string | null, method: string | null): challenge is string {
  return method === "S256" && typeof challenge === "string" && /^[A-Za-z0-9_-]{43}$/.test(challenge);
}

export function verifyS256CodeVerifier(codeVerifier: string, codeChallenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier) || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) return false;
  const computed = createHash("sha256").update(codeVerifier).digest("base64url");
  const expected = Buffer.from(codeChallenge);
  const actual = Buffer.from(computed);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
