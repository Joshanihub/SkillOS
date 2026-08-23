/**
 * GET /api/skills
 *
 * Public read-only endpoint — returns all feature-flagged skills.
 * Used by the MCP runtime to hydrate its in-memory registry cache
 * instead of reading .md files directly from disk.
 *
 * Auth: Bearer <api_key>  OR  session cookie.
 * Anonymous callers receive only ordinary-access skill metadata (no content).
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { validateApiKey } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    // ── 1. Resolve caller identity ────────────────────────────────────────
    let authenticated = false;

    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const rawKey = authHeader.slice(7);
      const keyResult = await validateApiKey(rawKey);
      authenticated = keyResult.valid;
    }

    if (!authenticated) {
      const session = await auth();
      authenticated = !!session?.user?.id;
    }

    // ── 2. Query registry ─────────────────────────────────────────────────
    const skills = await prisma.skill.findMany({
      where: { featureFlag: true },
      select: {
        skillName:    true,
        displayName:  true,
        version:      true,
        status:       true,
        domain:       true,
        subdomain:    true,
        tier:         true,
        accessLevel:  true,
        license:      true,
        filePath:     true,
        // Only return full content to authenticated callers (MCP runtime)
        ...(authenticated ? { content: true, verticalTags: true } : {}),
      },
      orderBy: [{ tier: "asc" }, { skillName: "asc" }],
    });

    return NextResponse.json(skills);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal Server Error";
    console.error("[/api/skills]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
