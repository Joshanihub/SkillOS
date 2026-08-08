"use client";

import { useId, useState } from "react";
import { ArrowRight, CheckCircle, Lightning, Plus, Shuffle, Sparkle } from "@phosphor-icons/react";

type Template = "issue" | "research" | "review";
type TriggerType = "github_issue" | "research_request" | "pull_request";

const templates: Record<Template, { title: string; trigger: string; triggerType: TriggerType; skill: string; outcome: string }> = {
  issue: { title: "Triage GitHub issues", trigger: "New GitHub issue", triggerType: "github_issue", skill: "software_architect", outcome: "Post a concise Slack brief" },
  research: { title: "Research with receipts", trigger: "New research request", triggerType: "research_request", skill: "fact_checker", outcome: "Save cited findings to Notion" },
  review: { title: "Ship-ready review", trigger: "Pull request opened", triggerType: "pull_request", skill: "hallucination_guard", outcome: "Return a risk-ranked review" },
};

export function WorkflowBuilder() {
  const [template, setTemplate] = useState<Template>("issue");
  const [savedWorkflowId, setSavedWorkflowId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [queueing, setQueueing] = useState(false);
  const [notice, setNotice] = useState("");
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
          requiresApproval: true,
        }),
      });
      const payload = await response.json() as { workflow?: { id: string }; error?: string };
      if (!response.ok || !payload.workflow) throw new Error(payload.error ?? "Unable to save workflow");
      setSavedWorkflowId(payload.workflow.id);
      setNotice("Workflow saved. It is ready, but every run requires approval before an external action can execute.");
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
      const payload = await response.json() as { run?: { status: string }; error?: string };
      if (!response.ok || !payload.run) throw new Error(payload.error ?? "Unable to queue run");
      setNotice(`Run recorded as ${payload.run.status.replace(/_/g, " ")}. An executor is required to perform external actions.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to queue run");
    } finally {
      setQueueing(false);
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
          <button key={key} type="button" role="tab" aria-selected={template === key} className={`workflow-template${template === key ? " workflow-template--selected" : ""}`} onClick={() => { setTemplate(key); setSavedWorkflowId(null); setNotice(""); }}>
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
          {savedWorkflowId && <button type="button" className="btn btn--outline" disabled={queueing} onClick={() => void queueRun(savedWorkflowId)}>{queueing ? "Queueing…" : "Queue a manual run"}</button>}
          <button type="button" className="btn btn--primary" disabled={saving} onClick={() => void saveWorkflow()}><Plus size={16} weight="bold" /> {saving ? "Saving…" : savedWorkflowId ? "Save as new workflow" : "Save workflow"}</button>
        </div>
      </div>
      {notice && <p className="workflow-builder__confirmation" role="status">{notice}</p>}
    </section>
  );
}

function WorkflowNode({ label, value, icon, featured = false }: { label: string; value: string; icon: React.ReactNode; featured?: boolean }) {
  return <div className={`workflow-node${featured ? " workflow-node--featured" : ""}`}><span className="workflow-node__icon" aria-hidden="true">{icon}</span><span className="workflow-node__label">{label}</span><strong>{value}</strong></div>;
}
