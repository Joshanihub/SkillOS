import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { JudgmentDashboard } from "./JudgmentDashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Judgment Layer — SkillOS",
  description: "Log consequential AI-assisted decisions, record human overrides, and track outcome alignment over time.",
};

export default async function JudgmentPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/judgment");

  const userId = session.user.id;

  const [decisions, stats] = await Promise.all([
    prisma.decisionRecord.findMany({
      where: { humanDecidedById: userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        type: true,
        context: true,
        aiModel: true,
        aiRecommendation: true,
        aiConfidence: true,
        humanDecision: true,
        humanDecisionConfidence: true,
        humanStatedReason: true,
        alignedWithAi: true,
        outcomeDescription: true,
        outcomeAiWasCorrect: true,
        outcomeHumanWasCorrect: true,
        outcomeLearned: true,
        outcomeRecordedAt: true,
        reviewed: true,
        createdAt: true,
      },
    }),
    prisma.decisionRecord.aggregate({
      where: { humanDecidedById: userId },
      _count: { id: true },
    }),
  ]);

  const total = stats._count.id;
  const aligned = decisions.filter((d) => d.alignedWithAi).length;
  const withOutcome = decisions.filter((d) => d.outcomeRecordedAt !== null).length;
  const aiCorrect = decisions.filter((d) => d.outcomeAiWasCorrect === true).length;

  return (
    <JudgmentDashboard
      decisions={decisions.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
        outcomeRecordedAt: d.outcomeRecordedAt?.toISOString() ?? null,
      }))}
      stats={{ total, aligned, withOutcome, aiCorrect }}
    />
  );
}
