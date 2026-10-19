/**
 * OAuth 2.0 UserInfo Endpoint (OpenID Connect)
 * GET /api/oauth/userinfo
 *
 * Returns user profile claims for a valid Bearer JWT.
 * Required by OpenID Connect, consumed by some MCP clients.
 */

import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { isAccountActive } from "@/lib/account-status";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return NextResponse.json({ error: "unauthorized" }, {
      status: 401,
      headers: { "WWW-Authenticate": "Bearer" },
    });
  }

  try {
    const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"]
    );
    const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
    const { payload } = await jwtVerify(token, key, {
      issuer: base,
      audience: `${base}/api/mcp`,
    });

    const userId = typeof payload.sub === "string" ? payload.sub : null;
    if (!userId) return NextResponse.json({ error: "invalid_token" }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, image: true, role: true, githubHandle: true, accountStatus: true },
    });
    if (!user) return NextResponse.json({ error: "user_not_found" }, { status: 404 });
    if (!isAccountActive(user.accountStatus)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    return NextResponse.json({
      sub: user.id,
      name: user.name,
      email: user.email,
      picture: user.image,
      role: user.role,
      github_handle: user.githubHandle,
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "invalid_token" }, {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' },
    });
  }
}
