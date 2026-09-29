"use client";

import { useId, useState } from "react";
import {
  ArrowRight,
  CheckCircle,
  Lightning,
  Plus,
  Shuffle,
  Sparkle,
  WarningCircle,
  Gear,
  Sliders,
  Check,
  CircleNotch,
  Trash,
  Play,
} from "@phosphor-icons/react";
import { WorkflowDagVisualizer, type WorkflowStage } from "@/components/WorkflowDagVisualizer";

type Template = "issue" | "research" | "review";
type TriggerType =
  | "manual"
  | "github_issue"
  | "pull_request"
  | "research_request"
  | "webhook"
  | "scheduled_cron"
  | "custom_event";

type StoredWorkflow = {
  id: string;
  name: string;
  status: string;
  triggerType: string;
  updatedAt: string;
  runCount: number;
};

const templates: Record<
  Template,
  { title: string; trigger: string; triggerType: TriggerType; skill: string; outcome: string }
> = {
  issue: {
    title: "Triage GitHub issues",
    trigger: "New GitHub issue",
    triggerType: "github_issue",
    skill: "software_architect",
    outcome: "Prepare an issue-triage draft for review",
  },
  research: {
    title: "Research with receipts",
    trigger: "New research request",
    triggerType: "research_request",
    skill: "fact_checker",
    outcome: "Prepare cited research findings for review",
  },
  review: {
    title: "Ship-ready review",
    trigger: "Pull request opened",
    triggerType: "pull_request",
    skill: "hallucination_guard",
    outcome: "Prepare a risk-ranked review draft",
  },
};

const POPULAR_SKILLS = [
  { id: "software_architect", name: "Software Architect (Tier 3)" },
  { id: "fact_checker", name: "Fact Checker & Research (Tier 2)" },
  { id: "hallucination_guard", name: "Hallucination Guard (Tier 2)" },
  { id: "security_auditor", name: "Security & Vulnerability Auditor (Tier 3)" },
  { id: "compliance_officer", name: "Regulatory Compliance Officer (Tier 3)" },
  { id: "financial_analyst", name: "Financial Risk & Metrics Analyst (Tier 2)" },
  { id: "support_triage", name: "Support Escalation & Triage (Tier 1)" },
];

