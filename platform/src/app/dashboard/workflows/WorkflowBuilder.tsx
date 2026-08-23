"use client";

import { useId, useState } from "react";
import { ArrowRight, CheckCircle, Lightning, Plus, Shuffle, Sparkle } from "@phosphor-icons/react";

type Template = "issue" | "research" | "review";
type TriggerType = "github_issue" | "research_request" | "pull_request";
type StoredWorkflow = { id: string; name: string; status: string; triggerType: string; updatedAt: string; runCount: number };

const templates: Record<Template, { title: string; trigger: string; triggerType: TriggerType; skill: string; outcome: string }> = {
  issue: { title: "Triage GitHub issues", trigger: "New GitHub issue", triggerType: "github_issue", skill: "software_architect", outcome: "Post a concise Slack brief" },
  research: { title: "Research with receipts", trigger: "New research request", triggerType: "research_request", skill: "fact_checker", outcome: "Save cited findings to Notion" },
  review: { title: "Ship-ready review", trigger: "Pull request opened", triggerType: "pull_request", skill: "hallucination_guard", outcome: "Return a risk-ranked review" },
};

export function WorkflowBuilder({ initialWorkflows }: { initialWorkflows: StoredWorkflow[] }) {
  const [template, setTemplate] = useState<Template>("issue");
  const [savedWorkflowId, setSavedWorkflowId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [queueing, setQueueing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvalRunId, setApprovalRunId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [workflows, setWorkflows] = useState(initialWorkflows);
  const headingId = useId();
  const active = templates[template];

  async function saveWorkflow() {
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: active.title,
          description: `Template workflow: ${active.trigger} → ${active.skill} → ${active.outcome}`,
          triggerType: active.triggerType,
          skillName: active.skill,
          outcome: active.outcome,
          delivery: "slack",
          requiresApproval: true,
        }),
      });
      const payload = await response.json() as { workflow?: { id: string; name: string; status: string; triggerType: string; updatedAt: string }; error?: string };
      if (!response.ok || !payload.workflow) throw new Error(payload.error ?? "Unable to save workflow");
      setSavedWorkflowId(payload.workflow.id);
      setWorkflows((current) => [{ ...payload.workflow!, runCount: 0 }, ...current]);
      setNotice("Workflow saved. GitHub deliveries become drafts and must be approved before the worker can post to Slack.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save workflow");
    } finally {
      setSaving(false);
    }
  }

  async function queueRun(workflowId: string) {
    setQueueing(true);
    setNotice("");
    try {
      const response = await fetch(`/api/workflows/${workflowId}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: { source: "workflow_studio" } }),
      });
      const payload = await response.json() as { run?: { id: string; status: string }; error?: string };
      if (!response.ok || !payload.run) throw new Error(payload.error ?? "Unable to queue run");
      setApprovalRunId(payload.run.status === "awaiting_approval" ? payload.run.id : null);
      setNotice(`Run recorded as ${payload.run.status.replace(/_/g, " ")}. Approval is required before the scheduled worker can deliver it.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to queue run");
    } finally {
      setQueueing(false);
    }
  }

  async function approveRun(runId: string) {
    if (!savedWorkflowId) return;
    setApproving(true);
    try {
      const response = await fetch(`/api/workflows/${savedWorkflowId}/runs/${runId}/approve`, { method: "POST" });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Unable to approve run");
      setApprovalRunId(null);
      setNotice("Run approved and queued for the protected workflow worker.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to approve run");
    } finally {
      setApproving(false);
    }
  }

  return (
    <section className="workflow-builder" aria-labelledby={headingId}>
      <div className="workflow-builder__intro">
        <span className="overline">Phase 4.4 · Workflow studio</span>
        <h1 id={headingId}>Make agents do the <em>follow-through.</em></h1>
        <p>Start with a responsible default, then connect the trigger, specialised skill, and verifiable outcome.</p>
      </div>

      <div className="workflow-builder__templates" role="tablist" aria-label="Workflow templates">
        {(Object.keys(templates) as Template[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={template === key} className={`workflow-template${template === key ? " workflow-template--selected" : ""}`} onClick={() => { setTemplate(key); setSavedWorkflowId(null); setApprovalRunId(null); setNotice(""); }}>
            <Shuffle size={16} aria-hidden="true" /> {templates[key].title}
          </button>
        ))}
      </div>

      <div className="workflow-canvas" aria-label={`${active.title} workflow preview`}>
        <WorkflowNode label="Trigger" value={active.trigger} icon={<Lightning size={20} />} />
        <ArrowRight className="workflow-canvas__arrow" size={20} aria-hidden="true" />
        <WorkflowNode label="Skill" value={active.skill} icon={<Sparkle size={20} />} featured />
        <ArrowRight className="workflow-canvas__arrow" size={20} aria-hidden="true" />
        <WorkflowNode label="Verified outcome" value={active.outcome} icon={<CheckCircle size={20} />} />
      </div>

      <div className="workflow-builder__footer">
        <p><span className="workflow-builder__status" /> Workflows require approval before an external action can run.</p>
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
          {approvalRunId && <button type="button" className="btn btn--outline" disabled={approving} onClick={() => void approveRun(approvalRunId)}>{approving ? "Approving…" : "Approve queued run"}</button>}
          {savedWorkflowId && <button type="button" className="btn btn--outline" disabled={queueing} onClick={() => void queueRun(savedWorkflowId)}>{queueing ? "Queueing…" : "Queue a manual run"}</button>}
          <button type="button" className="btn btn--primary" disabled={saving} onClick={() => void saveWorkflow()}><Plus size={16} weight="bold" /> {saving ? "Saving…" : savedWorkflowId ? "Save as new workflow" : "Save workflow"}</button>
        </div>
      </div>
      {notice && <p className="workflow-builder__confirmation" role="status">{notice}</p>}

      <section style={{ marginTop: "var(--space-12)" }} aria-labelledby="saved-workflows-title">
        <span className="overline">Saved workflows</span>
        <h2 id="saved-workflows-title" style={{ fontFamily: "var(--font-display)", fontWeight: 400, marginTop: "var(--space-2)" }}>Your automation library</h2>
        {workflows.length === 0 ? (
          <p style={{ color: "var(--text-secondary)", marginTop: "var(--space-4)" }}>Save a template above to create your first workflow.</p>
        ) : (
          <div style={{ display: "grid", gap: "var(--space-3)", marginTop: "var(--space-6)" }}>
            {workflows.map((workflow) => <div key={workflow.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-4)", padding: "var(--space-5)" }}><div><strong>{workflow.name}</strong><p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginTop: "var(--space-1)" }}>{workflow.triggerType.replace(/_/g, " ")} · {workflow.runCount} run{workflow.runCount === 1 ? "" : "s"}</p></div><span className="badge badge--stable">{workflow.status}</span></div>)}
          </div>
        )}
      </section>
    </section>
  );
}

function WorkflowNode({ label, value, icon, featured = false }: { label: string; value: string; icon: React.ReactNode; featured?: boolean }) {
  return <div className={`workflow-node${featured ? " workflow-node--featured" : ""}`}><span className="workflow-node__icon" aria-hidden="true">{icon}</span><span className="workflow-node__label">{label}</span><strong>{value}</strong></div>;
}
