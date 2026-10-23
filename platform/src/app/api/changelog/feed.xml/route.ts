import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildChangelogFeedXml, type ChangelogFeedItem } from "@/lib/changelog-feed";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  let entries: ChangelogFeedItem[] = [];

  try {
    entries = await prisma.changelogEntry.findMany({
      where: { visibility: "PUBLIC" },
      orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }],
      take: 50,
      select: {
        id: true,
        version: true,
        title: true,
        description: true,
        type: true,
        releaseDate: true,
        technicalDetails: true,
        commitHash: true,
      },
    });
  } catch {
    return new NextResponse("Changelog feed is temporarily unavailable.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  return new NextResponse(buildChangelogFeedXml(entries), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600",
    },
  });
}
