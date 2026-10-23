"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Scales, Plus, CheckCircle, XCircle, ArrowsClockwise, ClockCountdown, Warning } from "@phosphor-icons/react";
import styles from "./Judgment.module.css";
import { DECISION_TYPES, AI_RECOMMENDATIONS, HUMAN_DECISIONS, AI_CONFIDENCES } from "@/lib/decision-accountability";

type Decision = {
  id: string;
  type: string;
  context: string;
  aiModel: string | null;
  aiRecommendation: string | null;
  aiConfidence: string | null;
  humanDecision: string;
  humanDecisionConfidence: string;
  humanStatedReason: string | null;
  alignedWithAi: boolean | null;
  outcomeDescription: string | null;
  outcomeAiWasCorrect: boolean | null;
  outcomeHumanWasCorrect: boolean | null;
  outcomeLearned: string | null;
  outcomeRecordedAt: string | null;
  reviewed: boolean;
  createdAt: string;
};

type Stats = {
  total: number;
  comparisons: number;
  aligned: number;
  withOutcome: number;
  aiWithOutcome: number;
  aiCorrect: number;
};

function genKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function JudgmentDashboard({
  decisions: initial,
  stats,
  dataAvailable = true,
}: {
  decisions: Decision[];
  stats: Stats;
  dataAvailable?: boolean;
}) {
  const router = useRouter();
  const [decisions, setDecisions] = useState<Decision[]>(initial);
  const [showForm, setShowForm] = useState(false);
  const [outcomeFor, setOutcomeFor] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const pendingDecisionKey = useRef<{ fingerprint: string; key: string } | null>(null);
  const pendingOutcomeKey = useRef<{ decisionId: string; fingerprint: string; key: string } | null>(null);

  const alignmentPct = stats.comparisons > 0 ? Math.round((stats.aligned / stats.comparisons) * 100) : null;
  const reportedAiAccuracyPct = stats.aiWithOutcome > 0 ? Math.round((stats.aiCorrect / stats.aiWithOutcome) * 100) : null;

  async function submitDecision(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    const aiRec = fd.get("aiRecommendation") as string;
    const humanDec = fd.get("humanDecision") as string;

    // Simple alignment check for statedReason requirement
    const aligned = (aiRec === "APPROVE" && humanDec === "APPROVED") ||
      (aiRec === "REJECT" && humanDec === "REJECTED") ||
      (aiRec === "MODIFY" && humanDec === "MODIFIED") ||
      (aiRec === "DEFER" && humanDec === "DEFERRED");

    const statedReason = (fd.get("humanStatedReason") as string) || "";
    if (!aligned && statedReason.length < 50) {
      setError("When overriding the AI recommendation, a reason of at least 50 characters is required.");
      return;
    }

    const decisionPayload = {
      type: fd.get("type"),
      context: fd.get("context"),
      aiRecommendation: {
        model: fd.get("aiModel"),
        recommendation: aiRec,
        reasoning: fd.get("aiReasoning"),
        confidence: fd.get("aiConfidence"),
        evidenceCited: [],
        warningsIssued: [],
      },
      humanDecision: {
        decision: humanDec,
        confidence: fd.get("humanDecisionConfidence"),
        statedReason: statedReason || undefined,
        outcomePrediction: (fd.get("outcomePrediction") as string) || undefined,
      },
    };
    const decisionFingerprint = JSON.stringify(decisionPayload);
    const decisionKey = pendingDecisionKey.current?.fingerprint === decisionFingerprint
      ? pendingDecisionKey.current.key
      : genKey();
    pendingDecisionKey.current = { fingerprint: decisionFingerprint, key: decisionKey };
    const body = { ...decisionPayload, idempotencyKey: decisionKey };

    startTransition(async () => {
      let saved = false;
      try {
        const response = await fetch("/api/decisions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const responseBody = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(responseBody.error || "Failed to save decision.");
        saved = true;
        pendingDecisionKey.current = null;
        setShowForm(false);

        const listResponse = await fetch("/api/decisions?limit=50");
        if (!listResponse.ok) throw new Error("Decision saved, but the history list could not be refreshed. Reload this page to see it.");
        const { decisions: fresh } = await listResponse.json();
        setDecisions(fresh.map((d: Decision & { createdAt: string }) => ({ ...d, createdAt: new Date(d.createdAt).toISOString(), outcomeRecordedAt: d.outcomeRecordedAt ? new Date(d.outcomeRecordedAt).toISOString() : null })));
        router.refresh();
      } catch (reason) {
        setError(reason instanceof Error
          ? reason.message
          : saved ? "Decision saved, but the history list could not be refreshed. Reload this page to see it." : "Unable to save the decision.");
      }
    });
  }

  async function submitOutcome(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!outcomeFor) return;
    setError(null);
    const fd = new FormData(e.currentTarget);

    const outcomePayload = {
      outcomeDescription: fd.get("outcomeDescription"),
      aiWasCorrect: outcomeFor.aiRecommendation === null
        ? null
        : fd.get("aiWasCorrect") === "true" ? true : fd.get("aiWasCorrect") === "false" ? false : null,
      humanWasCorrect: fd.get("humanWasCorrect") === "true" ? true : fd.get("humanWasCorrect") === "false" ? false : null,
      whatWeLearned: fd.get("whatWeLearned"),
    };
    const outcomeFingerprint = JSON.stringify(outcomePayload);
    const outcomeKey = pendingOutcomeKey.current?.decisionId === outcomeFor.id
      && pendingOutcomeKey.current.fingerprint === outcomeFingerprint
      ? pendingOutcomeKey.current.key
      : genKey();
    pendingOutcomeKey.current = { decisionId: outcomeFor.id, fingerprint: outcomeFingerprint, key: outcomeKey };
    const body = { ...outcomePayload, outcomeIdempotencyKey: outcomeKey };

    startTransition(async () => {
      let saved = false;
      try {
        const response = await fetch(`/api/decisions/${outcomeFor.id}/outcome`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const responseBody = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(responseBody.error || "Failed to record outcome.");
        saved = true;
        pendingOutcomeKey.current = null;
        setOutcomeFor(null);
        const listResponse = await fetch("/api/decisions?limit=50");
        if (!listResponse.ok) throw new Error("Outcome saved, but the history list could not be refreshed. Reload this page to see it.");
        const { decisions: fresh } = await listResponse.json();
        setDecisions(fresh.map((d: Decision & { createdAt: string }) => ({ ...d, createdAt: new Date(d.createdAt).toISOString(), outcomeRecordedAt: d.outcomeRecordedAt ? new Date(d.outcomeRecordedAt).toISOString() : null })));
        router.refresh();
      } catch (reason) {
        setError(reason instanceof Error
          ? reason.message
          : saved ? "Outcome saved, but the history list could not be refreshed. Reload this page to see it." : "Unable to record the outcome.");
      }
    });
  }

  return (
    <div className="container section">
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.iconWrap}>
            <Scales size={28} weight="duotone" aria-hidden="true" />
          </div>
          <div>
            <h1>Judgment Layer</h1>
            <p className={styles.subtitle}>Record caller-reported recommendations, human decisions, and outcomes. SkillOS does not independently verify model execution or outcome correctness.</p>
          </div>
        </div>
        <button className="btn btn--primary" onClick={() => { setShowForm(true); setError(null); }} id="judgment-new-btn">
          <Plus size={16} weight="bold" aria-hidden="true" /> Log Decision
        </button>
      </div>

      {/* Storage unavailable notice */}
      {!dataAvailable && (
        <div role="status" style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-3)", padding: "var(--space-4)", background: "var(--amber-subtle, #fffbeb)", border: "1px solid var(--amber, #f59e0b)", borderRadius: "var(--radius-md)", marginBottom: "var(--space-6)", color: "var(--text-primary)" }}>
          <Warning size={20} weight="fill" style={{ color: "var(--amber, #f59e0b)", flexShrink: 0, marginTop: "0.125rem" }} aria-hidden="true" />
          <div>
            <strong>Decision storage is temporarily unavailable.</strong>
            <p style={{ marginTop: "var(--space-1)", fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
              No decision data is being inferred. Verify the database connection before logging or reading records. Existing data has not been changed.
            </p>
          </div>
        </div>
      )}

      {/* Stats bar */}
      <div className={styles.statsRow}>
        <div className={styles.statCard}>
          <div className={styles.statValue}>{dataAvailable ? stats.total : "—"}</div>
          <div className={styles.statLabel}>Total decisions</div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>{!dataAvailable || alignmentPct === null ? "—" : `${alignmentPct}%`}</div>
            <div className={styles.statLabel}>Alignment with caller-reported AI</div>
          <div className={styles.statLabel}>{dataAvailable ? `${stats.aligned} of ${stats.comparisons} comparisons` : "Comparison data unavailable"}</div>
          <div className={styles.statBar}>
            <div className={styles.statBarFill} style={{ width: `${dataAvailable ? alignmentPct ?? 0 : 0}%` }} />
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>{dataAvailable ? stats.withOutcome : "—"}</div>
            <div className={styles.statLabel}>User-reported outcomes</div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>{!dataAvailable || reportedAiAccuracyPct === null ? "—" : `${reportedAiAccuracyPct}%`}</div>
            <div className={styles.statLabel}>User-reported AI correctness</div>
          <div className={styles.statLabel}>{stats.aiCorrect} of {stats.aiWithOutcome} outcome reports</div>
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">{error}</div>
      )}

      {/* New decision form */}
      {showForm && (
        <div className={styles.formCard}>
          <h2>Log New Decision</h2>
          <p role="note">Model name, recommendation, confidence, and outcomes are submitted by the caller. SkillOS does not independently verify model execution or outcome correctness.</p>
          <form onSubmit={submitDecision} className={styles.form}>
            <div className={styles.row2}>
              <label className={styles.field}>
                <span>Decision Type</span>
                <select name="type" required defaultValue="">
                  <option value="" disabled>Choose a decision type</option>
                  {DECISION_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>Caller-reported AI model</span>
                <input name="aiModel" placeholder="e.g. claude-sonnet-4-5" required maxLength={200} />
              </label>
            </div>

            <label className={styles.field}>
              <span>Context <small>(describe the situation — min 20 characters)</small></span>
              <textarea name="context" rows={3} required minLength={20} maxLength={10000} placeholder="What was the decision about? What information was available?" />
            </label>

            <div className={styles.row2}>
              <label className={styles.field}>
                <span>Caller-reported AI recommendation</span>
                <select name="aiRecommendation" required defaultValue="">
                  <option value="" disabled>Choose a recommendation</option>
                  {AI_RECOMMENDATIONS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>Caller-reported AI confidence</span>
                <select name="aiConfidence" required defaultValue="">
                  <option value="" disabled>Choose a confidence band</option>
                  {AI_CONFIDENCES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>

            <label className={styles.field}>
                <span>Caller-reported AI reasoning <small>(min 20 characters)</small></span>
              <textarea name="aiReasoning" rows={3} required minLength={20} maxLength={50000} placeholder="What reasoning did the AI provide?" />
            </label>

            <div className={styles.row2}>
              <label className={styles.field}>
                <span>Your Decision</span>
                <select name="humanDecision" required defaultValue="">
                  <option value="" disabled>Choose your decision</option>
                  {HUMAN_DECISIONS.map((d) => <option key={d}>{d}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>Your Confidence</span>
                <select name="humanDecisionConfidence" required defaultValue="">
                  <option value="" disabled>Choose a confidence band</option>
                  {AI_CONFIDENCES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>

            <label className={styles.field}>
              <span>Your Reasoning <small>(required if overriding AI — min 50 chars)</small></span>
              <textarea name="humanStatedReason" rows={2} maxLength={10000} placeholder="Why did you decide this? Required if overriding the AI recommendation." />
            </label>

            <label className={styles.field}>
              <span>Outcome Prediction <small>(optional)</small></span>
              <textarea name="outcomePrediction" rows={2} maxLength={10000} placeholder="What outcome do you predict from this decision?" />
            </label>

            <div className={styles.formActions}>
              <button type="button" className="btn btn--secondary" onClick={() => setShowForm(false)}>Cancel</button>
              <button type="submit" className="btn btn--primary" disabled={isPending}>
                {isPending ? "Saving…" : "Log Decision"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Outcome form */}
      {outcomeFor && (
        <div className={styles.formCard}>
          <h2>Record Outcome</h2>
          <p className={styles.outcomeContext}>Decision: <em>{outcomeFor.context.slice(0, 120)}{outcomeFor.context.length > 120 ? "…" : ""}</em></p>
          <form onSubmit={submitOutcome} className={styles.form}>
            <label className={styles.field}>
                <span>What outcome are you reporting? <small>(min 50 characters)</small></span>
              <textarea name="outcomeDescription" rows={3} required minLength={50} maxLength={20000} />
            </label>
            <div className={styles.row2}>
              <label className={styles.field}>
                <span>Was the reported AI recommendation correct?</span>
                {outcomeFor.aiRecommendation === null ? (
                  <p role="note">No AI recommendation was recorded. AI correctness will be saved as not applicable.</p>
                ) : (
                  <select name="aiWasCorrect" required defaultValue="">
                    <option value="" disabled>Choose a response</option>
                    <option value="true">User reports yes</option>
                    <option value="false">User reports no</option>
                    <option value="null">Not known / not measured</option>
                  </select>
                )}
              </label>
              <label className={styles.field}>
                <span>Do you report your decision as correct?</span>
                <select name="humanWasCorrect" required defaultValue="">
                  <option value="" disabled>Choose a response</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                  <option value="null">Not known / not measured</option>
                </select>
              </label>
            </div>
            <label className={styles.field}>
              <span>What do you report learning? <small>(min 20 characters)</small></span>
              <textarea name="whatWeLearned" rows={2} required minLength={20} maxLength={20000} />
            </label>
            <div className={styles.formActions}>
              <button type="button" className="btn btn--secondary" onClick={() => setOutcomeFor(null)}>Cancel</button>
              <button type="submit" className="btn btn--primary" disabled={isPending}>
                {isPending ? "Saving…" : "Record Outcome"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Decision list */}
      {decisions.length === 0 ? (
        <div className={styles.empty}>
          <Scales size={48} weight="duotone" aria-hidden="true" />
          <h2>No decisions logged yet</h2>
          <p>Log a consequential AI-assisted decision to start tracking alignment and accountability.</p>
          <button className="btn btn--primary" onClick={() => setShowForm(true)}>Log your first decision</button>
        </div>
      ) : (
        <div className={styles.decisionList}>
          {decisions.map((d) => (
            <DecisionCard key={d.id} decision={d} onRecordOutcome={() => { setOutcomeFor(d); setError(null); }} />
          ))}
        </div>
      )}

      <div className={styles.backLink}>
        <Link href="/dashboard" className="btn btn--secondary btn--sm">← Back to Dashboard</Link>
      </div>
    </div>
  );
}

function DecisionCard({ decision: d, onRecordOutcome }: { decision: Decision; onRecordOutcome: () => void }) {
  const alignedColor = d.alignedWithAi === null
    ? "var(--text-tertiary)"
    : d.alignedWithAi ? "var(--color-success, #22c55e)" : "var(--color-warning, #f59e0b)";
  const hasOutcome = d.outcomeRecordedAt !== null;

  return (
    <article className={styles.decisionCard} aria-label={`${d.type} decision`}>
      <div className={styles.cardHeader}>
        <span className={styles.decisionType}>{d.type.replace(/_/g, " ")}</span>
        <span className={styles.alignBadge} style={{ color: alignedColor }}>
          {d.alignedWithAi === null
            ? <>Human only · not compared</>
            : d.alignedWithAi
              ? <><CheckCircle size={14} weight="fill" aria-hidden="true" /> Aligned</>
              : <><ArrowsClockwise size={14} weight="bold" aria-hidden="true" /> Override</>}
        </span>
        <time className={styles.cardDate} dateTime={d.createdAt}>
          {new Date(d.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
        </time>
      </div>

      <p className={styles.cardContext}>{d.context.slice(0, 200)}{d.context.length > 200 ? "…" : ""}</p>

      <div className={styles.cardMeta}>
        <span>{d.aiRecommendation ? <>AI: <strong>{d.aiRecommendation}</strong> ({d.aiConfidence ?? "confidence not recorded"})</> : "No AI recommendation recorded"}</span>
        <span>You: <strong>{d.humanDecision}</strong> ({d.humanDecisionConfidence})</span>
        {d.aiModel && <span>Model: {d.aiModel}</span>}
      </div>

      {hasOutcome ? (
        <div className={styles.outcomeRow}>
          <span className={styles.outcomeBadge}>
            {d.outcomeAiWasCorrect
              ? <><CheckCircle size={13} weight="fill" aria-hidden="true" /> AI was correct</>
              : <><XCircle size={13} weight="fill" aria-hidden="true" /> AI was wrong</>}
          </span>
          {d.outcomeLearned && <p className={styles.outcomeLearned}>{d.outcomeLearned.slice(0, 120)}…</p>}
        </div>
      ) : (
        <div className={styles.pendingOutcome}>
          <ClockCountdown size={14} weight="duotone" aria-hidden="true" />
          <span>Outcome pending</span>
          <button className="btn btn--secondary btn--sm" onClick={onRecordOutcome}>Record outcome</button>
        </div>
      )}
    </article>
  );
}
