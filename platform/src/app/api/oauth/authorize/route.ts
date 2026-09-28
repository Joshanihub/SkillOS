/**
 * OAuth 2.0 Authorization Endpoint
 * GET /api/oauth/authorize
 *
 * Handles the Authorization Code + PKCE flow.
 * When Claude (or any MCP client) wants a user to sign in, it redirects here.
 * We redirect to NextAuth's sign-in page, then back here with a code.
 *
 * Flow:
 *   1. Client → GET /api/oauth/authorize?client_id=...&redirect_uri=...&code_challenge=...
 *   2. We validate params, store state, redirect to /login?oauth=1
 *   3. User signs in via GitHub/Google
 *   4. NextAuth session created → we redirect back to client with auth code
 *   5. Client POSTs code to /api/oauth/token for access token
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";

const SUPPORTED_SCOPES = new Set(["openid", "profile", "email", "mcp:read", "mcp:write", "mcp:admin"]);

function validateRedirectUri(clientRedirectUris: string, requested: string): boolean {
  try {
    const stored: string[] = JSON.parse(clientRedirectUris);
    return stored.some((uri) => {
      // Exact match
      if (uri === requested) return true;
      // RFC 8252 loopback: match any port on 127.0.0.1 / localhost
      const storedUrl = new URL(uri);
      const requestedUrl = new URL(requested);
      if (
        (storedUrl.hostname === "127.0.0.1" || storedUrl.hostname === "localhost") &&
        (requestedUrl.hostname === "127.0.0.1" || requestedUrl.hostname === "localhost") &&
        storedUrl.pathname === requestedUrl.pathname
      ) {
        return true;
      }
      return false;
    });
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const clientId = p.get("client_id");
  const redirectUri = p.get("redirect_uri");
  const responseType = p.get("response_type");
  const scope = p.get("scope") ?? "openid mcp:read";
  const state = p.get("state");
  const codeChallenge = p.get("code_challenge");
  const codeChallengeMethod = p.get("code_challenge_method");

  // Basic validation
  if (!clientId || !redirectUri || responseType !== "code") {
    return NextResponse.json(
      { error: "invalid_request", error_description: "client_id, redirect_uri, and response_type=code are required" },
      { status: 400 }
    );
  }

  if (codeChallenge && codeChallengeMethod !== "S256") {
    const errorUrl = new URL(redirectUri);
    errorUrl.searchParams.set("error", "invalid_request");
    errorUrl.searchParams.set("error_description", "Only S256 code_challenge_method is supported");
    if (state) errorUrl.searchParams.set("state", state);
    return NextResponse.redirect(errorUrl.toString());
  }

  // Look up client
  const client = await prisma.oAuthClient.findUnique({ where: { clientId } }).catch(() => null);
  if (!client) {
    return NextResponse.json(
      { error: "invalid_client", error_description: "Unknown client_id" },
      { status: 401 }
    );
  }

  // Validate redirect_uri
  if (!validateRedirectUri(client.redirectUris, redirectUri)) {
    return NextResponse.json(
      { error: "invalid_request", error_description: "redirect_uri does not match registered URIs" },
      { status: 400 }
    );
  }

  // Validate requested scopes
  const requestedScopes = scope.split(" ").filter(Boolean);
  const invalidScopes = requestedScopes.filter((s) => !SUPPORTED_SCOPES.has(s));
  if (invalidScopes.length > 0) {
    const errorUrl = new URL(redirectUri);
    errorUrl.searchParams.set("error", "invalid_scope");
    errorUrl.searchParams.set("error_description", `Unsupported scopes: ${invalidScopes.join(", ")}`);
    if (state) errorUrl.searchParams.set("state", state);
    return NextResponse.redirect(errorUrl.toString());
  }

  // Check if already authenticated
  const session = await auth();
  if (session?.user?.id) {
    // User already signed in — issue code immediately
    return issueAuthorizationCode({
      userId: session.user.id,
      clientId,
      redirectUri,
      scope,
      state,
      codeChallenge: codeChallenge ?? null,
      codeChallengeMethod: codeChallengeMethod ?? null,
    });
  }

  // Not signed in — redirect to login page, then back here
  const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
  const callbackUrl = `${base}/api/oauth/authorize?${p.toString()}`;
  const loginUrl = new URL("/login", base);
  loginUrl.searchParams.set("from", callbackUrl);
  loginUrl.searchParams.set("oauth", "1");
  loginUrl.searchParams.set("client_name", client.clientName);

  return NextResponse.redirect(loginUrl.toString());
}

async function issueAuthorizationCode({
  userId,
  clientId,
  redirectUri,
  scope,
  state,
  codeChallenge,
  codeChallengeMethod,
}: {
  userId: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string | null;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
}) {
  const code = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min

  await prisma.oAuthAuthorizationCode.create({
    data: {
      code,
      clientId,
      userId,
      redirectUri,
      scope,
      codeChallenge,
      codeChallengeMethod,
      expiresAt,
    },
  });

  const redirectUrl = new URL(redirectUri);
  redirectUrl.searchParams.set("code", code);
  if (state) redirectUrl.searchParams.set("state", state);

  return NextResponse.redirect(redirectUrl.toString());
}