export function WorkflowBuilder({
  initialWorkflows,
  dataAvailable,
}: {
  initialWorkflows: StoredWorkflow[];
  dataAvailable: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"template" | "custom">("template");
  const [template, setTemplate] = useState<Template>("issue");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const [workflows, setWorkflows] = useState(initialWorkflows);
  const headingId = useId();

  // Custom workflow builder state
  const [customName, setCustomName] = useState("");
  const [customDescription, setCustomDescription] = useState("");
  const [customTriggerType, setCustomTriggerType] = useState<TriggerType>("manual");
  const [customSkill, setCustomSkill] = useState("software_architect");
  const [customCustomSkillText, setCustomCustomSkillText] = useState("");
  const [customOutcome, setCustomOutcome] = useState("");
  const [customRequiresApproval, setCustomRequiresApproval] = useState(true);
  const [customStages, setCustomStages] = useState<WorkflowStage[]>([
    {
      id: "stage-1",
      skillName: "software_architect",
      purpose: "Deconstruct inputs, evaluate technical constraints, and draft execution strategy",
      tier: 3,
      status: "idle",
    },
  ]);

  const activeTemplate = templates[template];

  // Active configuration displayed on canvas
  const displayConfig =
    activeTab === "template"
      ? {
          title: activeTemplate.title,
          trigger: activeTemplate.trigger,
          triggerType: activeTemplate.triggerType,
          skill: activeTemplate.skill,
          outcome: activeTemplate.outcome,
          description: `Template workflow: ${activeTemplate.trigger} → ${activeTemplate.skill} → ${activeTemplate.outcome}`,
          requiresApproval: true,
        }
      : {
          title: customName.trim() || "Custom Agent Automation",
          trigger:
            customTriggerType === "manual"
              ? "Manual on-demand trigger"
              : customTriggerType === "github_issue"
              ? "New GitHub issue event"
              : customTriggerType === "pull_request"
              ? "Pull request opened"
              : customTriggerType === "research_request"
              ? "Inbound research inquiry"
              : customTriggerType === "webhook"
              ? "Secure HTTP webhook event"
              : customTriggerType === "scheduled_cron"
              ? "Scheduled recurring timer"
              : "Autonomous agent event",
          triggerType: customTriggerType,
          skill: customCustomSkillText.trim() || customSkill,
          outcome: customOutcome.trim() || "Verified review artifact with cited evidence",
          description: customDescription.trim(),
          requiresApproval: customRequiresApproval,
        };

  async function handleSaveWorkflow() {
    setSaving(true);
    setNotice(null);

    const resolvedSkill =
      activeTab === "template"
        ? displayConfig.skill
        : customStages[0]?.skillName || displayConfig.skill;
    const resolvedSteps =
      activeTab === "template"
        ? [displayConfig.skill]
        : customStages.map((s) => s.skillName);

    const payloadBody = {
      name: displayConfig.title,
      description: displayConfig.description || undefined,
      triggerType: displayConfig.triggerType,
      skillName: resolvedSkill,
      outcome: displayConfig.outcome,
      delivery: "none",
      requiresApproval: displayConfig.requiresApproval,
      steps: resolvedSteps,
    };

    try {
      const response = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
      });

      const payload = (await response.json()) as {
        workflow?: { id: string; name: string; status: string; triggerType: string; updatedAt: string };
        error?: string;
      };

      if (!response.ok || !payload.workflow) {
        throw new Error(payload.error ?? "Unable to save workflow");
      }

      setWorkflows((current) => [{ ...payload.workflow!, runCount: 0 }, ...current]);
      setNotice({
        type: "success",
        text: `Workflow "${payload.workflow.name}" saved as a draft. You can connect triggers and specialist worker agents when ready.`,
      });

      if (activeTab === "custom") {
        setCustomName("");
        setCustomDescription("");
        setCustomOutcome("");
      }
    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error ? error.message : "Unable to save workflow",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteWorkflow(id: string, name: string) {
    if (!confirm(`Are you sure you want to archive workflow "${name}"?`)) return;
    try {
      const res = await fetch(`/api/workflows/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete workflow");
      setWorkflows((current) => current.filter((w) => w.id !== id));
      setNotice({ type: "info", text: `Workflow "${name}" archived successfully.` });
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Could not delete workflow" });
    }
  }

  async function handleToggleStatus(id: string, currentStatus: string) {
    const nextStatus = currentStatus === "draft" ? "ready" : "draft";
    try {
      const res = await fetch(`/api/workflows/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error("Failed to update status");
      setWorkflows((current) =>
        current.map((w) => (w.id === id ? { ...w, status: nextStatus } : w))
      );
      setNotice({ type: "success", text: `Workflow status updated to ${nextStatus}.` });
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Could not update status" });
    }
  }

  async function handleTriggerWorkflow(id: string, name: string) {
    try {
      // First ensure status is ready if draft
      const current = workflows.find((w) => w.id === id);
      if (current && current.status === "draft") {
        await fetch(`/api/workflows/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "ready" }),
        });
      }

      const res = await fetch(`/api/workflows/${id}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: { source: "workflow-studio", triggeredAt: new Date().toISOString() } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to trigger workflow run");
      }
      setWorkflows((list) =>
        list.map((w) =>
          w.id === id ? { ...w, status: "ready", runCount: w.runCount + 1 } : w
        )
      );
      setNotice({
        type: "success",
        text: `Triggered run for "${name}" (Status: ${data.run?.status ?? "queued"}). Execution logged.`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not trigger workflow",
      });
    }
  }

  return (
    <section className="workflow-builder" aria-labelledby={headingId} style={{ minHeight: "600px" }}>
      <div className="workflow-builder__intro">
        <span className="overline">Workflow Studio</span>
        <h1 id={headingId}>
          Compose <em>agentic workflows.</em>
        </h1>
        <p>
          Connect event triggers, specialist skills, and reviewable outcomes. Build from enterprise templates or
          author custom multi-step agent automations.
        </p>
        <p className="workflow-builder__confirmation">
          <WarningCircle size={18} aria-hidden="true" />
          {dataAvailable
            ? "Workflows are saved to your account. Drafts do not invoke external systems without explicit review approval."
            : "Workflow storage is temporarily unavailable."}
        </p>
      </div>

      {/* Mode Switcher: Templates vs Custom */}
      <div style={{ display: "flex", gap: "var(--space-2)", margin: "var(--space-6) 0 var(--space-4)" }}>
        <button
          type="button"
          className={`btn ${activeTab === "template" ? "btn--primary" : "btn--secondary"} btn--sm`}
          onClick={() => {
            setActiveTab("template");
            setNotice(null);
          }}
          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <Shuffle size={16} />
          <span>Starter Templates</span>
        </button>
        <button
          type="button"
          className={`btn ${activeTab === "custom" ? "btn--primary" : "btn--secondary"} btn--sm`}
          onClick={() => {
            setActiveTab("custom");
            setNotice(null);
          }}
          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <Sliders size={16} />
          <span>+ Author Custom Workflow</span>
        </button>
      </div>

      {/* Template Selector */}
      {activeTab === "template" ? (
        <div className="workflow-builder__templates" role="tablist" aria-label="Workflow templates">
          {(Object.keys(templates) as Template[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={template === key}
              className={`workflow-template${template === key ? " workflow-template--selected" : ""}`}
              onClick={() => {
                setTemplate(key);
                setNotice(null);
              }}
            >
              <Shuffle size={16} aria-hidden="true" /> {templates[key].title}
            </button>
          ))}
        </div>
      ) : (
        /* Custom Workflow Form */
        <div
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-xl)",
            padding: "var(--space-6)",
            marginBottom: "var(--space-6)",
            display: "grid",
            gap: "var(--space-5)",
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "var(--space-4)" }}>
            <div>
              <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                Workflow Name *
              </label>
              <input
                type="text"
                placeholder="e.g. Automated SOC2 Compliance Audit"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                style={{
                  width: "100%",
                  padding: "var(--space-3) var(--space-4)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--surface-1)",
                  color: "var(--text-primary)",
                  fontSize: "var(--text-sm)",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                Trigger Type *
              </label>
              <select
                value={customTriggerType}
                onChange={(e) => setCustomTriggerType(e.target.value as TriggerType)}
                style={{
                  width: "100%",
                  padding: "var(--space-3) var(--space-4)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--surface-1)",
                  color: "var(--text-primary)",
                  fontSize: "var(--text-sm)",
                  boxSizing: "border-box",
                }}
              >
                <option value="manual">Manual On-Demand Run</option>
                <option value="github_issue">GitHub: New Issue Opened</option>
                <option value="pull_request">GitHub: Pull Request Opened</option>
                <option value="research_request">Inbound Research Request</option>
                <option value="webhook">Inbound Webhook Event</option>
                <option value="scheduled_cron">Scheduled Cron / Periodic Check</option>
                <option value="custom_event">Custom Agent Event</option>
              </select>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "var(--space-4)" }}>
            <div>
              <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                Specialist Skill *
              </label>
              <select
                value={customSkill}
                onChange={(e) => {
                  setCustomSkill(e.target.value);
                  if (e.target.value !== "other") setCustomCustomSkillText("");
                }}
                style={{
                  width: "100%",
                  padding: "var(--space-3) var(--space-4)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--surface-1)",
                  color: "var(--text-primary)",
                  fontSize: "var(--text-sm)",
                  boxSizing: "border-box",
                }}
              >
                {POPULAR_SKILLS.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.name}
                  </option>
                ))}
                <option value="other">Custom skill name...</option>
              </select>
              {customSkill === "other" && (
                <input
                  type="text"
                  placeholder="Enter skill identifier e.g. deep_code_reviewer"
                  value={customCustomSkillText}
                  onChange={(e) => setCustomCustomSkillText(e.target.value)}
                  style={{
                    width: "100%",
                    marginTop: "var(--space-2)",
                    padding: "var(--space-3) var(--space-4)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--surface-1)",
                    color: "var(--text-primary)",
                    fontSize: "var(--text-sm)",
                    boxSizing: "border-box",
                  }}
                />
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                Expected Reviewable Outcome *
              </label>
              <input
                type="text"
                placeholder="e.g. Generate cited risk assessment for audit review"
                value={customOutcome}
                onChange={(e) => setCustomOutcome(e.target.value)}
                style={{
                  width: "100%",
                  padding: "var(--space-3) var(--space-4)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--surface-1)",
                  color: "var(--text-primary)",
                  fontSize: "var(--text-sm)",
                  boxSizing: "border-box",
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
              Description & Operational Instructions (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="Describe constraints, input formatting, or external review gates for this workflow..."
              value={customDescription}
              onChange={(e) => setCustomDescription(e.target.value)}
              style={{
                width: "100%",
                padding: "var(--space-3) var(--space-4)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-subtle)",
                background: "var(--surface-1)",
                color: "var(--text-primary)",
                fontSize: "var(--text-sm)",
                boxSizing: "border-box",
                resize: "vertical",
              }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <input
              type="checkbox"
              id="workflowApproval"
              checked={customRequiresApproval}
              onChange={(e) => setCustomRequiresApproval(e.target.checked)}
              style={{ width: "16px", height: "16px", accentColor: "var(--accent)" }}
            />
            <label htmlFor="workflowApproval" style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", cursor: "pointer" }}>
              Require Specialist Peer Review before finalizing outcomes (Recommended)
            </label>
          </div>
        </div>
      )}

      {/* Live Workflow DAG Visualizer */}
      <div style={{ marginBottom: "var(--space-6)" }}>
        <WorkflowDagVisualizer
          title={`${displayConfig.title} — Directed Acyclic Graph`}
          trigger={{
            type: displayConfig.triggerType,
            label: displayConfig.trigger,
            detail: displayConfig.description,
          }}
          stages={
            activeTab === "template"
              ? [
                  {
                    id: `template-${displayConfig.skill}`,
                    skillName: displayConfig.skill,
                    purpose: displayConfig.outcome,
                    tier: displayConfig.skill === "software_architect" ? 3 : 2,
                    status: "idle",
                  },
                ]
              : customStages
          }
          requiresApproval={displayConfig.requiresApproval}
          outcome={{
            label: displayConfig.outcome,
            detail: "Cited, verified review artifact with provenance and decision hashes",
          }}
          editable={activeTab === "custom"}
          onStagesChange={setCustomStages}
          onApprovalChange={setCustomRequiresApproval}
        />
      </div>

      <div className="workflow-builder__footer">
        <p>
          <span className="workflow-builder__status" />
          {displayConfig.requiresApproval ? "Approval required on each run" : "Direct execution mode"}
        </p>
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn--primary"
            disabled={saving || !dataAvailable || (activeTab === "custom" && !customName.trim())}
            onClick={() => void handleSaveWorkflow()}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            {saving ? <CircleNotch size={16} className="spin" /> : <Plus size={16} weight="bold" />}
            <span>{saving ? "Saving Workflow..." : "Save Workflow Draft"}</span>
          </button>
        </div>
      </div>

      {notice && (
        <p
          className="workflow-builder__confirmation"
          role="status"
          style={{
            borderColor: notice.type === "success" ? "rgba(34,197,94,0.3)" : notice.type === "error" ? "rgba(239,68,68,0.3)" : undefined,
            color: notice.type === "success" ? "#22c55e" : notice.type === "error" ? "#ef4444" : undefined,
          }}
        >
          {notice.type === "success" ? <Check size={18} /> : <WarningCircle size={18} />} {notice.text}
        </p>
      )}

      {/* Saved Workflows Library */}
      <section style={{ marginTop: "var(--space-12)" }} aria-labelledby="saved-workflows-title">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "var(--space-2)" }}>
          <div>
            <span className="overline">Saved Workflows</span>
            <h2 id="saved-workflows-title" style={{ fontFamily: "var(--font-display)", fontWeight: 400, marginTop: "var(--space-2)" }}>
              Your Automation Library
            </h2>
          </div>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
            {workflows.length} workflow{workflows.length === 1 ? "" : "s"} configured
          </span>
        </div>

        {workflows.length === 0 ? (
          <p style={{ color: "var(--text-secondary)", marginTop: "var(--space-4)" }}>
            Save a template or custom workflow above to create your first automation draft.
          </p>
        ) : (
          <div style={{ display: "grid", gap: "var(--space-3)", marginTop: "var(--space-6)" }}>
            {workflows.map((wf) => (
              <div
                key={wf.id}
                className="card"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "var(--space-4)",
                  padding: "var(--space-5)",
                }}
              >
                <div>
                  <strong style={{ fontSize: "var(--text-base)" }}>{wf.name}</strong>
                  <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginTop: "var(--space-1)" }}>
                    {wf.triggerType.replace(/_/g, " ")} · {wf.runCount} run{wf.runCount === 1 ? "" : "s"} · Updated {new Date(wf.updatedAt).toLocaleDateString()}
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(wf.id, wf.status)}
                    className="badge badge--stable"
                    style={{
                      cursor: "pointer",
                      textTransform: "capitalize",
                      background: wf.status === "ready" ? "rgba(34,197,94,0.15)" : undefined,
                      borderColor: wf.status === "ready" ? "rgba(34,197,94,0.4)" : undefined,
                      color: wf.status === "ready" ? "#22c55e" : undefined,
                    }}
                    title="Click to toggle between draft and ready"
                  >
                    {wf.status}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerWorkflow(wf.id, wf.name)}
                    className="btn btn--secondary btn--sm"
                    style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "4px 8px" }}
                    title="Trigger workflow run"
                  >
                    <Play size={14} weight="fill" />
                    <span>Run</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteWorkflow(wf.id, wf.name)}
                    className="btn btn--secondary btn--sm"
                    style={{ padding: "4px 8px", color: "var(--text-tertiary)" }}
                    title="Archive workflow"
                  >
                    <Trash size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}

function WorkflowNode({
  label,
  value,
  icon,
  featured = false,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  featured?: boolean;
}) {
  return (
    <div className={`workflow-node${featured ? " workflow-node--featured" : ""}`}>
      <span className="workflow-node__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="workflow-node__label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
