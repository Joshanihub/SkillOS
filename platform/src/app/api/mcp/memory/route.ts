/**
 * POST /api/mcp/memory
 *
 * Returns project memory records for the authenticated user.
 * Supports optional category filter and keyword search.
 *
 * Auth: Bearer <api_key>  OR  session cookie.
 * Returns: { memory: MemoryRecord[] }
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { validateApiKey } from "@/lib/entitlements";
import { SkillOSClient } from "@/lib/sdk";
import { z } from "zod";

const RequestSchema = z.object({
  category: z.string().optional(),
  search:   z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    // ── 1. Resolve caller identity ────────────────────────────────────────
    let userId: string | null = null;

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

    // ── 2. Validate (optional) query body ─────────────────────────────────
    const rawBody = await req.json().catch(() => ({}));
    const parsed = RequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // ── 3. Fetch memory ───────────────────────────────────────────────────
    const client = new SkillOSClient({ region: "global" });
    const memory = await client.getProjectMemory({
      category: parsed.data.category,
      search:   parsed.data.search,
    });

    return NextResponse.json({ memory });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal Server Error";
    console.error("[MCP /memory]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
