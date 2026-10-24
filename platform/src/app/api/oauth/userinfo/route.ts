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
import { activeOAuthTokenUserWhere } from "@/lib/oauth-security";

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

  let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
  try {
    const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";
    if (new TextEncoder().encode(secret).byteLength < 32) throw new Error("OAuth signing secret is unavailable.");
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"]
    );
    const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
    ({ payload } = await jwtVerify(token, key, {
      issuer: base,
      audience: `${base}/api/mcp`,
    }));
  } catch {
    return NextResponse.json({ error: "invalid_token" }, {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' },
    });
  }

  const userId = typeof payload.sub === "string" ? payload.sub : null;
  if (!userId) return NextResponse.json({ error: "invalid_token" }, { status: 401 });

  let user;
  try {
    user = await prisma.user.findFirst({
      where: activeOAuthTokenUserWhere({
        userId,
        jti: typeof payload.jti === "string" ? payload.jti : undefined,
        familyId: typeof payload.family_id === "string" ? payload.family_id : undefined,
      }),
      select: { id: true, name: true, email: true, image: true, role: true, githubHandle: true, accountStatus: true },
    });
  } catch {
    return NextResponse.json({ error: "temporarily_unavailable" }, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "30" },
    });
  }

  if (!user || !isAccountActive(user.accountStatus)) {
    return NextResponse.json({ error: "invalid_token" }, {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' },
    });
  }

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
}
