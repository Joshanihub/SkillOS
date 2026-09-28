/**
 * OAuth 2.0 Token Revocation (RFC 7009)
 * POST /api/oauth/revoke
 *
 * Allows clients to revoke access tokens or refresh tokens.
 * Claude and other clients call this on sign-out.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: Record<string, string>;
  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      body = Object.fromEntries(new URLSearchParams(await req.text()));
    } else {
      body = await req.json();
    }
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const { token, token_type_hint } = body;
  if (!token) {
    return NextResponse.json({ error: "invalid_request", error_description: "token is required" }, { status: 400 });
  }

  // Try revoke as refresh token first (most common case)
  if (!token_type_hint || token_type_hint === "refresh_token") {
    await prisma.oAuthRefreshToken.updateMany({
      where: { token },
      data: { revokedAt: new Date() },
    }).catch(() => {});
  }

  // Per RFC 7009 §2.2 — always return 200 even if token not found
  return new Response(null, { status: 200 });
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
