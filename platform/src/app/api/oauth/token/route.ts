/**
 * OAuth 2.0 Token Endpoint
 * POST /api/oauth/token
 *
 * Exchanges an authorization code for an access token (+ optional refresh token).
 * Verifies PKCE code_verifier, validates client, issues a signed JWT access token.
 *
 * The access token is accepted by /api/mcp as a Bearer token,
 * giving the MCP client scoped access to SkillOS Labs Inc tools.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { randomBytes, randomUUID } from "crypto";
import { resolveEffectivePlan } from "@/lib/plan-registry";
import { effectivePlanAfterOneOffPaystackExpiry } from "@/lib/subscription-lifecycle";
import { SignJWT } from "jose";
import { isAccountActive } from "@/lib/account-status";
import { revokeOAuthTokenFamily } from "@/lib/oauth-token-state";
import {
  isOAuthClientAuthenticated,
  OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  OAUTH_REFRESH_TOKEN_TTL_DAYS,
  parseOAuthClientCredentials,
  supportsOAuthGrant,
  verifyS256CodeVerifier,
} from "@/lib/oauth-security";

export const dynamic = "force-dynamic";


function scopeForRole(scope: string, role: string): string {
  if (role === "admin" || role === "platform_owner") return scope;
  return scope.split(/\s+/).filter((entry) => entry && entry !== "mcp:admin").join(" ");
}

// ─── JWT Signing ─────────────────────────────────────────────────────────────

async function signAccessToken({
  userId,
  clientId,
  scope,
  role,
  plan,
  familyId,
}: {
  userId: string;
  clientId: string;
  scope: string;
  role: string;
  plan: string;
  familyId: string;
}): Promise<string> {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  const signingKey = secret ? new TextEncoder().encode(secret) : null;
  if (!signingKey || signingKey.byteLength < 32) {
    throw new Error("OAuth token signing secret is missing or too short.");
  }

  const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
  return new SignJWT({
    sub: userId,
    client_id: clientId,
    scope,
    role,
    plan,
    family_id: familyId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(base)
    .setAudience(`${base}/api/mcp`)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${OAUTH_ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(signingKey);
}

const TOKEN_RESPONSE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
};
const MAX_TOKEN_REQUEST_BYTES = 16 * 1024;

function oauthError(error: string, description: string, status: number): NextResponse {
  return NextResponse.json({ error, error_description: description }, { status, headers: TOKEN_RESPONSE_HEADERS });
}

async function readTokenRequest(req: NextRequest): Promise<Record<string, string> | null> {
  const contentType = req.headers.get("content-type") ?? "";
  const declaredLength = req.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_TOKEN_REQUEST_BYTES) return null;
  let body: unknown;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_TOKEN_REQUEST_BYTES) return null;
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = new URLSearchParams(rawBody);
      const entries = Array.from(form.entries());
      if (new Set(entries.map(([key]) => key)).size !== entries.length) return null;
      body = Object.fromEntries(entries);
    } else {
      body = JSON.parse(rawBody) as unknown;
    }
  } catch {
    return null;
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = Object.entries(body);
  if (fields.some(([key, value]) => !/^[a-z_]{1,64}$/.test(key) || typeof value !== "string" || value.length > 8192)) return null;
  return Object.fromEntries(fields) as Record<string, string>;
}

async function loadAndAuthenticateClient(req: NextRequest, body: Record<string, string>, clientId: string | null) {
  const credentials = parseOAuthClientCredentials({
    authorization: req.headers.get("authorization"),
    clientId: body.client_id ?? clientId ?? undefined,
    clientSecret: body.client_secret,
  });
  if (!credentials.clientId) return { client: null, error: oauthError("invalid_client", "A registered client_id is required", 401) };

  let client: { clientId: string; clientSecret: string | null; grantTypes: string } | null;
  try {
    client = await prisma.oAuthClient.findUnique({
      where: { clientId: credentials.clientId },
      select: { clientId: true, clientSecret: true, grantTypes: true },
    });
  } catch {
    return { client: null, error: oauthError("server_error", "OAuth client lookup is temporarily unavailable", 503) };
  }
  if (!client || !isOAuthClientAuthenticated(client.clientId, client.clientSecret, credentials)) {
    return { client: null, error: oauthError("invalid_client", "Client authentication failed", 401) };
  }
  return { client, error: null };
}

// ─── Route Handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const body = await readTokenRequest(req);
  if (!body) return oauthError("invalid_request", "Token request body must be a valid object of string fields", 400);

  const { grant_type: grantType, code, redirect_uri: redirectUri, code_verifier: codeVerifier, refresh_token: refreshToken } = body;
  if (grantType !== "authorization_code" && grantType !== "refresh_token") {
    return oauthError("unsupported_grant_type", "Only authorization_code and refresh_token are supported", 400);
  }

  const authenticated = await loadAndAuthenticateClient(req, body, body.client_id ?? null);
  if (authenticated.error || !authenticated.client) return authenticated.error;
  const client = authenticated.client;
  if (!supportsOAuthGrant(client.grantTypes, grantType)) {
    return oauthError("unauthorized_client", "Client is not registered for this grant type", 400);
  }

  if (grantType === "authorization_code") {
    if (!code || !redirectUri) {
      return oauthError("invalid_request", "code and redirect_uri are required", 400);
    }

    let authCode;
    try {
      authCode = await prisma.oAuthAuthorizationCode.findUnique({
        where: { code },
        include: {
          user: {
            select: {
              role: true,
              accountStatus: true,
              platformOwnership: { select: { id: true } },
              subscription: { select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true } },
              accessOverrides: {
                where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
                orderBy: { createdAt: "desc" }, take: 1, select: { plan: true },
              },
            },
          },
        },
      });
    } catch {
      return oauthError("server_error", "Authorization code lookup is temporarily unavailable", 503);
    }

    if (!authCode || authCode.clientId !== client.clientId || authCode.redirectUri !== redirectUri) {
      return oauthError("invalid_grant", "Authorization code, client_id, or redirect_uri is invalid", 400);
    }
    const now = new Date();
    if (authCode.expiresAt <= now) {
      return oauthError("invalid_grant", "Authorization code expired", 400);
    }
    if (!isAccountActive(authCode.user?.accountStatus)) {
      return oauthError("invalid_grant", "The account is not active", 400);
    }
    if (!authCode.codeChallenge || authCode.codeChallengeMethod !== "S256") {
      return oauthError("invalid_grant", "Restart authorization with S256 PKCE", 400);
    }
    if (!codeVerifier) return oauthError("invalid_grant", "code_verifier is required", 400);
    if (!verifyS256CodeVerifier(codeVerifier, authCode.codeChallenge)) {
      return oauthError("invalid_grant", "PKCE verification failed", 400);
    }

    const role = authCode.user?.platformOwnership ? "platform_owner" : authCode.user?.role ?? "user";
    const purchasedPlan = effectivePlanAfterOneOffPaystackExpiry(authCode.user?.subscription);
    const plan = resolveEffectivePlan(purchasedPlan, authCode.user?.accessOverrides[0]?.plan);
    const effectiveScope = scopeForRole(authCode.scope, role);
    const tokenFamilyId = randomUUID();
    let accessToken: string;
    try {
      accessToken = await signAccessToken({
        userId: authCode.userId,
        clientId: client.clientId,
        scope: effectiveScope,
        role,
        plan,
        familyId: tokenFamilyId,
      });
    } catch (error) {
      console.error("[oauth/token] Access token signing failed", { errorType: error instanceof Error ? error.name : "unknown" });
      return oauthError("server_error", "Token signing is temporarily unavailable", 503);
    }

    const issueRefreshToken = supportsOAuthGrant(client.grantTypes, "refresh_token");
    const refreshTokenValue = issueRefreshToken ? randomBytes(48).toString("hex") : null;
    try {
      const consumed = await prisma.$transaction(async (tx) => {
        const result = await tx.oAuthAuthorizationCode.deleteMany({
          where: { id: authCode.id, code, clientId: client.clientId, redirectUri, expiresAt: { gt: now } },
        });
        if (result.count !== 1) return false;
        if (refreshTokenValue) {
          await tx.oAuthRefreshToken.create({
            data: {
              token: refreshTokenValue,
              clientId: client.clientId,
              userId: authCode.userId,
              familyId: tokenFamilyId,
              scope: effectiveScope,
              expiresAt: new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
            },
          });
        }
        return true;
      });
      if (!consumed) return oauthError("invalid_grant", "Authorization code has already been used or expired", 400);
    } catch (error) {
      console.error("[oauth/token] Authorization code consumption failed", { errorType: error instanceof Error ? error.name : "unknown" });
      return oauthError("server_error", "Token issuance is temporarily unavailable; retry authorization", 503);
    }

    return NextResponse.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
      ...(refreshTokenValue ? { refresh_token: refreshTokenValue } : {}),
      scope: effectiveScope,
    }, { headers: TOKEN_RESPONSE_HEADERS });
  }

  if (!refreshToken) return oauthError("invalid_request", "refresh_token is required", 400);

  let storedToken;
  try {
    storedToken = await prisma.oAuthRefreshToken.findUnique({
      where: { token: refreshToken },
      include: {
        user: {
          select: {
            role: true,
            accountStatus: true,
            platformOwnership: { select: { id: true } },
            subscription: { select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true } },
            accessOverrides: {
              where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
              orderBy: { createdAt: "desc" }, take: 1, select: { plan: true },
            },
          },
        },
      },
    });
  } catch {
    return oauthError("server_error", "Refresh token lookup is temporarily unavailable", 503);
  }

  const now = new Date();
  if (!storedToken || storedToken.clientId !== client.clientId || storedToken.expiresAt <= now) {
    return oauthError("invalid_grant", "Refresh token is invalid, expired, or revoked", 400);
  }
  if (storedToken.revokedAt) {
    try {
      await prisma.$transaction(async (tx) => {
        await revokeOAuthTokenFamily(tx, {
          familyId: storedToken.familyId,
          clientId: client.clientId,
          userId: storedToken.userId,
          now,
        });
      });
    } catch (error) {
      console.error("[oauth/token] Refresh-token replay containment failed", { errorType: error instanceof Error ? error.name : "unknown" });
      return oauthError("server_error", "Refresh-token replay containment is temporarily unavailable", 503);
    }
    return oauthError("invalid_grant", "Refresh token was already used; authorize again to protect this session", 400);
  }
  if (!isAccountActive(storedToken.user?.accountStatus)) {
    return oauthError("invalid_grant", "The account is not active", 400);
  }

  const role = storedToken.user?.platformOwnership ? "platform_owner" : storedToken.user?.role ?? "user";
  const purchasedPlan = effectivePlanAfterOneOffPaystackExpiry(storedToken.user?.subscription);
  const plan = resolveEffectivePlan(purchasedPlan, storedToken.user?.accessOverrides[0]?.plan);
  const effectiveScope = scopeForRole(storedToken.scope, role);
  let accessToken: string;
  try {
    accessToken = await signAccessToken({
      userId: storedToken.userId,
      clientId: client.clientId,
      scope: effectiveScope,
      role,
      plan,
      familyId: storedToken.familyId,
    });
  } catch (error) {
    console.error("[oauth/token] Access token signing failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return oauthError("server_error", "Token signing is temporarily unavailable", 503);
  }

  const rotatedRefreshToken = randomBytes(48).toString("hex");
  try {
    const rotated = await prisma.$transaction(async (tx) => {
      const result = await tx.oAuthRefreshToken.updateMany({
        where: { id: storedToken.id, clientId: client.clientId, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (result.count !== 1) {
        await revokeOAuthTokenFamily(tx, {
          familyId: storedToken.familyId,
          clientId: client.clientId,
          userId: storedToken.userId,
          now,
        });
        return false;
      }
      await tx.oAuthRefreshToken.create({
        data: {
          token: rotatedRefreshToken,
          clientId: client.clientId,
          userId: storedToken.userId,
          familyId: storedToken.familyId,
          scope: effectiveScope,
          expiresAt: new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
        },
      });
      return true;
    });
    if (!rotated) return oauthError("invalid_grant", "Refresh token has already been used or expired", 400);
  } catch (error) {
    console.error("[oauth/token] Refresh token rotation failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return oauthError("server_error", "Refresh token rotation is temporarily unavailable; retry the request", 503);
  }

  return NextResponse.json({
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: rotatedRefreshToken,
    scope: effectiveScope,
  }, { headers: TOKEN_RESPONSE_HEADERS });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}
