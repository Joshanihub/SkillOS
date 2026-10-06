import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

interface ChangelogItem {
  id: string;
  version: string;
  title: string;
  description: string;
  type: string;
  releaseDate: Date;
  technicalDetails?: string | null;
  commitHash?: string | null;
}

const CANONICAL_FALLBACK_ENTRIES: ChangelogItem[] = [
  {
    id: "v1.4.0-release",
    version: "1.4.0",
    title: "Inference Portability, Physical Zero-Egress Proofs & WebGPU Promotion Gate",
    description: "Production verification of zero frontier network egress on restricted data, multi-provider resilient fallback, and local WebGPU benchmark harness.",
    type: "FEATURE",
    releaseDate: new Date("2026-10-06T12:00:00Z"),
    technicalDetails: "Formally codified Egress Monotonicity Law, Invariant 5 (No Implicit Trust Expansion), and Multidimensional Promotion Gate.",
    commitHash: "ae09904",
  },
  {
    id: "v1.3.0-release",
    version: "1.3.0",
    title: "MCP 45 Deterministic Tools & User Guide Assistant",
    description: "Full Model Context Protocol suite with 45 declared deterministic tools and in-browser guide assistant.",
    type: "FEATURE",
    releaseDate: new Date("2026-10-05T18:00:00Z"),
    technicalDetails: "Zero-dependency AST inspection, offline SDS v1.1 validation, and human recovery escalation channels.",
    commitHash: "d8e1072",
  },
];

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET(): Promise<NextResponse> {
  let entries: ChangelogItem[] = [];

  try {
    const dbEntries = await prisma.changelogEntry.findMany({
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

    if (dbEntries.length > 0) {
      entries = dbEntries;
    } else {
      entries = CANONICAL_FALLBACK_ENTRIES;
    }
  } catch {
    // Database offline or during build time — fail safe to canonical items
    entries = CANONICAL_FALLBACK_ENTRIES;
  }

  const buildDate = entries[0]?.releaseDate
    ? new Date(entries[0].releaseDate).toUTCString()
    : new Date().toUTCString();

  const itemsXml = entries
    .map((item) => {
      const pubDate = new Date(item.releaseDate).toUTCString();
      const link = `https://founderskillos.xyz/changelog#${encodeURIComponent(item.version)}`;
      const guid = `https://founderskillos.xyz/changelog/${encodeURIComponent(item.id)}`;

      return `    <item>
      <title>[${escapeXml(item.type)}] ${escapeXml(item.title)} (v${escapeXml(item.version)})</title>
      <link>${link}</link>
      <guid isPermaLink="false">${guid}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(item.description)}</description>
      ${item.technicalDetails ? `<content:encoded><![CDATA[${item.technicalDetails}]]></content:encoded>` : ""}
      ${item.commitHash ? `<author>commit:${escapeXml(item.commitHash)}</author>` : ""}
    </item>`;
    })
    .join("\n");

  const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>SkillOS Platform Changelog</title>
    <link>https://founderskillos.xyz/changelog</link>
    <description>Verified product releases, architecture invariants, and security updates for SkillOS Labs Inc.</description>
    <language>en-us</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="https://founderskillos.xyz/api/changelog/feed.xml" rel="self" type="application/rss+xml"/>
${itemsXml}
  </channel>
</rss>`;

  return new NextResponse(xmlContent, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600",
    },
  });
}
