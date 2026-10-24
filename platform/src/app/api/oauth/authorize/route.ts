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
import { validateUrlSafety } from "@/lib/security/ssrf-guard";
import {
  areSupportedOAuthScopes,
  isRegisteredOAuthRedirectUriAllowed,
  isSafeOAuthRedirectUri,
  isValidS256CodeChallenge,
  supportsOAuthGrant,
} from "@/lib/oauth-security";

export const dynamic = "force-dynamic";

const CIMD_MAX_RESPONSE_BYTES = 32 * 1024;

async function readBoundedJson(response: Response, maximumBytes: number): Promise<unknown> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && Number(declaredLength) > maximumBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("CIMD metadata response exceeds the configured size limit.");
  }

  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maximumBytes) {
      throw new Error("CIMD metadata response exceeds the configured size limit.");
    }
    return JSON.parse(text) as unknown;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) throw new Error("CIMD metadata response exceeds the configured size limit.");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const parameterNames = ["client_id", "redirect_uri", "response_type", "scope", "state", "code_challenge", "code_challenge_method"];
  if (parameterNames.some((name) => p.getAll(name).length > 1)) {
    return NextResponse.json({ error: "invalid_request", error_description: "OAuth parameters must not be repeated" }, { status: 400 });
  }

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

  // Look up client (supports pre-registered clients and CIMD URL-based client_ids)
  let client;
  try {
    client = await prisma.oAuthClient.findUnique({ where: { clientId } });
  } catch {
    return NextResponse.json({ error: "server_error", error_description: "OAuth client lookup is temporarily unavailable" }, { status: 503 });
  }

  // CIMD: Client Identity Metadata Document (draft-ietf-oauth-client-id-metadata-document)
  // Claude passes an HTTPS URL as client_id: e.g. https://claude.ai/oauth/client_metadata.json
  if (!client && clientId.startsWith("https://")) {
    try {
      const safety = validateUrlSafety(clientId);
      if (!safety.safe || new URL(clientId).protocol !== "https:") {
        return NextResponse.json({ error: "invalid_client", error_description: "Client metadata URL must be a safe public HTTPS URL" }, { status: 400 });
      }
      const res = await fetch(clientId, {
        headers: { Accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const parsedMetadata = await readBoundedJson(res, CIMD_MAX_RESPONSE_BYTES);
        if (!parsedMetadata || typeof parsedMetadata !== "object" || Array.isArray(parsedMetadata)) {
          return NextResponse.json({ error: "invalid_client", error_description: "Client metadata document is invalid" }, { status: 400 });
        }
        const metadata = parsedMetadata as {
          client_name?: string;
          redirect_uris?: string[];
          grant_types?: string[];
          response_types?: string[];
          scope?: string;
          client_uri?: string;
          logo_uri?: string;
        };
        const redirectUris = Array.isArray(metadata.redirect_uris) && metadata.redirect_uris.length <= 20 &&
          metadata.redirect_uris.every((uri) => typeof uri === "string" && uri.length > 0 && isSafeOAuthRedirectUri(uri))
          ? metadata.redirect_uris
          : [];
        const grantTypes = metadata.grant_types ?? ["authorization_code", "refresh_token"];
        const responseTypes = metadata.response_types ?? ["code"];
        const scopes = metadata.scope ?? "openid profile mcp:read mcp:write";
        const supportedGrantTypes = Array.isArray(grantTypes) && grantTypes.length > 0 &&
          grantTypes.every((grant) => grant === "authorization_code" || grant === "refresh_token") && grantTypes.includes("authorization_code");
        const supportedResponseTypes = Array.isArray(responseTypes) && responseTypes.length === 1 && responseTypes[0] === "code";
        if (!supportedGrantTypes || !supportedResponseTypes || typeof scopes !== "string" || !areSupportedOAuthScopes(scopes)) {
          return NextResponse.json({ error: "invalid_client", error_description: "Client metadata contains unsupported grants, response types, or scopes" }, { status: 400 });
        }
        if (redirectUris.length > 0) {
          client = await prisma.oAuthClient.upsert({
            where: { clientId },
            create: {
              clientId,
              clientName: metadata.client_name ?? "Claude (CIMD)",
              redirectUris: JSON.stringify(redirectUris),
              grantTypes: JSON.stringify(grantTypes),
              responseTypes: JSON.stringify(responseTypes),
              scopes,
              clientUri: metadata.client_uri ?? null,
              logoUri: metadata.logo_uri ?? null,
              clientMetadataUrl: clientId,
              issuedAt: new Date(),
            },
            update: {
              redirectUris: JSON.stringify(redirectUris),
              clientName: metadata.client_name ?? "Claude (CIMD)",
            },
          });
        }
      }
    } catch (error) {
      console.error("[oauth/authorize] CIMD metadata lookup failed", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
    }
  }

  if (!client) {
    return NextResponse.json(
      { error: "invalid_client", error_description: "Unknown client_id or unresolvable CIMD metadata" },
      { status: 401 }
    );
  }

  // Validate redirect_uri
  if (!isRegisteredOAuthRedirectUriAllowed(client.redirectUris, redirectUri)) {
    return NextResponse.json(
      { error: "invalid_request", error_description: "redirect_uri does not match registered URIs" },
      { status: 400 }
    );
  }

  if (!supportsOAuthGrant(client.grantTypes, "authorization_code")) {
    return NextResponse.json({ error: "unauthorized_client", error_description: "Client is not registered for the authorization code grant" }, { status: 400 });
  }

  if (!isValidS256CodeChallenge(codeChallenge, codeChallengeMethod)) {
    return NextResponse.json({
      error: "invalid_request",
      error_description: "A valid S256 PKCE code_challenge and code_challenge_method are required",
    }, { status: 400 });
  }

  // Validate requested scopes
  const requestedScopes = scope.split(/\s+/).filter(Boolean);
  const registeredScopes = new Set(client.scopes.split(/\s+/).filter(Boolean));
  const invalidScopes = requestedScopes.filter((requestedScope) => !registeredScopes.has(requestedScope));
  if (!areSupportedOAuthScopes(scope) || invalidScopes.length > 0) {
    return NextResponse.json({ error: "invalid_scope", error_description: `Unsupported scopes: ${invalidScopes.join(", ")}` }, { status: 400 });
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
