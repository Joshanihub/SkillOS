import assert from "node:assert/strict";
import { test } from "node:test";
import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashOAuthClientSecret } from "@/lib/oauth-security";
import { POST } from "./route";

type Lookup = (...args: unknown[]) => Promise<unknown>;
type Transaction = <T>(callback: (tx: Record<string, unknown>) => Promise<T>) => Promise<T>;

const clientDelegate = prisma.oAuthClient as unknown as { findUnique: Lookup };
const refreshDelegate = prisma.oAuthRefreshToken as unknown as { findUnique: Lookup };
const transactionClient = prisma as unknown as { $transaction: Transaction };

function revokeRequest(body: Record<string, string>, authorization?: string): NextRequest {
  return new NextRequest("https://skillos.example/api/oauth/revoke", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}

test("revoking a valid OAuth access token records its JTI and revokes its grant family", async () => {
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalPublicUrl = process.env.NEXT_PUBLIC_URL;
  const originalClientLookup = clientDelegate.findUnique;
  const originalRefreshLookup = refreshDelegate.findUnique;
  const originalTransaction = transactionClient.$transaction;
  const secret = "oauth-revoke-test-signing-secret-at-least-32-bytes";
  process.env.AUTH_SECRET = secret;
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";
  clientDelegate.findUnique = async () => ({ clientId: "public-client", clientSecret: null });
  refreshDelegate.findUnique = async () => {
    throw new Error("Access token revocation must not fall through to the refresh-token lookup");
  };
  const upsertedJtis: string[] = [];
  let familyUpdateCount = 0;
  transactionClient.$transaction = async (callback) => callback({
    oAuthAccessTokenRevocation: {
      deleteMany: async () => ({ count: 0 }),
      upsert: async (args: unknown) => {
        const jti = (args as { where: { jti: string } }).where.jti;
        upsertedJtis.push(jti);
        return {};
      },
    },
    oAuthRefreshToken: {
      updateMany: async () => {
        familyUpdateCount += 1;
        return { count: 1 };
      },
    },
  });

  try {
    const token = await new SignJWT({ client_id: "public-client", family_id: "grant-family" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("https://skillos.example")
      .setAudience("https://skillos.example/api/mcp")
      .setSubject("oauth-user")
      .setJti("access-jti")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode(secret));

    const response = await POST(revokeRequest({ token, client_id: "public-client" }));
    assert.equal(response.status, 200);
    assert.deepEqual(upsertedJtis.sort(), ["access-jti", "family:grant-family"]);
    assert.equal(familyUpdateCount, 1);
  } finally {
    clientDelegate.findUnique = originalClientLookup;
    refreshDelegate.findUnique = originalRefreshLookup;
    transactionClient.$transaction = originalTransaction;
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
  }
});

test("revocation authenticates clients and reports a database outage instead of false success", async () => {
  const originalClientLookup = clientDelegate.findUnique;
  const originalRefreshLookup = refreshDelegate.findUnique;
  const originalConsoleError = console.error;
  const secret = "client-secret-to-verify";
  let refreshLookups = 0;
  clientDelegate.findUnique = async () => ({ clientId: "confidential-client", clientSecret: hashOAuthClientSecret(secret) });
  console.error = () => undefined;
  refreshDelegate.findUnique = async () => {
    refreshLookups += 1;
    throw new Error("database unavailable");
  };

  try {
    const invalidClient = await POST(revokeRequest({
      token: "opaque-refresh-token",
      client_id: "confidential-client",
      client_secret: "wrong-secret",
    }));
    assert.equal(invalidClient.status, 401);
    assert.equal(refreshLookups, 0);

    const validClient = await POST(revokeRequest({
      token: "opaque-refresh-token",
      client_id: "confidential-client",
      client_secret: secret,
    }));
    assert.equal(validClient.status, 503);
    assert.equal(refreshLookups, 1);
  } finally {
    clientDelegate.findUnique = originalClientLookup;
    refreshDelegate.findUnique = originalRefreshLookup;
    console.error = originalConsoleError;
  }
});

test("unknown refresh tokens return the RFC 7009 success status after client authentication", async () => {
  const originalClientLookup = clientDelegate.findUnique;
  const originalRefreshLookup = refreshDelegate.findUnique;
  clientDelegate.findUnique = async () => ({ clientId: "public-client", clientSecret: null });
  refreshDelegate.findUnique = async () => null;

  try {
    const response = await POST(revokeRequest({ token: "not-a-token", client_id: "public-client", token_type_hint: "future-token-type" }));
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "");
  } finally {
    clientDelegate.findUnique = originalClientLookup;
    refreshDelegate.findUnique = originalRefreshLookup;
  }
});
