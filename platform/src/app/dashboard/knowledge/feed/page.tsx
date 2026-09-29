import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { FounderKnowledgeFeed } from "./FounderKnowledgeFeed";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Personal Knowledge Feed — SkillOS Labs Inc" };

export default async function FounderKnowledgeFeedPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/knowledge/feed");

  const items = await prisma.founderKnowledgeItem.findMany({
    where: { ownerId: session.user.id },
    orderBy: { sharedAt: "desc" },
    take: 100,
  });
  return <FounderKnowledgeFeed initialItems={items.map((item) => ({ ...item, sharedAt: item.sharedAt.toISOString(), updatedAt: item.updatedAt.toISOString() }))} />;
}
