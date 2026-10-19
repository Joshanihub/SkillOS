import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** Returns the most recent public changelog entry; an empty ledger is not an error. */
export async function GET(): Promise<NextResponse> {
  try {
    const entry = await prisma.changelogEntry.findFirst({
      where: { visibility: "PUBLIC" },
      orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }],
    });
    return NextResponse.json({ entry }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } });
  } catch (error) {
    console.error("[changelog/latest] Unable to load latest entry.", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Changelog is temporarily unavailable.", code: "CHANGELOG_UNAVAILABLE" }, { status: 503 });
  }
}
