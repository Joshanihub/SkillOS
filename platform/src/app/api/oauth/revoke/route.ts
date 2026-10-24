/**
 * OAuth 2.0 Token Revocation (RFC 7009)
 * POST /api/oauth/revoke
 *
 * Revokes refresh-token families and OAuth access JWTs. Revocation state is
 * checked as part of resource-server user authorization.
 */

import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { revokeOAuthTokenFamily } from "@/lib/oauth-token-state";
import {
  isOAuthClientAuthenticated,
  parseOAuthClientCredentials,
} from "@/lib/oauth-security";

export const dynamic = "force-dynamic";

const MAX_REVOCATION_BODY_BYTES = 16 * 1024;

function oauthError(error: string, description: string, status: number): NextResponse {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
}

async function readRevocationRequest(req: NextRequest): Promise<Record<string, string> | null> {
  const declaredLength = req.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_REVOCATION_BODY_BYTES) return null;

  let body: unknown;
  try {
    const contentType = req.headers.get("content-type") ?? "";
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_REVOCATION_BODY_BYTES) return null;
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = new URLSearchParams(rawBody);
      const entries = Array.from(form.entries());
      if (new Set(entries.map(([name]) => name)).size !== entries.length) return null;
      body = Object.fromEntries(entries);
    } else if (contentType.includes("application/json")) {
      body = JSON.parse(rawBody) as unknown;
    } else {
      return null;
    }
  } catch {
    return null;
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const fields = Object.entries(body);
  if (fields.some(([name, value]) => !/^[a-z_]{1,64}$/.test(name) || typeof value !== "string" || value.length > 8192)) return null;
  return Object.fromEntries(fields) as Record<string, string>;
}

function oauthSigningKey(): Uint8Array | null {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret || new TextEncoder().encode(secret).byteLength < 32) return null;
  return new TextEncoder().encode(secret);
}

export async function POST(req: NextRequest): Promise<Response> {
  const body = await readRevocationRequest(req);
  if (!body) return oauthError("invalid_request", "Send a bounded JSON or form-encoded revocation request", 400);

  const token = body.token;
  if (!token) return oauthError("invalid_request", "token is required", 400);

  const credentials = parseOAuthClientCredentials({
    authorization: req.headers.get("authorization"),
    clientId: body.client_id,
    clientSecret: body.client_secret,
  });
  if (!credentials.clientId || credentials.malformed) {
    return oauthError("invalid_client", "A registered client must authenticate this request", 401);
  }

  let client: { clientId: string; clientSecret: string | null } | null;
  try {
    client = await prisma.oAuthClient.findUnique({
      where: { clientId: credentials.clientId },
      select: { clientId: true, clientSecret: true },
    });
  } catch {
    return oauthError("server_error", "OAuth client lookup is temporarily unavailable", 503);
  }
  if (!client || !isOAuthClientAuthenticated(client.clientId, client.clientSecret, credentials)) {
    return oauthError("invalid_client", "Client authentication failed", 401);
  }

  const now = new Date();
  if (token.split(".").length === 3) {
    const signingKey = oauthSigningKey();
    if (!signingKey) {
      return oauthError("server_error", "Access-token revocation is temporarily unavailable", 503);
    }

    let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"] | null = null;
    try {
      const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
      ({ payload } = await jwtVerify(token, signingKey, {
        issuer: base,
        audience: `${base}/api/mcp`,
      }));
    } catch {
      // Invalid or expired JWTs are searched as opaque refresh-token values below.
    }

    if (payload?.client_id === client.clientId) {
      const userId = typeof payload.sub === "string" ? payload.sub : null;
      const jti = typeof payload.jti === "string" ? payload.jti : null;
      const expiresAt = typeof payload.exp === "number" ? new Date(payload.exp * 1000) : null;
      const familyId = typeof payload.family_id === "string" ? payload.family_id : null;
      if (!userId || !jti || !expiresAt || expiresAt <= now) {
        return oauthError("unsupported_token_type", "This legacy access token cannot be revoked individually; obtain a new token", 400);
      }

      try {
        await prisma.$transaction(async (tx) => {
          if (familyId) {
            await revokeOAuthTokenFamily(tx, {
              familyId,
              clientId: client.clientId,
              userId,
              now,
            });
          } else {
            await tx.oAuthAccessTokenRevocation.deleteMany({ where: { expiresAt: { lte: now } } });
          }
          await tx.oAuthAccessTokenRevocation.upsert({
            where: { jti },
            create: { jti, familyId: null, clientId: client.clientId, userId, expiresAt, revokedAt: now },
            update: { expiresAt, revokedAt: now },
          });
        });
      } catch (error) {
        console.error("[oauth/revoke] Access-token revocation failed", { errorType: error instanceof Error ? error.name : "unknown" });
        return oauthError("server_error", "Token revocation is temporarily unavailable", 503);
      }
      return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
    }
  }

  try {
    const refreshToken = await prisma.oAuthRefreshToken.findUnique({
      where: { token },
      select: { clientId: true, userId: true, familyId: true, expiresAt: true },
    });
    if (refreshToken?.clientId === client.clientId && refreshToken.expiresAt > now) {
      await prisma.$transaction((tx) => revokeOAuthTokenFamily(tx, {
        familyId: refreshToken.familyId,
        clientId: client.clientId,
        userId: refreshToken.userId,
        now,
      }));
    }
  } catch (error) {
    console.error("[oauth/revoke] Refresh-token revocation failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return oauthError("server_error", "Token revocation is temporarily unavailable", 503);
  }

  // RFC 7009 requires the same success response for unknown or already-revoked tokens.
  return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}
