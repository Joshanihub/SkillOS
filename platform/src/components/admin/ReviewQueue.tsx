"use client";

import { useState, useTransition } from "react";
import {
  CheckCircle,
  WarningCircle,
  ArrowClockwise,
  ChatText,
  XCircle,
  CaretDown,
  CaretUp,
} from "@phosphor-icons/react";
import { DiffViewer } from "./DiffViewer";
import styles from "../../app/admin/Admin.module.css";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ReviewContribution {
  id: string;
  status: string;
  skillName: string;
  type: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  prUrl: string | null;
  reviewNotes: string | null;
  sourceContent: string | null;
  artifactSha256: string | null;
  securityReport: string | null;
  sourceReleasePending?: boolean;
  user: { name: string | null; email: string | null; githubHandle: string | null };
  canonicalContent?: string;
}

const STATUS_BADGE: Record<string, { label: string; color: string }> = {
  pending:           { label: "Pending",           color: "#e8601f" },
  changes_requested: { label: "Changes Requested", color: "#a78bfa" },
  approved:          { label: "Approved",          color: "#10b981" },
  rejected:          { label: "Rejected",          color: "#ef4444" },
};

const TYPE_LABEL: Record<string, string> = {
  new_skill:         "New Skill",
  skill_update:      "Skill Update",
  bug_report:        "Bug Report",
  studio_submission: "Studio Submission",
};

// ─── Toast ────────────────────────────────────────────────────────────────────

type Toast = { id: number; type: "success" | "error"; message: string };

