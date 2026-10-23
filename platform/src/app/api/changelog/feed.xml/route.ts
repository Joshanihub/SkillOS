import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export interface ChangelogFeedItem {
  id: string;
  version: string;
  title: string;
  description: string;
  type: string;
  releaseDate: Date;
  technicalDetails?: string | null;
  commitHash?: string | null;
}

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeCdata(value: string): string {
  return value.replace(/\]\]>/g, "]]]]><![CDATA[>");
}

export function buildChangelogFeedXml(
  entries: ChangelogFeedItem[],
  publicBaseUrl = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz",
): string {
  const publicOrigin = new URL(publicBaseUrl).origin;
  const changelogUrl = new URL("/changelog", publicOrigin).toString();
  const feedUrl = new URL("/api/changelog/feed.xml", publicOrigin).toString();
  const buildDate = entries[0]?.releaseDate
    ? new Date(entries[0].releaseDate).toUTCString()
    : new Date().toUTCString();
  const itemsXml = entries
    .map((item) => {
      const pubDate = new Date(item.releaseDate).toUTCString();
      const link = `${changelogUrl}#${encodeURIComponent(item.version)}`;
      const guid = `${changelogUrl}/${encodeURIComponent(item.id)}`;

      return `    <item>
      <title>[${escapeXml(item.type)}] ${escapeXml(item.title)} (v${escapeXml(item.version)})</title>
      <link>${link}</link>
      <guid isPermaLink="false">${guid}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(item.description)}</description>
      ${item.technicalDetails ? `<content:encoded><![CDATA[${escapeCdata(item.technicalDetails)}]]></content:encoded>` : ""}
      ${item.commitHash ? `<author>commit:${escapeXml(item.commitHash)}</author>` : ""}
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>SkillOS Platform Changelog</title>
    <link>${changelogUrl}</link>
    <description>Public product releases and updates published by SkillOS.</description>
    <language>en-us</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${feedUrl}" rel="self" type="application/rss+xml"/>
${itemsXml}
  </channel>
</rss>`;
}

export async function GET(): Promise<NextResponse> {
  let entries: ChangelogFeedItem[] = [];

  try {
    const dbEntries = await prisma.changelogEntry.findMany({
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

    entries = dbEntries;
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
