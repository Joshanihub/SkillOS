import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle, Scales, WarningCircle, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  classifyDecisionScenario,
  DEMO_DECISION_IDEMPOTENCY_PREFIX,
  MIN_REPORTED_OUTCOMES_FOR_RATE,
  type DecisionScenario,
} from "@/lib/decision-accountability";
import { getDecisionAccountabilitySummary, type DecisionAccountabilitySummary } from "@/lib/decision-accountability-store";
import { prisma } from "@/lib/prisma";
import styles from "./DecisionAccountability.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Decision Accountability — SkillOS Labs Inc Admin",
  description: "Private accountability records for consequential human and AI decisions.",
};

interface DecisionRow {
  id: string;
  type: string;
  context: string;
  aiModel: string | null;
  aiRecommendation: string | null;
  aiConfidence: string | null;
  humanDecision: string;
  humanDecisionConfidence: string;
  alignedWithAi: boolean | null;
  outcomeRecordedAt: Date | null;
  outcomeAiWasCorrect: boolean | null;
  outcomeHumanWasCorrect: boolean | null;
  aiAccountabilityTriggered: boolean;
  humanAccountabilityTriggered: boolean;
  reviewed: boolean;
  createdAt: Date;
}

const SCENARIO_LABELS: Record<DecisionScenario, string> = {
  PENDING_OUTCOME: "Outcome pending",
  ALIGNED_CORRECT: "Aligned and correct",
  ALIGNED_INCORRECT: "Aligned and incorrect",
  OVERRIDE_CORRECT: "Override correct",
  OVERRIDE_INCORRECT: "Override incorrect",
  INCONCLUSIVE: "Inconclusive",
};

/**
 * Renders the private owner view for decision accountability records.
 * Failure mode: unavailable persistence renders an explicit unavailable state and never substitutes zero-valued metrics.
 */