function ToastBar({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div style={{ position: "fixed", bottom: "1.5rem", right: "1.5rem", zIndex: 9999, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {toasts.map((t) => (
        <div
          key={t.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.6rem",
            padding: "0.75rem 1rem",
            borderRadius: "0.5rem",
            background: t.type === "success" ? "#0d2a1a" : "#2a0d0d",
            border: `1px solid ${t.type === "success" ? "#10b981" : "#ef4444"}`,
            color: t.type === "success" ? "#10b981" : "#ef4444",
            fontSize: "0.875rem",
            minWidth: "280px",
            boxShadow: "0 4px 24px rgba(0,0,0,0.4)",
          }}
        >
          {t.type === "success" ? <CheckCircle size={18} weight="fill" /> : <WarningCircle size={18} weight="fill" />}
          <span style={{ flex: 1, color: "var(--text-primary)" }}>{t.message}</span>
          <button
            onClick={() => dismiss(t.id)}
            style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: "var(--text-tertiary)" }}
            aria-label="Dismiss notification"
          >
            <XCircle size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ─── Single Card ──────────────────────────────────────────────────────────────

function ContributionCard({
  c,
  onAction,
}: {
  c: ReviewContribution;
  onAction: (id: string, action: "approve" | "reject" | "changes_requested", notes?: string) => Promise<void>;
}) {
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [notes, setNotes] = useState(c.reviewNotes ?? "");
  const [showDiff, setShowDiff] = useState(false);
  const [, startTransition] = useTransition();

  const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.pending;

  async function submit(action: "approve" | "reject" | "changes_requested") {
    setPendingAction(action);
    try {
      await onAction(c.id, action, notes || undefined);
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <div className="card" id={`contribution-${c.id}`} style={{ marginBottom: "1rem" }}>
      <div className={styles.queueItemLayout}>
        {/* Main content */}
        <div className={styles.queueItemMain}>
          <div className={styles.queueItemHeader}>
            <span className={styles.queueItemTitle}>{c.skillName}</span>
            <span className="badge" style={{ background: `${badge.color}20`, color: badge.color, borderColor: `${badge.color}40` }}>
              {badge.label}
            </span>
            <span className="badge">{TYPE_LABEL[c.type] ?? c.type}</span>
          </div>

          <p className={styles.queueItemDesc}>{c.description}</p>

          <div className={styles.queueItemMeta}>
            By <strong>{c.user.githubHandle ?? c.user.name ?? c.user.email ?? "Unknown"}</strong>
            {" · "}
            {new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
            {c.prUrl && (
              <> · <a href={c.prUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>View PR ↗</a></>
            )}
          </div>

          {/* Artifact diff — collapsible */}
          {c.sourceContent ? (
            <div style={{ marginTop: "0.75rem" }}>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => startTransition(() => setShowDiff((v) => !v))}
                style={{ fontSize: "0.8rem", gap: "0.35rem" }}
              >
                {showDiff ? <CaretUp size={14} /> : <CaretDown size={14} />}
                {showDiff ? "Hide" : "Inspect"} artifact diff &amp; evidence
              </button>
              {showDiff && (
                <div style={{ marginTop: "0.75rem" }}>
                  <p className={styles.artifactHash}>SHA-256: {c.artifactSha256 ?? "not recorded"}</p>
                  {c.securityReport && <pre className={styles.artifactEvidence}>{c.securityReport}</pre>}
                  <DiffViewer
                    before={c.type === "new_skill" ? "" : (c.canonicalContent ?? "")}
                    after={c.sourceContent}
                  />
                </div>
              )}
            </div>
          ) : (
            <p className={styles.artifactUnavailable}>
              No submitted artifact was retained for this contribution. Do not approve without source evidence.
            </p>
          )}

          {/* Inline review notes */}
          {showNotes && (
            <div style={{ marginTop: "0.75rem" }}>
              <label htmlFor={`notes-${c.id}`} style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: "0.25rem" }}>
                Review notes (visible to contributor)
              </label>
              <textarea
                id={`notes-${c.id}`}
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Explain what changes are needed, why the skill was rejected, etc."
                style={{
                  width: "100%",
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border-primary)",
                  borderRadius: "0.375rem",
                  color: "var(--text-primary)",
                  padding: "0.5rem 0.75rem",
                  fontSize: "0.875rem",
                  resize: "vertical",
                  fontFamily: "inherit",
                }}
              />
            </div>
          )}

          {c.reviewNotes && !showNotes && (
            <div className={styles.reviewNotes}>
              <strong>Prior review notes:</strong> {c.reviewNotes}
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className={styles.queueItemActions}>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            id={`approve-${c.id}`}
            disabled={!!pendingAction}
            onClick={() => submit("approve")}
          >
            {pendingAction === "approve" ? <ArrowClockwise size={14} className="spin" /> : <CheckCircle size={14} weight="fill" />}
            Approve
          </button>

          <button
            type="button"
            className="btn btn--secondary btn--sm"
            id={`changes-${c.id}`}
            disabled={!!pendingAction}
            onClick={() => {
              setShowNotes(true);
              submit("changes_requested");
            }}
          >
            {pendingAction === "changes_requested" ? <ArrowClockwise size={14} className="spin" /> : <ChatText size={14} weight="bold" />}
            Request Changes
          </button>

          <button
            type="button"
            className="btn btn--ghost btn--sm"
            id={`notes-btn-${c.id}`}
            onClick={() => setShowNotes((v) => !v)}
            title="Add review notes"
          >
            <ChatText size={14} />
            {showNotes ? "Hide notes" : "Add notes"}
          </button>

          <button
            type="button"
            className="btn btn--ghost btn--sm"
            id={`reject-${c.id}`}
            disabled={!!pendingAction}
            onClick={() => {
              setShowNotes(true);
              submit("reject");
            }}
            style={{ color: "#ef4444" }}
          >
            {pendingAction === "reject" ? <ArrowClockwise size={14} className="spin" /> : <XCircle size={14} weight="bold" />}
            Reject
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function ReviewQueue({
  initialContributions,
  recentlyReviewed,
  canonicalSkillMap,
}: {
  initialContributions: ReviewContribution[];
  recentlyReviewed: ReviewContribution[];
  canonicalSkillMap: Record<string, string>;
}) {
  const [contributions, setContributions] = useState(initialContributions);
  const [reviewedContributions, setReviewedContributions] = useState(recentlyReviewed);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isLoading = isSubmitting;
  let toastId = 0;

  function addToast(type: "success" | "error", message: string) {
    const id = ++toastId;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4500);
  }

  function dismissToast(id: number) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  async function handleAction(
    id: string,
    action: "approve" | "reject" | "changes_requested" | "publish",
    notes?: string
  ) {
    if (action !== "publish") {
      // Pending cards disappear optimistically; the response determines publication state.
      setContributions((prev) => prev.filter((c) => c.id !== id));
    }
    setIsSubmitting(true);
    let responseReceived = false;

    try {
      const res = await fetch(`/api/admin/contributions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, review_notes: notes }),
      });
      responseReceived = true;

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      const data = await res.json().catch(() => null) as {
        publicationStatus?: "published" | "already_published" | "source_release_required" | "source_release_verified" | "not_applicable";
        notificationStatus?: "accepted" | "unconfigured" | "failed" | "not_applicable";
      } | null;
      const label = action === "approve" ? "Approved" : action === "reject" ? "Rejected" : action === "publish" ? "Release verification" : "Changes requested";
      if (!data) {
        addToast("success", `${label} saved. Refresh the queue to confirm its final publication state.`);
        return;
      }

      if (action === "publish" && data.publicationStatus === "source_release_verified") {
        setReviewedContributions((prev) => prev.filter((contribution) => contribution.id !== id));
      }

      const publicationMessage = action !== "approve" && action !== "publish"
        ? ""
        : data.publicationStatus === "published"
          ? " The skill is published in the database-backed registry."
          : data.publicationStatus === "already_published"
            ? " The skill was already published."
            : data.publicationStatus === "source_release_required"
              ? " A reviewed source release and deployment are still required; it is not live yet."
              : data.publicationStatus === "source_release_verified"
                ? " The deployed packaged artifact matches the approved contribution and its integrity manifest."
              : " The review was saved; publication was not applicable to this contribution.";
      const notificationMessage = data.notificationStatus === "accepted"
        ? " A notification request was accepted; final delivery is not confirmed."
        : data.notificationStatus === "unconfigured"
          ? " Email notification is not configured in this environment."
          : data.notificationStatus === "failed"
            ? " The review succeeded, but the notification request failed."
            : "";
      addToast("success", `${label} successfully.${publicationMessage}${notificationMessage}`);
    } catch (err: unknown) {
      if (action !== "publish") {
        const original = initialContributions.find((c) => c.id === id);
        if (original) setContributions((prev) => [original, ...prev]);
      }
      const message = responseReceived
        ? (err instanceof Error ? err.message : "Action failed. Try again.")
        : "The server did not confirm the outcome. Refresh the queue before retrying.";
      addToast("error", message);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (contributions.length === 0) {
    return (
      <>
        <div className={`card ${styles.emptyQueue}`}>
          <div className={styles.emptyQueueIcon}>
            <CheckCircle size={32} weight="duotone" aria-hidden="true" />
          </div>
          <h2>Queue is clear</h2>
          <p className={styles.emptyQueueDesc}>All contributions have been reviewed. Nothing pending.</p>
        </div>
        <ToastBar toasts={toasts} dismiss={dismissToast} />
        {reviewedContributions.length > 0 && <RecentTable rows={reviewedContributions} onVerify={handleAction} />}
      </>
    );
  }

  return (
    <>
      <div className={styles.queueList}>
        {contributions.map((c) => (
          <ContributionCard
            key={c.id}
            c={{ ...c, canonicalContent: canonicalSkillMap[c.skillName] ?? "" }}
            onAction={handleAction}
          />
        ))}
      </div>
      {reviewedContributions.length > 0 && <RecentTable rows={reviewedContributions} onVerify={handleAction} />}
      <ToastBar toasts={toasts} dismiss={dismissToast} />
    </>
  );
}

function RecentTable({
  rows,
  onVerify,
}: {
  rows: ReviewContribution[];
  onVerify: (id: string, action: "publish", notes?: string) => Promise<void>;
}) {
  return (
    <>
      <h2 className={styles.cardTitle} style={{ marginTop: "2rem" }}>Recently Reviewed</h2>
      <div className={`card ${styles.tableContainer}`}>
        <table className={styles.dataTable}>
          <thead>
            <tr>{["Skill", "Type", "By", "Status", "Updated", "Release"].map((h) => <th key={h} scope="col">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.pending;
              return (
                <tr key={c.id}>
                  <td style={{ fontWeight: 600 }}>{c.skillName}</td>
                  <td style={{ color: "var(--text-secondary)" }}>{TYPE_LABEL[c.type] ?? c.type}</td>
                  <td style={{ color: "var(--text-secondary)" }}>{c.user.githubHandle ?? c.user.name ?? "—"}</td>
                  <td>
                    <span className="badge" style={{ background: `${badge.color}20`, color: badge.color, borderColor: `${badge.color}40` }}>
                      {badge.label}
                    </span>
                  </td>
                  <td style={{ color: "var(--text-tertiary)" }}>
                    {new Date(c.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  </td>
                  <td>
                    {c.sourceReleasePending && (
                      <button
                        className="btn btn--secondary btn--sm"
                        type="button"
                        onClick={() => void onVerify(c.id, "publish")}
                        aria-label={`Verify deployed source release for ${c.skillName}`}
                      >
                        <ArrowClockwise size={14} aria-hidden="true" /> Verify release
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
