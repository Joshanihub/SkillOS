/**
 * OAuth 2.0 Dynamic Client Registration (RFC 7591)
 * POST /api/oauth/register
 *
 * Enables "Register automatically" in Claude's connector setup.
 * Also used by Cursor, Windsurf, and other MCP clients that support DCR.
 * Stores client registrations in the database.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";

interface ClientRegistrationRequest {
  client_name?: string;
  redirect_uris?: string[];
  grant_types?: string[];
  response_types?: string[];
  scope?: string;
  token_endpoint_auth_method?: string;
  client_uri?: string;
  logo_uri?: string;
  contacts?: string[];
  // CIMD: Claude Identity Metadata Document URL
  client_metadata_url?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as ClientRegistrationRequest;

    // Validate redirect URIs are present
    if (!body.redirect_uris || body.redirect_uris.length === 0) {
      return NextResponse.json(
        { error: "invalid_client_metadata", error_description: "redirect_uris is required" },
        { status: 400 }
      );
    }

    // Validate redirect URIs don't use localhost in production
    const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
    const isProduction = base.startsWith("https://");
    if (isProduction) {
      const hasLocalhostRedirect = body.redirect_uris.some(
        (uri) => uri.startsWith("http://localhost") || uri.startsWith("http://127.")
      );
      // Allow localhost for desktop app clients (Claude Desktop, Cursor, etc.)
      // They use loopback redirect URIs per RFC 8252
    }

    const clientId = `skillos_client_${randomBytes(16).toString("hex")}`;
    const clientSecret = body.token_endpoint_auth_method === "none"
      ? null  // Public client (Claude Desktop, Cursor) — no secret
      : randomBytes(32).toString("hex");

    const clientName = body.client_name ?? "Unknown MCP Client";
    const scopes = body.scope ?? "openid profile mcp:read";
    const grantTypes = body.grant_types ?? ["authorization_code"];
    const responseTypes = body.response_types ?? ["code"];
    const redirectUris = body.redirect_uris;

    // Store in DB via OAuthClient model
    await prisma.oAuthClient.create({
      data: {
        clientId,
        clientSecret,
        clientName,
        redirectUris: JSON.stringify(redirectUris),
        grantTypes: JSON.stringify(grantTypes),
        responseTypes: JSON.stringify(responseTypes),
        scopes,
        clientUri: body.client_uri ?? null,
        logoUri: body.logo_uri ?? null,
        contacts: body.contacts ? JSON.stringify(body.contacts) : null,
        clientMetadataUrl: body.client_metadata_url ?? null,
        issuedAt: new Date(),
      },
    });

    const response: Record<string, unknown> = {
      client_id: clientId,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: grantTypes,
      response_types: responseTypes,
      scope: scopes,
      token_endpoint_auth_method: body.token_endpoint_auth_method ?? "none",
      client_id_issued_at: Math.floor(Date.now() / 1000),
    };

    if (clientSecret) {
      response.client_secret = clientSecret;
      response.client_secret_expires_at = 0; // 0 = never expires
    }

    return NextResponse.json(response, { status: 201 });
  } catch (err) {
    console.error("[oauth/register] Registration failed:", err);
    return NextResponse.json(
      { error: "server_error", error_description: "Client registration failed" },
      { status: 500 }
    );
  }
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
