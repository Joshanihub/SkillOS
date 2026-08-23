/**
 * POST /api/mcp/activate
 *
 * Activates a SkillOS skill and returns its governance system prompt.
 * Used by MCP-connected clients (Claude Desktop, Cursor, etc.).
 *
 * Auth: Bearer <api_key>  OR  session cookie.
 * Returns: SkillActivationResponse
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { validateApiKey } from "@/lib/entitlements";
import { SkillOSClient } from "@/lib/sdk";
import { z } from "zod";

const RequestSchema = z.object({
  skillName:       z.string().min(1),
  version:         z.string().optional(),
  temperatureMode: z.enum(["conservative", "balanced", "creative"]).optional(),
  accessLevel:     z.enum(["ordinary", "premium", "enterprise_only"]).optional(),
});

export async function POST(req: NextRequest) {
  try {
    // ── 1. Resolve caller identity ────────────────────────────────────────
    let userId: string | null = null;
    let region = "global";

    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const rawKey = authHeader.slice(7);
      const keyResult = await validateApiKey(rawKey);
      if (keyResult.valid && keyResult.userId) {
        userId = keyResult.userId;
      } else {
        return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
      }
    }

    if (!userId) {
      const session = await auth();
      if (session?.user?.id) {
        userId = session.user.id;
      }
    }

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ── 2. Validate request body ──────────────────────────────────────────
    const body = await req.json().catch(() => null);
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // ── 3. Activate skill ─────────────────────────────────────────────────
    const client = new SkillOSClient({ region: region as "global" });
    const response = await client.activateSkill({
      skillName:       parsed.data.skillName,
      version:         parsed.data.version,
      temperatureMode: parsed.data.temperatureMode,
      accessLevel:     parsed.data.accessLevel,
    });

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal Server Error";
    console.error("[MCP /activate]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
