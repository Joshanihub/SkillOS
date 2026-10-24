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
import { z } from "zod";
import { areSupportedOAuthScopes, hashOAuthClientSecret, isSafeOAuthRedirectUri } from "@/lib/oauth-security";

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

const ClientRegistrationSchema = z.object({
  client_name: z.string().trim().min(1).max(128).optional(),
  redirect_uris: z.array(z.string().min(1).max(2048)).min(1).max(20),
  grant_types: z.array(z.enum(["authorization_code", "refresh_token"])).min(1).max(2).optional(),
  response_types: z.array(z.literal("code")).min(1).max(1).optional(),
  scope: z.string().trim().min(1).max(512).optional(),
  token_endpoint_auth_method: z.enum(["none", "client_secret_basic", "client_secret_post"]).optional(),
  client_uri: z.string().url().max(2048).optional(),
  logo_uri: z.string().url().max(2048).optional(),
  contacts: z.array(z.string().email().max(254)).max(5).optional(),
  client_metadata_url: z.string().url().max(2048).optional(),
}).passthrough();

export async function POST(req: NextRequest) {
  try {
    const requestBody: unknown = await req.json();
    const parsedBody = ClientRegistrationSchema.safeParse(requestBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "invalid_client_metadata", error_description: parsedBody.error.issues[0]?.message ?? "Client metadata is invalid" },
        { status: 400 }
      );
    }
    const body: ClientRegistrationRequest = parsedBody.data;

    // Validate redirect URIs are present
    if (!body.redirect_uris || body.redirect_uris.length === 0) {
      return NextResponse.json(
        { error: "invalid_client_metadata", error_description: "redirect_uris is required" },
        { status: 400 }
      );
    }
    if (!body.redirect_uris.every(isSafeOAuthRedirectUri)) {
      return NextResponse.json(
        { error: "invalid_client_metadata", error_description: "Redirect URIs must use HTTPS, loopback HTTP, or a native app scheme" },
        { status: 400 }
      );
    }

    const clientId = `skillos_client_${randomBytes(16).toString("hex")}`;
    // OAuth clients used by native MCP apps are public by default. Confidential
    // methods remain explicit so the returned method always matches stored state.
    const tokenEndpointAuthMethod = body.token_endpoint_auth_method ?? "none";
    const issuedClientSecret = tokenEndpointAuthMethod === "none" ? null : randomBytes(32).toString("hex");
    const storedClientSecret = issuedClientSecret ? hashOAuthClientSecret(issuedClientSecret) : null;

    const clientName = body.client_name ?? "Unknown MCP Client";
    const scopes = body.scope ?? "openid profile mcp:read";
    if (!areSupportedOAuthScopes(scopes)) {
      return NextResponse.json(
        { error: "invalid_client_metadata", error_description: "scope contains unsupported SkillOS permissions" },
        { status: 400 }
      );
    }
    const grantTypes = body.grant_types ?? ["authorization_code"];
    const responseTypes = body.response_types ?? ["code"];
    const redirectUris = body.redirect_uris;

    // Store in DB via OAuthClient model
    await prisma.oAuthClient.create({
      data: {
        clientId,
        clientSecret: storedClientSecret,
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
      token_endpoint_auth_method: tokenEndpointAuthMethod,
      client_id_issued_at: Math.floor(Date.now() / 1000),
    };

    if (issuedClientSecret) {
      response.client_secret = issuedClientSecret;
      response.client_secret_expires_at = 0; // 0 = never expires
    }

    return NextResponse.json(response, {
      status: 201,
      headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
    });
  } catch (error) {
    console.error("[oauth/register] Registration failed", {
      errorType: error instanceof Error ? error.name : "unknown",
    });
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
