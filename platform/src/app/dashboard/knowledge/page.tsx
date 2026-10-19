import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { KnowledgeDocument } from "@prisma/client";
import { KnowledgeDashboard, KnowledgeDocumentItem, KnowledgeStats } from "./KnowledgeDashboard";
import { FounderKnowledgeFeed } from "./feed/FounderKnowledgeFeed";
import Link from "next/link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Knowledge Store | SkillOS Labs Inc",
  description: "Persistent live knowledge ingestion, document store, and workflow grounding engine.",
};

export default async function KnowledgePage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?from=/dashboard/knowledge");
  }
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    const items = await prisma.founderKnowledgeItem.findMany({
      where: { ownerId: session.user.id },
      orderBy: { sharedAt: "desc" },
      take: 100,
    });
    return (
      <FounderKnowledgeFeed
        initialItems={items.map((item) => ({
          ...item,
          sharedAt: item.sharedAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        }))}
      />
    );
  }

  const now = new Date();

  let initialDocs: KnowledgeDocumentItem[] = [];
  let stats: KnowledgeStats = {
    total: 0,
    active: 0,
    expired: 0,
    avgAuthority: 0,
    sourcesBreakdown: {},
  };
  let dataAvailable = true;

  try {
    const [total, active, expired, rawDocs, scores] = await Promise.all([
      prisma.knowledgeDocument.count(),
      prisma.knowledgeDocument.count({
        where: {
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      prisma.knowledgeDocument.count({
        where: {
          expiresAt: { lte: now },
        },
      }),
      prisma.knowledgeDocument.findMany({
        orderBy: [{ retrievedAt: "desc" }],
        take: 25,
      }),
      prisma.knowledgeDocument.findMany({
        select: { authorityScore: true, sourceType: true },
      }),
    ]);

    const sumScore = scores.reduce(
      (acc: number, curr: { authorityScore: number; sourceType: string }) => acc + curr.authorityScore,
      0
    );
    const avgScore = scores.length > 0 ? Math.round(sumScore / scores.length) : 80;

    const sourcesBreakdown: Record<string, number> = {};
    for (const s of scores) {
      sourcesBreakdown[s.sourceType] = (sourcesBreakdown[s.sourceType] || 0) + 1;
    }

    stats = {
      total,
      active,
      expired,
      avgAuthority: avgScore,
      sourcesBreakdown,
    };

    initialDocs = rawDocs.map((d: KnowledgeDocument) => ({
      id: d.id,
      sourceId: d.sourceId,
      sourceType: d.sourceType,
      title: d.title,
      url: d.url,
      authorityScore: d.authorityScore,

      publishedAt: d.publishedAt ? d.publishedAt.toISOString() : null,
      retrievedAt: d.retrievedAt.toISOString(),
      expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
      content: d.content,
      metadata: d.metadata,
    }));
  } catch (err) {
    dataAvailable = false;
    console.error("[knowledge-page] Error loading initial documents:", err);
  }

  return <KnowledgeDashboard initialDocs={initialDocs} initialStats={stats} dataAvailable={dataAvailable} />;
}
