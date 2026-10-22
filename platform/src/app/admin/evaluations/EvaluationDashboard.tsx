"use client";

import { FormEvent, useMemo, useState } from "react";
import styles from "./EvaluationDashboard.module.css";

type SkillOption = {
  skillName: string;
  displayName: string;
  domain: string;
  version: string;
};

type EvaluationRunSummary = {
  id: string;
  skillId: string;
  skillVersion: string;
  finalVerdict: "pass" | "fail" | "inconclusive";
  passToTheK: number;
  passAtK: number;
  kValue: number;
  totalCases: number;
  completedAt?: string;
};

type ValidationHistoryEntry = {
  id: string;
  skillName: string;
  displayName: string;
  overallResult: string;
  modelUsed: string;
  modelTier: string;
  validatedAt: string;
};

interface EvaluationDashboardProps {
  skills: SkillOption[];
  initialRuns: EvaluationRunSummary[];
  evaluationEvidenceUnavailable: boolean;
  validationHistory: ValidationHistoryEntry[];
  validationHistoryUnavailable: boolean;
}

/**
 * Admin-only evaluation control surface.
 *
 * Failure modes: reports an API error inline and never synthesizes evaluation
 * output when the selected model provider is unavailable.
 */
export function EvaluationDashboard({
  skills,
  initialRuns,
  evaluationEvidenceUnavailable,
  validationHistory,
  validationHistoryUnavailable,
}: EvaluationDashboardProps) {
  const [selectedSkill, setSelectedSkill] = useState(skills[0]?.skillName ?? "");
  const [kValue, setKValue] = useState(3);
  const [runs, setRuns] = useState(initialRuns);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "error" | "success"; message: string } | null>(null);

  const selectedSkillLabel = useMemo(
    () => skills.find((skill) => skill.skillName === selectedSkill)?.displayName ?? selectedSkill,
    [selectedSkill, skills],
  );

  async function submitEvaluation(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selectedSkill) {
      setFeedback({ kind: "error", message: "Select a registry skill before starting an evaluation." });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillName: selectedSkill, kValue }),
      });
      const payload = await response.json() as { error?: string; run?: EvaluationRunSummary; auditLogStatus?: "recorded" | "unavailable" };
      if (!response.ok || !payload.run) {
        throw new Error(payload.error ?? `Evaluation request failed with HTTP ${response.status}.`);
      }
      setRuns((currentRuns) => [payload.run!, ...currentRuns]);
      setFeedback({
        kind: payload.auditLogStatus === "unavailable" ? "error" : "success",
        message: payload.auditLogStatus === "unavailable"
          ? `${selectedSkillLabel} evaluation evidence was recorded with verdict: ${payload.run.finalVerdict.toUpperCase()}, but the separate admin event log is unavailable.`
          : `${selectedSkillLabel} evaluation completed with verdict: ${payload.run.finalVerdict.toUpperCase()}.`,
      });
    } catch (error: unknown) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Evaluation request failed before a result was recorded.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className={styles.dashboard} aria-labelledby="evaluation-heading">
      <header>
        <h1 id="evaluation-heading">Skill evaluations</h1>
        <p>Run real-provider, multi-trial evaluations. A missing provider is reported as unavailable; it never produces a simulated score.</p>
      </header>

      <form className={`form ${styles.form}`} data-form="evaluation" onSubmit={submitEvaluation}>
        <label htmlFor="evaluation-skill">
          Skill
          <select id="evaluation-skill" value={selectedSkill} onChange={(event) => setSelectedSkill(event.target.value)} disabled={isSubmitting || skills.length === 0}>
            {skills.length === 0 ? <option value="">No registry skills available</option> : skills.map((skill) => (
              <option key={skill.skillName} value={skill.skillName}>{skill.displayName} — {skill.domain} (v{skill.version})</option>
            ))}
          </select>
        </label>
        <label htmlFor="evaluation-trials">
          Trials per case
          <select id="evaluation-trials" value={kValue} onChange={(event) => setKValue(Number(event.target.value))} disabled={isSubmitting}>
            {[3, 4, 5].map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <button type="submit" className="btn btn--primary" disabled={isSubmitting || !selectedSkill}>
          {isSubmitting ? "Running real evaluation…" : "Run evaluation"}
        </button>
        {feedback && <p className={styles.feedback} role={feedback.kind === "error" ? "alert" : "status"}>{feedback.message}</p>}
      </form>

      <section className={styles.section} aria-labelledby="evaluation-runs-heading">
        <h2 id="evaluation-runs-heading">Recent evaluation runs</h2>
        {evaluationEvidenceUnavailable ? <p role="alert">Evaluation evidence storage is unavailable. This screen cannot confirm whether prior evaluation runs exist.</p> : runs.length === 0 ? <p>No durable evaluation runs are recorded.</p> : (
          <div className={styles.tableWrap}><table className="dataTable">
            <thead><tr><th scope="col">Skill</th><th scope="col">Verdict</th><th scope="col">pass^k</th><th scope="col">pass@k</th><th scope="col">Cases</th><th scope="col">Completed</th></tr></thead>
            <tbody>{runs.map((run) => <tr key={run.id}>
              <td>{run.skillId} v{run.skillVersion}</td><td>{run.finalVerdict.toUpperCase()}</td>
              <td>{(run.passToTheK * 100).toFixed(1)}% (k={run.kValue})</td><td>{(run.passAtK * 100).toFixed(1)}%</td>
              <td>{run.totalCases}</td><td>{run.completedAt ? new Date(run.completedAt).toLocaleString() : "Not recorded"}</td>
            </tr>)}</tbody>
          </table></div>
        )}
      </section>

      <section className={styles.section} aria-labelledby="validation-history-heading">
        <h2 id="validation-history-heading">Validation history</h2>
        {validationHistoryUnavailable ? <p role="alert">Validation history storage is unavailable. This screen cannot confirm whether prior validation records exist.</p> : validationHistory.length === 0 ? <p>No persisted validation history is available.</p> : (
          <div className={styles.tableWrap}><table className="dataTable">
            <thead><tr><th scope="col">Skill</th><th scope="col">Result</th><th scope="col">Model</th><th scope="col">Tier</th><th scope="col">Validated</th></tr></thead>
            <tbody>{validationHistory.map((entry) => <tr key={entry.id}>
              <td>{entry.displayName}</td><td>{entry.overallResult}</td><td>{entry.modelUsed}</td><td>{entry.modelTier}</td><td>{new Date(entry.validatedAt).toLocaleString()}</td>
            </tr>)}</tbody>
          </table></div>
        )}
      </section>
    </section>
  );
}

