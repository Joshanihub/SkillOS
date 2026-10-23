/**
 * POST /api/mcp/memory
 *
 * Returns project memory records for the authenticated user.
 * Supports optional category filter and keyword search.
 *
 * Auth: Bearer <api_key>  OR  session cookie.
 * Returns: { memory: MemoryRecord[] }
 *
 * Ownership rules:
 *   - READ: always filtered to caller's userId
 *   - CREATE: userId set from session, never from request body
 *   - UPDATE/DELETE (if added): ownership verified before mutation → 403 if mismatch
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { validateApiKey } from "@/lib/entitlements";
import { SkillOSClient } from "@/lib/sdk";
import { z } from "zod";
import { readBoundedJsonRequest } from "@/lib/bounded-json-request";

const MAX_MEMORY_QUERY_TAGS = 50;
const MAX_MEMORY_QUERY_TAG_LENGTH = 100;
const MAX_MEMORY_QUERY_REQUEST_BYTES = 16 * 1024;

const RequestSchema = z.object({
  category: z.string().max(80).optional(),
  search: z.string().max(2_000).optional(),
  tag: z.string().max(MAX_MEMORY_QUERY_TAG_LENGTH).optional(),
  tags: z.array(z.string().max(MAX_MEMORY_QUERY_TAG_LENGTH)).max(MAX_MEMORY_QUERY_TAGS).optional(),
  // userId is intentionally NOT in this schema — it is always sourced from the
  // authenticated session. Any userId field in the body is silently ignored.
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
        return NextResponse.json(
          { error: "Invalid API key", code: "AUTH_REQUIRED" },
          { status: 401 },
        );
      }
    }

    if (!userId) {
      const session = await auth();
      if (session?.user?.id) {
        userId = session.user.id;
      }
    }

    if (!userId) {
      return NextResponse.json(
        { error: "Authentication required", code: "AUTH_REQUIRED" },
        { status: 401 },
      );
    }

    // ── 2. Validate (optional) query body ─────────────────────────────────
    const boundedBody = await readBoundedJsonRequest(req, {
      maxBytes: MAX_MEMORY_QUERY_REQUEST_BYTES,
      allowEmptyBody: true,
      emptyBodyValue: {},
    });
    if (boundedBody.status === "too_large") {
      return NextResponse.json({ error: "Request body is too large", code: "BODY_TOO_LARGE" }, { status: 413 });
    }
    if (boundedBody.status === "invalid_json") {
      return NextResponse.json({ error: "Request body must be valid JSON", code: "INVALID_JSON" }, { status: 400 });
    }
    const parsed = RequestSchema.safeParse(boundedBody.body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // ── 3. Fetch memory — scoped to authenticated userId ──────────────────
    // userId is passed explicitly so the SDK query applies an ownership WHERE
    // clause. We never accept a userId from the request body.
    const client = new SkillOSClient({ region: "global" });
    const memory = await client.getProjectMemory(userId, {
      category: parsed.data.category,
      search: parsed.data.search,
      tag: parsed.data.tag,
      tags: parsed.data.tags,
    });

    return NextResponse.json({ memory });
  } catch (error: unknown) {
    // SCAN-B/SCAN-F: Do not leak raw error messages to callers. Align with mcp/activate pattern.
    console.error("[MCP /memory]", error);
    return NextResponse.json({ error: "Internal server error", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
