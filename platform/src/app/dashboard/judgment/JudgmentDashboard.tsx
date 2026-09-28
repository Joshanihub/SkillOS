"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Scales, Plus, CheckCircle, XCircle, ArrowsClockwise, ClockCountdown, Warning } from "@phosphor-icons/react";
import styles from "./Judgment.module.css";
import { DECISION_TYPES, AI_RECOMMENDATIONS, HUMAN_DECISIONS, AI_CONFIDENCES } from "@/lib/decision-accountability";

type Decision = {
  id: string;
  type: string;
  context: string;
  aiModel: string;
  aiRecommendation: string;
  aiConfidence: string;
  humanDecision: string;
  humanDecisionConfidence: string;
  humanStatedReason: string | null;
  alignedWithAi: boolean;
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
  aligned: number;
  withOutcome: number;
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

  const alignmentPct = stats.total > 0 ? Math.round((stats.aligned / stats.total) * 100) : 0;
  const aiAccuracyPct = stats.withOutcome > 0 ? Math.round((stats.aiCorrect / stats.withOutcome) * 100) : null;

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

    const body = {
      idempotencyKey: genKey(),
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

    startTransition(async () => {
      const res = await fetch("/api/decisions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || "Failed to save decision.");
        return;
      }
      setShowForm(false);
      // Refresh list
      const listRes = await fetch("/api/decisions?limit=50");
      if (listRes.ok) {
        const { decisions: fresh } = await listRes.json();
        setDecisions(fresh.map((d: Decision & { createdAt: string }) => ({ ...d, createdAt: new Date(d.createdAt).toISOString(), outcomeRecordedAt: d.outcomeRecordedAt ? new Date(d.outcomeRecordedAt).toISOString() : null })));
      }
      router.refresh();
    });
  }

  async function submitOutcome(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!outcomeFor) return;
    setError(null);
    const fd = new FormData(e.currentTarget);

    const body = {
      outcomeIdempotencyKey: genKey(),
      outcomeDescription: fd.get("outcomeDescription"),
      aiWasCorrect: fd.get("aiWasCorrect") === "true" ? true : fd.get("aiWasCorrect") === "false" ? false : null,
      humanWasCorrect: fd.get("humanWasCorrect") === "true" ? true : fd.get("humanWasCorrect") === "false" ? false : null,
      whatWeLearned: fd.get("whatWeLearned"),
    };

    startTransition(async () => {
      const res = await fetch(`/api/decisions/${outcomeFor.id}/outcome`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || "Failed to record outcome.");
        return;
      }
      setOutcomeFor(null);
      const listRes = await fetch("/api/decisions?limit=50");
      if (listRes.ok) {
        const { decisions: fresh } = await listRes.json();
        setDecisions(fresh.map((d: Decision & { createdAt: string }) => ({ ...d, createdAt: new Date(d.createdAt).toISOString(), outcomeRecordedAt: d.outcomeRecordedAt ? new Date(d.outcomeRecordedAt).toISOString() : null })));
      }
      router.refresh();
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
            <p className={styles.subtitle}>Log consequential AI-assisted decisions and track alignment with observed outcomes.</p>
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
          <div className={styles.statValue}>{stats.total}</div>
          <div className={styles.statLabel}>Total decisions</div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>{alignmentPct}%</div>
          <div className={styles.statLabel}>Aligned with AI</div>
          <div className={styles.statBar}>
            <div className={styles.statBarFill} style={{ width: `${alignmentPct}%` }} />
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>{stats.withOutcome}</div>
          <div className={styles.statLabel}>Outcomes recorded</div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>{aiAccuracyPct !== null ? `${aiAccuracyPct}%` : "—"}</div>
          <div className={styles.statLabel}>AI accuracy (from outcomes)</div>
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">{error}</div>
      )}

      {/* New decision form */}
      {showForm && (
        <div className={styles.formCard}>
          <h2>Log New Decision</h2>
          <form onSubmit={submitDecision} className={styles.form}>
            <div className={styles.row2}>
              <label className={styles.field}>
                <span>Decision Type</span>
                <select name="type" required>
                  {DECISION_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>AI Model Used</span>
                <input name="aiModel" placeholder="e.g. claude-sonnet-4-5" required maxLength={200} />
              </label>
            </div>

            <label className={styles.field}>
              <span>Context <small>(describe the situation — min 20 characters)</small></span>
              <textarea name="context" rows={3} required minLength={20} maxLength={10000} placeholder="What was the decision about? What information was available?" />
            </label>

            <div className={styles.row2}>
              <label className={styles.field}>
                <span>AI Recommendation</span>
                <select name="aiRecommendation" required>
                  {AI_RECOMMENDATIONS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>AI Confidence</span>
                <select name="aiConfidence" required>
                  {AI_CONFIDENCES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>

            <label className={styles.field}>
              <span>AI Reasoning <small>(min 20 characters)</small></span>
              <textarea name="aiReasoning" rows={3} required minLength={20} maxLength={50000} placeholder="What reasoning did the AI provide?" />
            </label>

            <div className={styles.row2}>
              <label className={styles.field}>
                <span>Your Decision</span>
                <select name="humanDecision" required>
                  {HUMAN_DECISIONS.map((d) => <option key={d}>{d}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>Your Confidence</span>
                <select name="humanDecisionConfidence" required>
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
              <span>What actually happened? <small>(min 50 characters)</small></span>
              <textarea name="outcomeDescription" rows={3} required minLength={50} maxLength={20000} />
            </label>
            <div className={styles.row2}>
              <label className={styles.field}>
                <span>Was the AI correct?</span>
                <select name="aiWasCorrect" required>
                  <option value="">— select —</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </label>
              <label className={styles.field}>
                <span>Was your decision correct?</span>
                <select name="humanWasCorrect" required>
                  <option value="">— select —</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </label>
            </div>
            <label className={styles.field}>
              <span>What did you learn? <small>(min 20 characters)</small></span>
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
  const alignedColor = d.alignedWithAi ? "var(--color-success, #22c55e)" : "var(--color-warning, #f59e0b)";
  const hasOutcome = d.outcomeRecordedAt !== null;

  return (
    <article className={styles.decisionCard} aria-label={`${d.type} decision`}>
      <div className={styles.cardHeader}>
        <span className={styles.decisionType}>{d.type.replace(/_/g, " ")}</span>
        <span className={styles.alignBadge} style={{ color: alignedColor }}>
          {d.alignedWithAi
            ? <><CheckCircle size={14} weight="fill" aria-hidden="true" /> Aligned</>
            : <><ArrowsClockwise size={14} weight="bold" aria-hidden="true" /> Override</>}
        </span>
        <time className={styles.cardDate} dateTime={d.createdAt}>
          {new Date(d.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
        </time>
      </div>

      <p className={styles.cardContext}>{d.context.slice(0, 200)}{d.context.length > 200 ? "…" : ""}</p>

      <div className={styles.cardMeta}>
        <span>AI: <strong>{d.aiRecommendation}</strong> ({d.aiConfidence})</span>
        <span>You: <strong>{d.humanDecision}</strong> ({d.humanDecisionConfidence})</span>
        <span>Model: {d.aiModel}</span>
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
