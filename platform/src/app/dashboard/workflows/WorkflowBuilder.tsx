"use client";

import { useId, useState } from "react";
import { ArrowRight, CheckCircle, Lightning, Plus, Shuffle, Sparkle, WarningCircle } from "@phosphor-icons/react";

type Template = "issue" | "research" | "review";
type TriggerType = "github_issue" | "research_request" | "pull_request";
type StoredWorkflow = { id: string; name: string; status: string; triggerType: string; updatedAt: string; runCount: number };

const templates: Record<Template, { title: string; trigger: string; triggerType: TriggerType; skill: string; outcome: string }> = {
  issue: { title: "Triage GitHub issues", trigger: "New GitHub issue", triggerType: "github_issue", skill: "software_architect", outcome: "Prepare an issue-triage draft for review" },
  research: { title: "Research with receipts", trigger: "New research request", triggerType: "research_request", skill: "fact_checker", outcome: "Prepare cited research findings for review" },
  review: { title: "Ship-ready review", trigger: "Pull request opened", triggerType: "pull_request", skill: "hallucination_guard", outcome: "Prepare a risk-ranked review draft" },
};

export function WorkflowBuilder({ initialWorkflows, dataAvailable }: { initialWorkflows: StoredWorkflow[]; dataAvailable: boolean }) {
  const [template, setTemplate] = useState<Template>("issue");
  const [saving, setSaving] = useState(false);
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
          delivery: "none",
          requiresApproval: true,
        }),
      });
      const payload = await response.json() as { workflow?: { id: string; name: string; status: string; triggerType: string; updatedAt: string }; error?: string };
      if (!response.ok || !payload.workflow) throw new Error(payload.error ?? "Unable to save workflow");
      setWorkflows((current) => [{ ...payload.workflow!, runCount: 0 }, ...current]);
      setNotice("Workflow draft saved. It cannot receive events, execute a skill, or call an external service until workflow execution is configured and activated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save workflow");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="workflow-builder" aria-labelledby={headingId}>
      <div className="workflow-builder__intro">
        <span className="overline">Phase 4.4 · Workflow studio</span>
        <h1 id={headingId}>Design the <em>follow-through.</em></h1>
        <p>Choose a trigger, specialist skill, and reviewable outcome. Execution stays inactive until a protected worker is configured.</p>
        <p className="workflow-builder__confirmation"><WarningCircle size={18} aria-hidden="true" /> {dataAvailable ? "Drafts are saved to your account. They do not listen for events or contact external services." : "Workflow storage is temporarily unavailable. No draft can be saved until it recovers."}</p>
      </div>

      <div className="workflow-builder__templates" role="tablist" aria-label="Workflow templates">
        {(Object.keys(templates) as Template[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={template === key} className={`workflow-template${template === key ? " workflow-template--selected" : ""}`} onClick={() => { setTemplate(key); setNotice(""); }}>
            <Shuffle size={16} aria-hidden="true" /> {templates[key].title}
          </button>
        ))}
      </div>

      <div className="workflow-canvas" aria-label={`${active.title} workflow preview`}>
        <WorkflowNode label="Trigger" value={active.trigger} icon={<Lightning size={20} />} />
        <ArrowRight className="workflow-canvas__arrow" size={20} aria-hidden="true" />
        <WorkflowNode label="Skill" value={active.skill} icon={<Sparkle size={20} />} featured />
        <ArrowRight className="workflow-canvas__arrow" size={20} aria-hidden="true" />
        <WorkflowNode label="Reviewable outcome" value={active.outcome} icon={<CheckCircle size={20} />} />
      </div>

      <div className="workflow-builder__footer">
        <p><span className="workflow-builder__status" /> Drafts do not run or invoke external services.</p>
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <button type="button" className="btn btn--primary" disabled={saving || !dataAvailable} onClick={() => void saveWorkflow()}><Plus size={16} weight="bold" /> {saving ? "Saving…" : "Save workflow draft"}</button>
        </div>
      </div>
      {notice && <p className="workflow-builder__confirmation" role="status">{notice}</p>}

      <section style={{ marginTop: "var(--space-12)" }} aria-labelledby="saved-workflows-title">
        <span className="overline">Saved workflows</span>
        <h2 id="saved-workflows-title" style={{ fontFamily: "var(--font-display)", fontWeight: 400, marginTop: "var(--space-2)" }}>Your automation library</h2>
        {workflows.length === 0 ? (
          <p style={{ color: "var(--text-secondary)", marginTop: "var(--space-4)" }}>Save a template above to create your first workflow draft.</p>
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
