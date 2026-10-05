import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { syncChangelogFromGit } from "@/lib/changelog-auto";

export const dynamic = "force-dynamic";

const autoChangelogRequestSchema = z.object({
  dryRun: z.boolean().default(false),
  maxCommits: z.number().int().min(1).max(100).default(20),
  releaseVersion: z.string().trim().regex(/^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/).optional(),
});

function isAuthorized(request: NextRequest, sessionUserRole?: string): boolean {
  if (sessionUserRole === "admin") return true;

  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET || process.env.ADMIN_API_KEY;

  if (cronSecret && authHeader) {
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (token && token === cronSecret) {
      return true;
    }
  }

  return false;
}

/** Automatically syncs changelog entries from recent git commits or release updates. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let userRole: string | undefined;
  try {
    const session = await auth();
    userRole = session?.user?.role;
  } catch (error) {
    console.error("[changelog/auto] Auth lookup failed:", error instanceof Error ? error.message : "unknown");
  }

  if (!isAuthorized(request, userRole)) {
    return NextResponse.json({ error: "Administrator authorization required.", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = autoChangelogRequestSchema.safeParse(rawBody);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request body.", code: "INVALID_BODY" }, { status: 400 });
  }

  try {
    const result = await syncChangelogFromGit(parsed.data);
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("[changelog/auto] Execution error:", error);
    return NextResponse.json({ error: "Failed to automatically generate changelog entries.", code: "AUTO_CHANGELOG_ERROR" }, { status: 500 });
  }
}
