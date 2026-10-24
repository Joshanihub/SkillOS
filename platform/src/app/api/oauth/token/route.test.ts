import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashOAuthClientSecret } from "@/lib/oauth-security";
import { POST } from "./route";

type Lookup = (...args: unknown[]) => Promise<unknown>;
type Transaction = <T>(callback: (tx: Record<string, unknown>) => Promise<T>) => Promise<T>;

const clientDelegate = prisma.oAuthClient as unknown as { findUnique: Lookup };
const codeDelegate = prisma.oAuthAuthorizationCode as unknown as { findUnique: Lookup };
const refreshDelegate = prisma.oAuthRefreshToken as unknown as { findUnique: Lookup };
const transactionClient = prisma as unknown as { $transaction: Transaction };

function activeAuthorizationCode() {
  return {
    id: "authorization-code-row",
    code: "authorization-code-value",
    clientId: "confidential-client",
    redirectUri: "https://client.example/callback",
    scope: "openid mcp:read",
    codeChallenge: null,
    codeChallengeMethod: null,
    expiresAt: new Date(Date.now() + 60_000),
    userId: "oauth-user",
    user: {
      role: "user",
      accountStatus: "active",
      platformOwnership: null,
      subscription: null,
      accessOverrides: [],
    },
  };
}

function tokenRequest(body: Record<string, string>, authorization?: string): NextRequest {
  return new NextRequest("https://skillos.example/api/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}

test("public OAuth clients cannot redeem a legacy authorization code without S256 PKCE", async () => {
  const originalClientLookup = clientDelegate.findUnique;
  const originalCodeLookup = codeDelegate.findUnique;
  clientDelegate.findUnique = async () => ({ clientId: "public-client", clientSecret: null, grantTypes: '["authorization_code"]' });
  codeDelegate.findUnique = async () => ({
    ...activeAuthorizationCode(),
    clientId: "public-client",
  });

  try {
    const response = await POST(tokenRequest({
      grant_type: "authorization_code",
      client_id: "public-client",
      code: "authorization-code-value",
      redirect_uri: "https://client.example/callback",
    }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_grant");
  } finally {
    clientDelegate.findUnique = originalClientLookup;
    codeDelegate.findUnique = originalCodeLookup;
  }
});

test("confidential OAuth clients also cannot redeem an authorization code without S256 PKCE", async () => {
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalPublicUrl = process.env.NEXT_PUBLIC_URL;
  const originalClientLookup = clientDelegate.findUnique;
  const originalCodeLookup = codeDelegate.findUnique;
  const originalTransaction = transactionClient.$transaction;
  const clientSecret = "confidential-client-secret";
  let transactionCalls = 0;
  process.env.AUTH_SECRET = "oauth-token-test-signing-secret-at-least-32-bytes";
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";
  clientDelegate.findUnique = async () => ({
    clientId: "confidential-client",
    clientSecret: hashOAuthClientSecret(clientSecret),
    grantTypes: '["authorization_code"]',
  });
  codeDelegate.findUnique = async () => ({
    ...activeAuthorizationCode(),
    clientId: "confidential-client",
  });
  transactionClient.$transaction = async () => {
    transactionCalls += 1;
    throw new Error("An authorization code without PKCE must not be consumed.");
  };

  try {
    const basic = Buffer.from(`confidential-client:${clientSecret}`).toString("base64");
    const response = await POST(tokenRequest({
      grant_type: "authorization_code",
      client_id: "confidential-client",
      code: "authorization-code-value",
      redirect_uri: "https://client.example/callback",
    }, `Basic ${basic}`));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_grant");
    assert.equal(transactionCalls, 0);
  } finally {
    clientDelegate.findUnique = originalClientLookup;
    codeDelegate.findUnique = originalCodeLookup;
    transactionClient.$transaction = originalTransaction;
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
  }
});

test("authorization-code redemption fails closed when the one-time code was already consumed", async () => {
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalPublicUrl = process.env.NEXT_PUBLIC_URL;
  const originalClientLookup = clientDelegate.findUnique;
  const originalCodeLookup = codeDelegate.findUnique;
  const originalTransaction = transactionClient.$transaction;
  const secret = "oauth-token-test-signing-secret-at-least-32-bytes";
  const clientSecret = "confidential-client-secret";
  let consumeAttempts = 0;
  let refreshCreates = 0;
  process.env.AUTH_SECRET = secret;
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";
  clientDelegate.findUnique = async () => ({
    clientId: "confidential-client",
    clientSecret: hashOAuthClientSecret(clientSecret),
    grantTypes: '["authorization_code","refresh_token"]',
  });
  codeDelegate.findUnique = async () => ({
    ...activeAuthorizationCode(),
    codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    codeChallengeMethod: "S256",
  });
  transactionClient.$transaction = async (callback) => callback({
    oAuthAuthorizationCode: {
      deleteMany: async () => {
        consumeAttempts += 1;
        return { count: 0 };
      },
    },
    oAuthRefreshToken: {
      create: async () => {
        refreshCreates += 1;
        return {};
      },
    },
  });

  try {
    const basic = Buffer.from(`confidential-client:${clientSecret}`).toString("base64");
    const response = await POST(tokenRequest({
      grant_type: "authorization_code",
      client_id: "confidential-client",
      code: "authorization-code-value",
      redirect_uri: "https://client.example/callback",
      code_verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
    }, `Basic ${basic}`));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_grant");
    assert.equal(consumeAttempts, 1);
    assert.equal(refreshCreates, 0);
  } finally {
    clientDelegate.findUnique = originalClientLookup;
    codeDelegate.findUnique = originalCodeLookup;
    transactionClient.$transaction = originalTransaction;
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
  }
});

test("replayed refresh tokens revoke the remaining token family", async () => {
  const originalClientLookup = clientDelegate.findUnique;
  const originalRefreshLookup = refreshDelegate.findUnique;
  const originalTransaction = transactionClient.$transaction;
  let familyUpdates = 0;
  let familyMarkers = 0;
  clientDelegate.findUnique = async () => ({
    clientId: "confidential-client",
    clientSecret: null,
    grantTypes: '["authorization_code","refresh_token"]',
  });
  refreshDelegate.findUnique = async () => ({
    id: "refresh-row",
    token: "used-refresh-token",
    clientId: "confidential-client",
    userId: "oauth-user",
    familyId: "grant-family",
    scope: "mcp:read",
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: new Date(),
  });
  transactionClient.$transaction = async (callback) => callback({
    oAuthAccessTokenRevocation: {
      deleteMany: async () => ({ count: 0 }),
      upsert: async () => {
        familyMarkers += 1;
        return {};
      },
    },
    oAuthRefreshToken: {
      updateMany: async () => {
        familyUpdates += 1;
        return { count: 1 };
      },
    },
  });

  try {
    const response = await POST(tokenRequest({
      grant_type: "refresh_token",
      client_id: "confidential-client",
      refresh_token: "used-refresh-token",
    }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_grant");
    assert.equal(familyUpdates, 1);
    assert.equal(familyMarkers, 1);
  } finally {
    clientDelegate.findUnique = originalClientLookup;
    refreshDelegate.findUnique = originalRefreshLookup;
    transactionClient.$transaction = originalTransaction;
  }
});
