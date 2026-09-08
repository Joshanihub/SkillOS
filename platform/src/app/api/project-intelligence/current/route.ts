import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * Returns the caller's latest immutable Project Intelligence Document snapshot.
 * Failure mode: no snapshot is represented as null; another user's snapshot is never queried or inferred.
 */
export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");

  try {
    const record = await prisma.projectIntelligenceRecord.findFirst({
      where: { userId: session.user.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, content: true, sources: true, createdAt: true },
    });
    if (!record) return NextResponse.json({ pid: null });

    let sources: unknown = [];
    try {
      sources = JSON.parse(record.sources);
    } catch {
      return errorResponse(503, "The stored Project Intelligence Document has invalid source metadata.", "PID_SOURCE_METADATA_INVALID");
    }
    return NextResponse.json({ pid: { ...record, sources } });
  } catch (error) {
    console.error("[project-intelligence] current read failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(503, "Project Intelligence storage is unavailable.", "PID_STORAGE_UNAVAILABLE");
  }
}