export default async function DecisionAccountabilityPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");

  let summary: DecisionAccountabilitySummary | null = null;
  let decisions: DecisionRow[] | null = null;
  try {
    [summary, decisions] = await Promise.all([
      getDecisionAccountabilitySummary(),
      prisma.decisionRecord.findMany({
        where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          type: true,
          context: true,
          aiModel: true,
          aiRecommendation: true,
          aiConfidence: true,
          humanDecision: true,
          humanDecisionConfidence: true,
          alignedWithAi: true,
          outcomeRecordedAt: true,
          outcomeAiWasCorrect: true,
          outcomeHumanWasCorrect: true,
          aiAccountabilityTriggered: true,
          humanAccountabilityTriggered: true,
          reviewed: true,
          createdAt: true,
        },
      }),
    ]);
  } catch (error) {
    console.error("[decision-accountability] admin page failed", error instanceof Error ? error.name : "unknown");
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <Link href="/admin" className={styles.backLink}>
            <ArrowLeft size={16} aria-hidden="true" /> Admin overview
          </Link>
          <span className={styles.overline}>Owner Dashboard</span>
          <h1 className={styles.title}>Decision Accountability</h1>
          <p className={styles.intro}>
            Private records of user-submitted recommendations, human decisions, and outcomes. SkillOS does not verify that a model produced a submitted recommendation or independently verify a reported outcome.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-3)" }}>
          <Scales size={44} weight="duotone" className={styles.heroIcon} aria-hidden="true" />
          {summary !== null && decisions !== null && (
            <a
              href="/api/admin/decisions/export"
              download
              className="btn btn--secondary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "var(--space-2)",
                fontSize: "var(--text-sm)",
                whiteSpace: "nowrap",
              }}
            >
              <DownloadSimple size={16} weight="bold" aria-hidden="true" />
              Export CSV
            </a>
          )}
        </div>
      </div>

      {summary === null || decisions === null ? (
        <section className={styles.unavailable} role="status">
          <WarningCircle size={28} weight="duotone" aria-hidden="true" />
          <div>
            <h2>Decision accountability storage is unavailable</h2>
            <p>No record counts or reported outcome rates are being inferred. Apply the DecisionRecord migration and verify database connectivity before using this dashboard.</p>
          </div>
        </section>
      ) : (
        <>
          <section className={styles.metrics} aria-label="Decision accountability summary">
            <MetricCard label="Decision records" value={summary.totalDecisions.toLocaleString()} detail="all recorded decisions" />
            <MetricCard label="Different from reported AI" value={summary.overriddenDecisions.toLocaleString()} detail={`${summary.alignedDecisions.toLocaleString()} aligned of ${summary.comparedDecisions.toLocaleString()} compared records`} />
            <MetricCard label="Outcome reports" value={summary.outcomesRecorded.toLocaleString()} detail="entered by a user; not independently verified" />
            <MetricCard label="Reviews pending" value={(summary.pendingAiReviews + summary.pendingHumanReviews).toLocaleString()} detail={`${summary.pendingAiReviews} AI · ${summary.pendingHumanReviews} human`} alert={(summary.pendingAiReviews + summary.pendingHumanReviews) > 0} />
          </section>

          <section className={styles.panel} aria-labelledby="reported-outcomes-heading">
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.overline}>User-reported outcomes</span>
                <h2 id="reported-outcomes-heading">Reported correctness by confidence band</h2>
              </div>
              <p>Confidence is caller-reported. Each band needs {MIN_REPORTED_OUTCOMES_FOR_RATE} reported outcomes before a percentage is shown; the percentage is not independently verified model calibration.</p>
            </div>
            <div className={styles.calibrationGrid}>
              {(["HIGH", "MEDIUM", "LOW"] as const).map((confidence) => {
                const reportedAccuracy = summary.reportedAccuracyByConfidence[confidence];
                return (
                  <div key={confidence} className={styles.calibrationCard}>
                    <span className={styles.confidence}>{confidence}</span>
                    {reportedAccuracy.state === "SUFFICIENT_REPORTED_OUTCOMES" ? (
                      <strong>{reportedAccuracy.reportedAccuracyPercent}% reported correct</strong>
                    ) : (
                      <strong>Too few reports</strong>
                    )}
                    <p>
                      {reportedAccuracy.correctReports} reported correct of {reportedAccuracy.evaluatedReports}
                      {reportedAccuracy.state === "INSUFFICIENT_REPORTED_OUTCOMES" ? ` · ${Math.max(0, MIN_REPORTED_OUTCOMES_FOR_RATE - reportedAccuracy.evaluatedReports)} more required` : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="records-heading">
            <div className={styles.panelHeader}>
              <div>
                <span className={styles.overline}>Latest 25</span>
                <h2 id="records-heading">Decision records</h2>
              </div>
              <p>Full recommendations and reasons remain available through the admin-only API.</p>
            </div>
            {decisions.length === 0 ? (
              <div className={styles.empty}>
                <CheckCircle size={28} weight="duotone" aria-hidden="true" />
                <p>No consequential decisions have been recorded yet.</p>
              </div>
            ) : (
              <ol className={styles.recordList}>
                {decisions.map((decision) => {
                  const scenario = classifyDecisionScenario({
                    alignedWithAi: decision.alignedWithAi,
                    outcomeRecordedAt: decision.outcomeRecordedAt,
                    aiWasCorrect: decision.outcomeAiWasCorrect,
                    humanWasCorrect: decision.outcomeHumanWasCorrect,
                  });
                  const reviewRequired = (decision.aiAccountabilityTriggered || decision.humanAccountabilityTriggered) && !decision.reviewed;
                  return (
                    <li key={decision.id} className={styles.record}>
                      <div className={styles.recordTop}>
                        <span className={styles.type}>{decision.type.replaceAll("_", " ")}</span>
                        <time dateTime={decision.createdAt.toISOString()}>{formatDate(decision.createdAt)}</time>
                      </div>
                      <p className={styles.context}>{decision.context}</p>
                      <div className={styles.decisionFlow}>
                        <span>{decision.aiRecommendation ? `AI: ${decision.aiRecommendation} (${decision.aiConfidence ?? "confidence not recorded"})` : "No AI recommendation recorded"}</span>
                        <span aria-hidden="true">→</span>
                        <span>Human: {decision.humanDecision} ({decision.humanDecisionConfidence})</span>
                      </div>
                      <div className={styles.badges}>
                        <span className={`${styles.badge} ${styles[`scenario_${scenario}`]}`}>{SCENARIO_LABELS[scenario]}</span>
                        {reviewRequired && <span className={`${styles.badge} ${styles.reviewRequired}`}>Review required</span>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/**
 * Renders one live metric with an optional attention state.
 * Failure mode: receives formatted values from the caller, which keeps missing storage distinct from a real zero.
 */
function MetricCard(input: { label: string; value: string; detail: string; alert?: boolean }): React.JSX.Element {
  return (
    <article className={`${styles.metricCard} ${input.alert ? styles.metricAlert : ""}`}>
      <span>{input.label}</span>
      <strong>{input.value}</strong>
      <p>{input.detail}</p>
    </article>
  );
}

/**
 * Formats a recorded UTC timestamp for the operator without changing its stored value.
 * Failure mode: invalid dates cannot enter through Prisma DateTime fields; formatting preserves the original timestamp in a time element.
 */
function formatDate(timestamp: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(timestamp);
}
