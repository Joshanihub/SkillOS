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
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { resolveEffectivePlan } from "@/lib/plan-registry";
import { effectivePlanAfterOneOffPaystackExpiry } from "@/lib/subscription-lifecycle";
import { SignJWT, importJWK, type JWK } from "jose";

export const dynamic = "force-dynamic";

function scopeForRole(scope: string, role: string): string {
  if (role === "admin" || role === "platform_owner") return scope;
  return scope.split(/\s+/).filter((entry) => entry && entry !== "mcp:admin").join(" ");
}

// ─── PKCE Verification ───────────────────────────────────────────────────────

function verifyCodeVerifier(codeVerifier: string, codeChallenge: string, method: string): boolean {
  if (method === "S256") {
    const computed = createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");
    try {
      return timingSafeEqual(Buffer.from(computed), Buffer.from(codeChallenge));
    } catch {
      return false;
    }
  }
  return false;
}

// ─── JWT Signing ─────────────────────────────────────────────────────────────

async function signAccessToken({
  userId,
  clientId,
  scope,
  role,
  plan,
}: {
  userId: string;
  clientId: string;
  scope: string;
  role: string;
  plan: string;
}): Promise<string> {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );

  const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
  const expiresIn = 3600; // 1 hour

  return new SignJWT({
    sub: userId,
    client_id: clientId,
    scope,
    role,
    plan,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(base)
    .setAudience(`${base}/api/mcp`)
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(key);
}

// ─── Route Handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  let body: Record<string, string>;
  try {
    // Token endpoint accepts both JSON and form-encoded
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      body = Object.fromEntries(new URLSearchParams(text));
    } else {
      body = await req.json();
    }
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const { grant_type, code, redirect_uri, client_id, code_verifier, refresh_token } = body;

  // ── Authorization Code grant ──────────────────────────────────────────────
  if (grant_type === "authorization_code") {
    if (!code || !redirect_uri || !client_id) {
      return NextResponse.json(
        { error: "invalid_request", error_description: "code, redirect_uri, and client_id are required" },
        { status: 400 }
      );
    }

    // Look up the auth code
    const authCode = await prisma.oAuthAuthorizationCode.findUnique({
      where: { code },
      include: { user: { select: { role: true, platformOwnership: { select: { id: true } }, subscription: { select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true } }, accessOverrides: { where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: 1, select: { plan: true } } } } },
    }).catch(() => null);

    if (!authCode) {
      return NextResponse.json({ error: "invalid_grant", error_description: "Authorization code not found" }, { status: 400 });
    }

    // Check expiry
    if (authCode.expiresAt < new Date()) {
      await prisma.oAuthAuthorizationCode.delete({ where: { code } }).catch(() => { });
      return NextResponse.json({ error: "invalid_grant", error_description: "Authorization code expired" }, { status: 400 });
    }

    // Validate client_id and redirect_uri
    if (authCode.clientId !== client_id || authCode.redirectUri !== redirect_uri) {
      return NextResponse.json({ error: "invalid_grant", error_description: "client_id or redirect_uri mismatch" }, { status: 400 });
    }

    // Verify PKCE if code_challenge was stored
    if (authCode.codeChallenge) {
      if (!code_verifier) {
        return NextResponse.json({ error: "invalid_grant", error_description: "code_verifier required" }, { status: 400 });
      }
      const valid = verifyCodeVerifier(
        code_verifier,
        authCode.codeChallenge,
        authCode.codeChallengeMethod ?? "S256"
      );
      if (!valid) {
        return NextResponse.json({ error: "invalid_grant", error_description: "PKCE verification failed" }, { status: 400 });
      }
    }

    // Delete the code (single-use)
    await prisma.oAuthAuthorizationCode.delete({ where: { code } }).catch(() => { });

    const role = authCode.user?.platformOwnership ? "platform_owner" : authCode.user?.role ?? "user";
    const purchasedPlan = effectivePlanAfterOneOffPaystackExpiry(authCode.user?.subscription);
    const plan = resolveEffectivePlan(purchasedPlan, authCode.user?.accessOverrides[0]?.plan);
    const effectiveScope = scopeForRole(authCode.scope, role);

    // Sign access token
    const accessToken = await signAccessToken({
      userId: authCode.userId,
      clientId: client_id,
      scope: effectiveScope,
      role,
      plan,
    });

    // Issue refresh token
    const refreshTokenValue = randomBytes(48).toString("hex");
    await prisma.oAuthRefreshToken.create({
      data: {
        token: refreshTokenValue,
        clientId: client_id,
        userId: authCode.userId,
        scope: effectiveScope,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      },
    }).catch(() => { }); // Non-fatal if refresh token storage fails

    return NextResponse.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: refreshTokenValue,
      scope: effectiveScope,
    });
  }

  // ── Refresh Token grant ───────────────────────────────────────────────────
  if (grant_type === "refresh_token") {
    if (!refresh_token || !client_id) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const storedToken = await prisma.oAuthRefreshToken.findUnique({
      where: { token: refresh_token },
      include: { user: { select: { role: true, platformOwnership: { select: { id: true } }, subscription: { select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true } }, accessOverrides: { where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: 1, select: { plan: true } } } } },
    }).catch(() => null);

    if (!storedToken || storedToken.clientId !== client_id) {
      return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
    }
    if (storedToken.expiresAt < new Date() || storedToken.revokedAt) {
      return NextResponse.json({ error: "invalid_grant", error_description: "Refresh token expired or revoked" }, { status: 400 });
    }

    const role = storedToken.user?.platformOwnership ? "platform_owner" : storedToken.user?.role ?? "user";
    const purchasedPlan = effectivePlanAfterOneOffPaystackExpiry(storedToken.user?.subscription);
    const plan = resolveEffectivePlan(purchasedPlan, storedToken.user?.accessOverrides[0]?.plan);
    const effectiveScope = scopeForRole(storedToken.scope, role);

    const accessToken = await signAccessToken({
      userId: storedToken.userId,
      clientId: client_id,
      scope: effectiveScope,
      role,
      plan,
    });

    return NextResponse.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 3600,
      scope: effectiveScope,
    });
  }

  return NextResponse.json(
    { error: "unsupported_grant_type", error_description: `Unsupported grant_type: ${grant_type}` },
    { status: 400 }
  );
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
