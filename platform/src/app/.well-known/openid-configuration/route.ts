/**
 * OpenID Connect Discovery 1.0 Metadata
 * Served at /.well-known/openid-configuration
 *
 * Consumed by Anthropic Claude, OIDC clients, and remote MCP connector checkers
 * to determine authentication endpoints, supported scopes, and PKCE requirements.
 */

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";

  const metadata = {
    issuer: base,
    authorization_endpoint: `${base}/api/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    userinfo_endpoint: `${base}/api/oauth/userinfo`,
    registration_endpoint: `${base}/api/oauth/register`,
    revocation_endpoint: `${base}/api/oauth/revoke`,
    jwks_uri: `${base}/api/oauth/jwks`,

    response_types_supported: ["code"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["HS256"],

    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],

    scopes_supported: [
      "openid",
      "profile",
      "email",
      "mcp:read",
      "mcp:write",
      "mcp:admin",
    ],

    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_basic",
      "client_secret_post",
    ],

    claims_supported: [
      "sub",
      "iss",
      "aud",
      "exp",
      "iat",
      "name",
      "email",
      "picture",
      "role",
      "plan",
    ],

    // Client ID Metadata Document (CIMD) support flag
    client_id_metadata_document_supported: true,
  };

  return NextResponse.json(metadata, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
    },
  });
}
