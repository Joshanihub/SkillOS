/**
 * RFC 8414 — OAuth 2.0 Authorization Server Metadata
 * Served at /.well-known/oauth-authorization-server
 *
 * This is what allows Claude, Cursor, Windsurf, and any MCP-OAuth-aware
 * client to discover SkillOS Labs Inc's OAuth endpoints automatically, enabling
 * "Sign in now" and "Sign in when needed" modes instead of API-key-only.
 *
 * Supports:
 *   - PKCE (required for public clients like Claude Desktop, Cursor, Zed)
 *   - Dynamic Client Registration (DCR / RFC 7591) — Claude "Register automatically"
 *   - CIMD (Claude Identity Metadata Document) — Claude "Use Claude's published identity"
 *   - Authorization Code flow with PKCE
 */

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";

  const metadata = {
    issuer: base,
    authorization_endpoint: `${base}/api/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    revocation_endpoint: `${base}/api/oauth/revoke`,
    userinfo_endpoint: `${base}/api/oauth/userinfo`,
    jwks_uri: `${base}/api/oauth/jwks`,

    // Supported response types
    response_types_supported: ["code"],

    // Supported grant types
    grant_types_supported: ["authorization_code", "refresh_token"],

    // Code challenge methods — PKCE required for all public clients
    code_challenge_methods_supported: ["S256"],

    // Subject identifier types
    subject_types_supported: ["public"],

    // Scopes
    scopes_supported: [
      "openid",        // Basic identity
      "profile",       // Name, avatar
      "email",         // Email address
      "mcp:read",      // Read-only MCP access (public tools)
      "mcp:write",     // Full MCP access (skill activation, knowledge ingestion)
      "mcp:admin",     // Admin tools (requires admin role)
    ],

    // Token endpoint auth methods
    token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],

    // Claims provided in ID tokens
    claims_supported: ["sub", "name", "email", "picture", "role", "plan"],

    // Dynamic client registration
    registration_endpoint_auth_methods_supported: ["none"],

    // Service documentation
    service_documentation: `${base}/docs/mcp`,
    op_policy_uri: `${base}/privacy`,
    op_tos_uri: `${base}/terms`,
  };

  return NextResponse.json(metadata, {
    headers: {
      "Access-Control-Allow-Origin": "*",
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
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
