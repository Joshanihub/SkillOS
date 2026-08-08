"use client";

import { useId, useState } from "react";
import { ArrowRight, CheckCircle, Lightning, Plus, Shuffle, Sparkle } from "@phosphor-icons/react";

type Template = "issue" | "research" | "review";

const templates: Record<Template, { title: string; trigger: string; skill: string; outcome: string }> = {
  issue: { title: "Triage GitHub issues", trigger: "New GitHub issue", skill: "Software Architect", outcome: "Post a concise Slack brief" },
  research: { title: "Research with receipts", trigger: "New research request", skill: "Research Verifier", outcome: "Save cited findings to Notion" },
  review: { title: "Ship-ready review", trigger: "Pull request opened", skill: "Hallucination Guard", outcome: "Return a risk-ranked review" },
};

export function WorkflowBuilder() {
  const [template, setTemplate] = useState<Template>("issue");
  const [published, setPublished] = useState(false);
  const headingId = useId();
  const active = templates[template];

  return (
    <section className="workflow-builder" aria-labelledby={headingId}>
      <div className="workflow-builder__intro">
        <span className="overline">Phase 4.4 · Workflow studio</span>
        <h1 id={headingId}>Make agents do the <em>follow-through.</em></h1>
        <p>Start with a responsible default, then connect the trigger, specialised skill, and verifiable outcome.</p>
      </div>

      <div className="workflow-builder__templates" role="tablist" aria-label="Workflow templates">
        {(Object.keys(templates) as Template[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={template === key} className={`workflow-template${template === key ? " workflow-template--selected" : ""}`} onClick={() => { setTemplate(key); setPublished(false); }}>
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
        <p><span className="workflow-builder__status" /> No workflow is active until you publish it.</p>
        <button type="button" className="btn btn--primary" onClick={() => setPublished(true)}><Plus size={16} weight="bold" /> {published ? "Workflow published" : "Publish workflow"}</button>
      </div>
      {published && <p className="workflow-builder__confirmation" role="status">Saved locally for this session. Connect your tools to run it in production.</p>}
    </section>
  );
}

function WorkflowNode({ label, value, icon, featured = false }: { label: string; value: string; icon: React.ReactNode; featured?: boolean }) {
  return <div className={`workflow-node${featured ? " workflow-node--featured" : ""}`}><span className="workflow-node__icon" aria-hidden="true">{icon}</span><span className="workflow-node__label">{label}</span><strong>{value}</strong></div>;
}
