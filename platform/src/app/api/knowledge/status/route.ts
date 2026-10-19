import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateUrlSafety } from "@/lib/security/ssrf-guard";

export const dynamic = "force-dynamic";

/**
 * Reports persisted knowledge status for a URL.
 * UNKNOWN is intentional when no persisted document exists because Inngest job
 * state is not stored in the KnowledgeDocument table.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Knowledge administration access required", code: "FORBIDDEN" }, { status: 403 });
  }

  const url = request.nextUrl.searchParams.get("url")?.trim() ?? "";
  if (!url) {
    return NextResponse.json({ error: "url is required", code: "INVALID_INPUT" }, { status: 400 });
  }
  const safety = validateUrlSafety(url);
  if (!safety.safe) {
    return NextResponse.json({ error: safety.reason ?? "URL violates SSRF policy", code: "SSRF_PROHIBITED" }, { status: 400 });
  }

  const document = await prisma.knowledgeDocument.findUnique({
    where: { url: safety.normalizedUrl ?? url },
    select: { id: true, title: true, sourceId: true, retrievedAt: true, expiresAt: true },
  });

  if (!document) {
    return NextResponse.json({
      status: "UNKNOWN",
      reason: "No persisted document exists. Queue state is not available from the current storage model.",
      url: safety.normalizedUrl ?? url,
    });
  }

  return NextResponse.json({
    status: "READY",
    url: safety.normalizedUrl ?? url,
    document: {
      id: document.id,
      title: document.title,
      sourceId: document.sourceId,
      retrievedAt: document.retrievedAt.toISOString(),
      expiresAt: document.expiresAt?.toISOString() ?? null,
    },
  });
}
