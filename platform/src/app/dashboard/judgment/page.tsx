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

/** Stable select shape used both as a Prisma arg and for type inference. */
const DECISION_SELECT = {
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
} as const;

type RawDecision = Awaited<
  ReturnType<typeof prisma.decisionRecord.findMany<{ select: typeof DECISION_SELECT }>>
>[number];

export default async function JudgmentPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/judgment");

  const userId = session.user.id;

  let rawDecisions: RawDecision[] = [];
  let rawStats: { _count: { id: number } } = { _count: { id: 0 } };
  let dataAvailable = true;

  try {
    [rawDecisions, rawStats] = await Promise.all([
      prisma.decisionRecord.findMany({
        where: { humanDecidedById: userId },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: DECISION_SELECT,
      }),
      prisma.decisionRecord.aggregate({
        where: { humanDecidedById: userId },
        _count: { id: true },
      }),
    ]);
  } catch (err) {
    dataAvailable = false;
    process.stderr.write(
      `[judgment-page] Decision storage unavailable: ${err instanceof Error ? err.message : "unknown"}\n`
    );
  }

  const total = rawStats._count.id;
  const aligned = rawDecisions.filter((d) => d.alignedWithAi).length;
  const withOutcome = rawDecisions.filter((d) => d.outcomeRecordedAt !== null).length;
  const aiCorrect = rawDecisions.filter((d) => d.outcomeAiWasCorrect === true).length;

  return (
    <JudgmentDashboard
      decisions={rawDecisions.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
        outcomeRecordedAt: d.outcomeRecordedAt?.toISOString() ?? null,
      }))}
      stats={{ total, aligned, withOutcome, aiCorrect }}
      dataAvailable={dataAvailable}
    />
  );
}
