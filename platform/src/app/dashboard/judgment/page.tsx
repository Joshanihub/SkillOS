import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { JudgmentDashboard } from "./JudgmentDashboard";
import { getAggregatedUserJudgmentStats } from "@/lib/aggregated-stats";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "@/lib/decision-accountability";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Judgment Layer — SkillOS Labs Inc",
  description: "Record user-submitted recommendations, human decisions, and reported outcomes without treating them as independently verified model performance.",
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
  let stats = { total: 0, comparisons: 0, aligned: 0, withOutcome: 0, aiWithOutcome: 0, aiCorrect: 0 };
  let dataAvailable = true;

  try {
    const [decisions, aggregatedStats] = await Promise.all([
      prisma.decisionRecord.findMany({
        where: { humanDecidedById: userId, idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: DECISION_SELECT,
      }),
      getAggregatedUserJudgmentStats(userId),
    ]);

    rawDecisions = decisions;
    stats = aggregatedStats;
  } catch (err) {
    dataAvailable = false;
    console.error(
      `[judgment-page] Decision storage unavailable: ${err instanceof Error ? err.message : "unknown"}\n`
    );
  }

  return (
    <JudgmentDashboard
      decisions={rawDecisions.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
        outcomeRecordedAt: d.outcomeRecordedAt?.toISOString() ?? null,
      }))}
      stats={stats}
      dataAvailable={dataAvailable}
    />
  );
}
