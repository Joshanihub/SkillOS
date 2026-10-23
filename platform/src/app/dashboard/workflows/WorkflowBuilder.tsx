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
  LockKey,
  Robot,
} from "@phosphor-icons/react";
import { WorkflowDagVisualizer, type TopologyMode, type WorkflowStage } from "@/components/WorkflowDagVisualizer";
import { applyWorkflowTopologyPreset, MAX_WORKFLOW_RUN_INPUT_BYTES, normalizeWorkflowGraph } from "@/lib/workflow-graph";

type Template = "issue" | "research" | "review";
const RUN_STATUS_POLL_INTERVAL_MS = 2_000;
const RUN_STATUS_POLL_LIMIT = 15;
const RUN_STATUS_MAX_WAIT_MS = RUN_STATUS_POLL_INTERVAL_MS * RUN_STATUS_POLL_LIMIT;
const RUN_STATUS_REQUEST_TIMEOUT_MS = 8_000;
const ACTIVE_RUN_STATUSES = new Set(["queued", "running", "finalizing"]);
const TERMINAL_RUN_STATUSES = new Set(["succeeded", "failed", "cancelled"]);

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
  githubRepository?: string | null;
  updatedAt: string;
  runCount: number;
  requiresApproval: boolean;
  lastRunId?: string;
  lastRunStatus?: string;
};

type WorkflowRunStatusPayload = {
  run?: { id: string; status: string; error?: string | null };
  error?: string;
};

async function fetchWorkflowRunStatus(
  workflowId: string,
  runId: string,
  timeoutMs = RUN_STATUS_REQUEST_TIMEOUT_MS,
): Promise<{ status: string; error: string | null }> {
  const response = await fetch(`/api/workflows/${workflowId}/runs/${runId}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = await response.json().catch(() => ({})) as WorkflowRunStatusPayload;
  if (!response.ok || !payload.run) {
    throw new Error(payload.error ?? "Unable to retrieve workflow run status.");
  }
  return { status: payload.run.status, error: payload.run.error ?? null };
}

/** Minimal shape returned by create_workflow MCP tool */
interface AiWorkflowProposal {
  rationale: string;
  requiresApproval: boolean;
  stages: Array<{ id: string; skillName: string; purpose: string; dependsOn: string[] }>;
  limitations: string[];
}

const templates: Record<
  Template,
  {
    title: string;
    trigger: string;
    triggerType: TriggerType;
    skill: string;
    outcome: string;
    stages: WorkflowStage[];
  }
> = {
  issue: {
    title: "Triage GitHub issues",
    trigger: "New GitHub issue",
    triggerType: "github_issue",
    skill: "software_architect",
    outcome: "Prepare an issue-triage draft for review",
    stages: [
      {
        id: "issue-stage-1",
        skillName: "support_triage",
        purpose: "Extract stack traces, reproduction environment, and label severity",
        tier: 1,
        status: "idle",
      },
      {
        id: "issue-stage-2",
        skillName: "security_auditor",
        purpose: "Scan issue body and logs for credential leakage, tokens, and CVE vectors",
        tier: 3,
        status: "idle",
      },
      {
        id: "issue-stage-3",
        skillName: "software_architect",
        purpose: "Synthesize triage diagnosis, pinpoint subsystems, and propose remediation plan",
        tier: 3,
        status: "idle",
      },
    ],
  },
  research: {
    title: "Research with receipts",
    trigger: "New research request",
    triggerType: "research_request",
    skill: "fact_checker",
    outcome: "Prepare cited research findings for review",
    stages: [
      {
        id: "research-stage-1",
        skillName: "fact_checker",
        purpose: "Extract atomic claims and query authoritative primary registries",
        tier: 2,
        status: "idle",
      },
      {
        id: "research-stage-2",
        skillName: "hallucination_guard",
        purpose: "Cross-reference grounding citations and compute evidence verification hashes",
        tier: 2,
        status: "idle",
      },
      {
        id: "research-stage-3",
        skillName: "compliance_officer",
        purpose: "Validate regulatory alignment and format citations into cited research brief",
        tier: 3,
        status: "idle",
      },
    ],
  },
  review: {
    title: "Ship-ready review",
    trigger: "Pull request opened",
    triggerType: "pull_request",
    skill: "hallucination_guard",
    outcome: "Prepare a risk-ranked review draft",
    stages: [
      {
        id: "review-stage-1",
        skillName: "security_auditor",
        purpose: "Scan PR diff for injection vectors, permission escalations, and dependencies",
        tier: 3,
        status: "idle",
      },
      {
        id: "review-stage-2",
        skillName: "hallucination_guard",
        purpose: "Verify invariant tests and audit mock assertions against real interfaces",
        tier: 2,
        status: "idle",
      },
      {
        id: "review-stage-3",
        skillName: "software_architect",
        purpose: "Inspect state boundaries, evaluate breaking changes, and rank merge risk",
        tier: 3,
        status: "idle",
      },
    ],
  },
};

export const POPULAR_SKILLS = [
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
  const [activeTab, setActiveTab] = useState<"template" | "custom" | "ai">("template");
  const [template, setTemplate] = useState<Template>("issue");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const [workflows, setWorkflows] = useState(initialWorkflows);
  const [githubRepositoryDrafts, setGithubRepositoryDrafts] = useState<Record<string, string>>({});
  const [runActionIds, setRunActionIds] = useState<Set<string>>(() => new Set());
  const headingId = useId();

  // Custom workflow builder state
  const [customName, setCustomName] = useState("");
  const [customDescription, setCustomDescription] = useState("");
  const [customTriggerType, setCustomTriggerType] = useState<TriggerType>("manual");
  const [githubRepository, setGithubRepository] = useState("");
  const [customSkill, setCustomSkill] = useState("software_architect");
  const [customCustomSkillText, setCustomCustomSkillText] = useState("");
  const [customOutcome, setCustomOutcome] = useState("");
  const [customRequiresApproval, setCustomRequiresApproval] = useState(true);
  const [customTopologyMode, setCustomTopologyMode] = useState<TopologyMode>("linear");
  const [manualRunInputJson, setManualRunInputJson] = useState('{"source":"workflow-studio"}');
  const [customStages, setCustomStages] = useState<WorkflowStage[]>([
    {
      id: "stage-1",
      skillName: "software_architect",
      purpose: "Deconstruct inputs, evaluate technical constraints, and draft execution strategy",
      tier: 3,
      status: "idle",
      dependsOn: [],
    },
  ]);

  // AI Design state
  const [aiTaskInput, setAiTaskInput] = useState("");
  const [aiDesigning, setAiDesigning] = useState(false);
  const [aiProposal, setAiProposal] = useState<AiWorkflowProposal | null>(null);
  const [aiStages, setAiStages] = useState<WorkflowStage[]>([]);
  const [aiTopologyMode, setAiTopologyMode] = useState<TopologyMode>("dag");
  const [aiRequiresApproval, setAiRequiresApproval] = useState(true);
  const [aiError, setAiError] = useState<string | null>(null);

  const activeTemplate = templates[template];
  const activeStages = activeTab === "template"
    ? activeTemplate.stages
    : activeTab === "ai"
      ? aiStages
      : customStages;
  const activeTopologyMode: TopologyMode = activeTab === "template"
    ? "linear"
    : activeTab === "ai"
      ? aiTopologyMode
      : customTopologyMode;

  function handleTopologyModeChange(nextTopology: TopologyMode) {
    if (activeTab === "template") return;
    const normalizedStages = applyWorkflowTopologyPreset(activeStages, nextTopology) as WorkflowStage[];
    if (activeTab === "ai") {
      setAiStages(normalizedStages);
      setAiTopologyMode(nextTopology);
    } else {
      setCustomStages(normalizedStages);
      setCustomTopologyMode(nextTopology);
    }
  }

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
      : activeTab === "ai" && aiProposal
      ? {
          title: aiTaskInput.trim().slice(0, 60) || "AI-Designed Workflow",
          trigger: "Manual on-demand trigger",
          triggerType: "manual" as TriggerType,
          skill: aiStages[0]?.skillName ?? "software_architect",
          outcome: "AI-designed outcome with human review gate",
          description: aiProposal.rationale,
          requiresApproval: aiRequiresApproval,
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
          outcome: customOutcome.trim() || "Run output recorded for human review",
          description: customDescription.trim(),
          requiresApproval: customRequiresApproval,
        };

  async function handleRunAiDesign() {
    const task = aiTaskInput.trim();
    if (task.length < 10) {
      setAiError("Please describe your task in at least 10 characters.");
      return;
    }
    setAiDesigning(true);
    setAiError(null);
    setAiProposal(null);
    setAiStages([]);

    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "workflow-builder-ai-design",
          method: "tools/call",
          params: { name: "create_workflow", arguments: { task } },
        }),
      });

      const envelope = (await res.json()) as {
        result?: { content?: Array<{ type: string; text: string }>; isError?: boolean };
      };

      if (!res.ok || envelope.result?.isError) {
        const errText = envelope.result?.content?.[0]?.text ?? "AI design request failed.";
        throw new Error(errText);
      }

      const raw = envelope.result?.content?.[0]?.text ?? "{}";
      const proposal = JSON.parse(raw) as AiWorkflowProposal;

      if (!Array.isArray(proposal.stages) || typeof proposal.requiresApproval !== "boolean") {
        throw new Error("AI returned a workflow proposal with an invalid shape.");
      }
      const mapped: WorkflowStage[] = proposal.stages.map((stage, index) => ({
        id: stage.id || `stage-${index + 1}`,
        skillName: stage.skillName,
        purpose: stage.purpose,
        dependsOn: Array.isArray(stage.dependsOn)
          ? stage.dependsOn
          : index === 0
            ? []
            : [proposal.stages[index - 1].id || `stage-${index}`],
        tier: 2,
        status: "idle",
      }));
      const validatedProposalGraph = normalizeWorkflowGraph(mapped, "dag");

      setAiProposal(proposal);
      setAiStages(validatedProposalGraph.stages.map((stage) => ({ ...stage, tier: 2, status: "idle" })));
      setAiTopologyMode("dag");
      setAiRequiresApproval(proposal.requiresApproval);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI design failed. Check your model configuration.");
    } finally {
      setAiDesigning(false);
    }
  }

  async function handleSaveWorkflow() {
    setSaving(true);
    setNotice(null);

    try {
      const graph = normalizeWorkflowGraph(activeStages, activeTopologyMode);
      const payloadBody = {
        name: displayConfig.title,
        description: displayConfig.description || undefined,
        triggerType: displayConfig.triggerType,
        skillName: graph.stages[0].skillName,
        outcome: displayConfig.outcome,
        delivery: "none",
        requiresApproval: displayConfig.requiresApproval,
        topology: graph.topology,
        stages: graph.stages,
        steps: graph.stages.map((stage) => stage.skillName),
        ...((displayConfig.triggerType === "github_issue" || displayConfig.triggerType === "pull_request")
          ? { githubRepository: githubRepository.trim() }
          : {}),
      };
      const response = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
      });

      const payload = (await response.json()) as {
        workflow?: { id: string; name: string; status: string; triggerType: string; updatedAt: string; requiresApproval: boolean };
        error?: string;
      };

      if (!response.ok || !payload.workflow) {
        throw new Error(payload.error ?? "Unable to save workflow");
      }

      setWorkflows((current) => [{ ...payload.workflow!, runCount: 0 }, ...current]);
      setNotice({
        type: "success",
        text: `Workflow "${payload.workflow.name}" saved as a draft. GitHub events are scoped to the bound repository and each run remains subject to its approval gate.`,
      });

      if (activeTab === "custom") {
        setCustomName("");
        setCustomDescription("");
        setCustomOutcome("");
        setCustomTopologyMode("linear");
        setCustomStages([{
          id: "stage-1",
          skillName: "software_architect",
          purpose: "Deconstruct inputs, evaluate technical constraints, and draft execution strategy",
          tier: 3,
          status: "idle",
          dependsOn: [],
        }]);
      } else if (activeTab === "ai") {
        setAiTaskInput("");
        setAiProposal(null);
        setAiStages([]);
        setAiTopologyMode("dag");
        setAiRequiresApproval(true);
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

  async function handleSaveWorkflowRepository(id: string, name: string) {
    const current = workflows.find((workflow) => workflow.id === id);
    const repository = (githubRepositoryDrafts[id] ?? current?.githubRepository ?? "").trim();
    setRunActionPending(id, true);
    try {
      const response = await fetch(`/api/workflows/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ githubRepository: repository }),
      });
      const payload = await response.json().catch(() => ({})) as { workflow?: { githubRepository: string | null }; error?: string };
      if (!response.ok || !payload.workflow) throw new Error(payload.error ?? "Could not bind this repository.");
      setWorkflows((items) => items.map((workflow) => workflow.id === id
        ? { ...workflow, githubRepository: payload.workflow!.githubRepository }
        : workflow));
      setGithubRepositoryDrafts((drafts) => ({ ...drafts, [id]: payload.workflow!.githubRepository ?? "" }));
      setNotice({ type: "success", text: `GitHub events for "${name}" are now scoped to ${payload.workflow.githubRepository}. Review the workflow before making it ready.` });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Could not bind the GitHub repository." });
    } finally {
      setRunActionPending(id, false);
    }
  }

  function setRunActionPending(id: string, pending: boolean) {
    setRunActionIds((current) => {
      const next = new Set(current);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function updateLatestRun(id: string, runId: string, status: string) {
    setWorkflows((current) => current.map((workflow) =>
      workflow.id === id ? { ...workflow, lastRunId: runId, lastRunStatus: status } : workflow
    ));
  }

  async function watchWorkflowRun(id: string, name: string, runId: string, initialStatus: string) {
    let lastStatus = initialStatus;
    const deadline = Date.now() + RUN_STATUS_MAX_WAIT_MS;

    for (let attempt = 0; attempt < RUN_STATUS_POLL_LIMIT; attempt++) {
      const delayMs = Math.min(RUN_STATUS_POLL_INTERVAL_MS, deadline - Date.now());
      if (delayMs <= 0) break;
      await new Promise((resolve) => setTimeout(resolve, delayMs));

      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      try {
        const current = await fetchWorkflowRunStatus(id, runId, Math.min(RUN_STATUS_REQUEST_TIMEOUT_MS, remainingMs));
        lastStatus = current.status;
        updateLatestRun(id, runId, current.status);

        if (TERMINAL_RUN_STATUSES.has(current.status)) {
          setNotice(current.status === "succeeded"
            ? { type: "success", text: `Run for "${name}" completed successfully.` }
            : { type: "error", text: current.error ? `Run for "${name}" failed: ${current.error}` : `Run for "${name}" ${current.status}.` });
          return;
        }
        if (current.status === "awaiting_approval") {
          setNotice({ type: "info", text: `Run for "${name}" is waiting for your approval.` });
          return;
        }
      } catch (error) {
        setNotice({
          type: "info",
          text: `Run for "${name}" is ${lastStatus}. Status refresh failed: ${error instanceof Error ? error.message : "network error"}. Use Refresh status to check again.`,
        });
        return;
      }
    }

    setNotice({
      type: "info",
      text: `Run for "${name}" is still ${lastStatus}. Automatic status checks stopped after ${Math.round(RUN_STATUS_MAX_WAIT_MS / 1000)} seconds; use Refresh status to check again.`,
    });
  }

  async function handleRefreshWorkflowRun(id: string, name: string, runId: string) {
    setRunActionPending(id, true);
    try {
      const current = await fetchWorkflowRunStatus(id, runId);
      updateLatestRun(id, runId, current.status);
      setNotice({
        type: current.status === "failed" || current.status === "cancelled" ? "error" : "info",
        text: current.error ? `Run for "${name}" is ${current.status}: ${current.error}` : `Run for "${name}" is ${current.status}.`,
      });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Could not refresh workflow run status." });
    } finally {
      setRunActionPending(id, false);
    }
  }

  async function handleApproveWorkflowRun(id: string, name: string, runId: string) {
    setRunActionPending(id, true);
    try {
      const response = await fetch(`/api/workflows/${id}/runs/${runId}/approve`, { method: "POST" });
      const payload = await response.json().catch(() => ({})) as { run?: { id: string; status: string }; error?: string };
      if (!response.ok || !payload.run) throw new Error(payload.error ?? "Could not approve this workflow run.");

      updateLatestRun(id, runId, payload.run.status);
      setNotice({ type: "info", text: `Run for "${name}" approved and queued.` });
      await watchWorkflowRun(id, name, runId, payload.run.status);
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Could not approve workflow run." });
    } finally {
      setRunActionPending(id, false);
    }
  }

  async function handleTriggerWorkflow(id: string, name: string) {
    if (runActionIds.has(id)) return;
    setRunActionPending(id, true);
    try {
      let runInput: unknown;
      try {
        runInput = JSON.parse(manualRunInputJson);
      } catch {
        throw new Error("Manual run input must be valid JSON.");
      }
      if (typeof runInput !== "object" || runInput === null || Array.isArray(runInput)) {
        throw new Error("Manual run input must be a JSON object.");
      }

      const current = workflows.find((w) => w.id === id);
      if (current && current.status === "draft") {
        const updateResponse = await fetch(`/api/workflows/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "ready" }),
        });
        if (!updateResponse.ok) throw new Error("Could not mark the draft workflow ready.");
      }

      const res = await fetch(`/api/workflows/${id}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: runInput }),
      });
      const data = await res.json().catch(() => ({})) as { run?: { id: string; status: string }; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to trigger workflow run");
      }
      setWorkflows((list) =>
        list.map((w) =>
          w.id === id ? { ...w, status: "ready", runCount: w.runCount + 1, lastRunId: data.run?.id, lastRunStatus: data.run?.status } : w
        )
      );
      const runStatus = data.run?.status ?? "queued";
      if (data.run?.id && ACTIVE_RUN_STATUSES.has(runStatus)) {
        setNotice({ type: "info", text: `Run for "${name}" is queued. Checking its status for up to ${Math.round(RUN_STATUS_POLL_INTERVAL_MS * RUN_STATUS_POLL_LIMIT / 1000)} seconds.` });
        await watchWorkflowRun(id, name, data.run.id, runStatus);
      } else if (runStatus === "awaiting_approval") {
        setNotice({ type: "info", text: `Run for "${name}" is waiting for your approval.` });
      } else {
        setNotice({ type: "success", text: `Run for "${name}" was created with status ${runStatus}.` });
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not trigger workflow",
      });
    } finally {
      setRunActionPending(id, false);
    }
  }

  const requiresGitHubRepository = displayConfig.triggerType === "github_issue" || displayConfig.triggerType === "pull_request";
  const canSave =
    activeTab === "template"
      ? true
      : activeTab === "ai"
      ? aiProposal !== null
      : customName.trim().length > 0;

  return (
    <section className="workflow-builder" aria-labelledby={headingId} style={{ minHeight: "600px" }}>
      <div className="workflow-builder__intro">
        <span className="overline">Workflow Studio</span>
        <h1 id={headingId}>
          Compose <em>agentic workflows.</em>
        </h1>
        <p>
          Connect event triggers, specialist skills, and reviewable outcomes. Build from enterprise templates,
          author custom multi-step agent automations, or let the AI design a workflow from your task description.
        </p>
        <p className="workflow-builder__confirmation">
          <WarningCircle size={18} aria-hidden="true" />
          {dataAvailable
            ? "Workflows are saved to your account. Drafts do not invoke external systems without explicit review approval."
            : "Workflow storage is temporarily unavailable."}
        </p>
      </div>

      {/* Mode Switcher: Templates / Custom / AI Design */}
      <div style={{ display: "flex", gap: "var(--space-2)", margin: "var(--space-6) 0 var(--space-4)", flexWrap: "wrap" }}>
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
        <button
          type="button"
          className={`btn ${activeTab === "ai" ? "btn--primary" : "btn--secondary"} btn--sm`}
          onClick={() => {
            setActiveTab("ai");
            setNotice(null);
          }}
          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <Robot size={16} />
          <span>✦ AI Design</span>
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
      ) : activeTab === "ai" ? (
        /* AI Design Mode */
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
          <div>
            <label
              htmlFor="aiTaskDescription"
              style={{
                display: "block",
                fontSize: "var(--text-xs)",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--text-secondary)",
                marginBottom: "var(--space-2)",
              }}
            >
              Describe your task — the AI will design the workflow *
            </label>
            <textarea
              id="aiTaskDescription"
              rows={3}
              placeholder="e.g. Automatically triage incoming GitHub issues: classify by severity, check for duplicate reports, assign to the right specialist, and produce a cited analysis draft for human review."
              value={aiTaskInput}
              onChange={(e) => {
                setAiTaskInput(e.target.value);
                setAiError(null);
              }}
              style={{
                width: "100%",
                padding: "var(--space-3) var(--space-4)",
                borderRadius: "var(--radius-md)",
                border: `1px solid ${aiError ? "rgba(239,68,68,0.5)" : "var(--border-subtle)"}`,
                background: "var(--surface-1)",
                color: "var(--text-primary)",
                fontSize: "var(--text-sm)",
                boxSizing: "border-box",
                resize: "vertical",
              }}
            />
            {aiError && (
              <p style={{ color: "#ef4444", fontSize: "var(--text-xs)", marginTop: "var(--space-1)" }}>
                <WarningCircle size={12} style={{ display: "inline", marginRight: "4px" }} />
                {aiError}
              </p>
            )}
          </div>

          <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={aiDesigning || aiTaskInput.trim().length < 10}
              onClick={() => void handleRunAiDesign()}
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              {aiDesigning ? <CircleNotch size={14} className="spin" /> : <Sparkle size={14} weight="fill" />}
              <span>{aiDesigning ? "Designing workflow…" : "Design with AI"}</span>
            </button>
            {aiProposal && (
              <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                <CheckCircle size={12} weight="fill" color="#22c55e" style={{ display: "inline", marginRight: "4px" }} />
                {aiProposal.stages.length} stage{aiProposal.stages.length !== 1 ? "s" : ""} proposed ·{" "}
                {aiProposal.requiresApproval ? "Approval required" : "Direct execution"}
              </span>
            )}
          </div>

          {aiProposal && (
            <div
              style={{
                padding: "var(--space-4)",
                background: "var(--surface-1)",
                borderRadius: "var(--radius-lg)",
                border: "1px solid var(--border-subtle)",
                display: "grid",
                gap: "var(--space-3)",
              }}
            >
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                <strong style={{ color: "var(--text-primary)" }}>Rationale:</strong> {aiProposal.rationale}
              </p>
              {aiProposal.limitations.length > 0 && (
                <div>
                  <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "var(--space-1)" }}>
                    Limitations
                  </p>
                  <ul style={{ margin: 0, paddingLeft: "var(--space-4)", fontSize: "var(--text-xs)", color: "var(--text-secondary)", lineHeight: 1.7 }}>
                    {aiProposal.limitations.map((l, i) => <li key={i}>{l}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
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
                  const val = e.target.value;
                  setCustomSkill(val);
                  if (val !== "other") {
                    setCustomCustomSkillText("");
                    const optTier = val === "software_architect" || val === "security_auditor" || val === "compliance_officer" ? 3 : val === "support_triage" ? 1 : 2;
                    setCustomStages((prev) => [
                      {
                        ...prev[0],
                        skillName: val,
                        tier: optTier,
                      },
                      ...prev.slice(1),
                    ]);
                  }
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
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomCustomSkillText(val);
                    if (val.trim()) {
                      setCustomStages((prev) => [
                        {
                          ...prev[0],
                          skillName: val.trim(),
                        },
                        ...prev.slice(1),
                      ]);
                    }
                  }}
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
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomOutcome(val);
                  setCustomStages((prev) => {
                    if (prev.length === 0) return prev;
                    const lastIdx = prev.length - 1;
                    return [
                      ...prev.slice(0, lastIdx),
                      {
                        ...prev[lastIdx],
                        purpose: val.trim() || "Deconstruct inputs, evaluate technical constraints, and draft execution strategy",
                      },
                    ];
                  });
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

      {requiresGitHubRepository && (
        <div style={{ display: "grid", gap: "var(--space-2)", marginBottom: "var(--space-6)", padding: "var(--space-4)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", background: "var(--surface-1)" }}>
          <label htmlFor="workflow-github-repository" style={{ fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)" }}>
            GitHub repository *
          </label>
          <input
            id="workflow-github-repository"
            type="text"
            autoComplete="off"
            placeholder="owner/repository"
            value={githubRepository}
            onChange={(event) => setGithubRepository(event.target.value)}
            aria-describedby="workflow-github-repository-help"
            style={{ width: "100%", padding: "var(--space-3) var(--space-4)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)", background: "var(--bg-surface)", color: "var(--text-primary)", fontSize: "var(--text-sm)", boxSizing: "border-box" }}
          />
          <p id="workflow-github-repository-help" style={{ margin: 0, color: "var(--text-secondary)", fontSize: "var(--text-xs)", lineHeight: 1.6 }}>
            SkillOS verifies this repository against your connected GitHub credential. Add a repository webhook targeting <code>/api/webhooks/github</code> with the server&apos;s <code>GITHUB_WEBHOOK_SECRET</code>, and enable the Issues and Pull requests events.
          </p>
          <a href="/connectors" style={{ justifySelf: "start", color: "var(--accent)", fontSize: "var(--text-xs)" }}>Connect or test GitHub access</a>
        </div>
      )}

      {/* Live Workflow DAG Visualizer — shown when there's something to display */}
      {(activeTab !== "ai" || aiProposal) && (
        <div style={{ marginBottom: "var(--space-6)" }}>
          <WorkflowDagVisualizer
            title={`${displayConfig.title} — Directed Acyclic Graph`}
            trigger={{
              type: displayConfig.triggerType,
              label: displayConfig.trigger,
              detail: displayConfig.description,
            }}
            stages={activeStages}
            topologyMode={activeTopologyMode}
            onTopologyModeChange={handleTopologyModeChange}
            requiresApproval={displayConfig.requiresApproval}
            outcome={{
              label: displayConfig.outcome,
              detail: "Run output is recorded for review; correctness is not independently verified",
            }}
            editable={activeTab !== "template" && (activeTab !== "ai" || aiProposal !== null)}
            onStagesChange={activeTab === "ai" ? setAiStages : setCustomStages}
            onApprovalChange={activeTab === "ai" ? setAiRequiresApproval : setCustomRequiresApproval}
          />
        </div>
      )}

      {activeTab === "ai" && !aiProposal && !aiDesigning && (
        <div
          style={{
            textAlign: "center",
            padding: "var(--space-12) var(--space-6)",
            color: "var(--text-tertiary)",
            border: "1px dashed var(--border-subtle)",
            borderRadius: "var(--radius-xl)",
            marginBottom: "var(--space-6)",
          }}
        >
          <Robot size={36} style={{ opacity: 0.4, marginBottom: "var(--space-3)" }} />
          <p style={{ fontSize: "var(--text-sm)" }}>
            Describe your task above and click <strong>Design with AI</strong> to generate a validated workflow proposal.
          </p>
        </div>
      )}

      <div className="workflow-builder__footer">
        <p>
          <span className="workflow-builder__status" />
          {displayConfig.requiresApproval ? "Approval required on each run" : "Direct execution mode"}
        </p>
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn--primary"
            disabled={saving || !dataAvailable || !canSave || (requiresGitHubRepository && githubRepository.trim().length === 0)}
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

      <div style={{ display: "grid", gap: "var(--space-2)", marginTop: "var(--space-6)", padding: "var(--space-4)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", background: "var(--surface-1)" }}>
        <label htmlFor="workflow-manual-run-input" style={{ fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)" }}>
          Manual run input (JSON object)
        </label>
        <textarea
          id="workflow-manual-run-input"
          rows={4}
          maxLength={MAX_WORKFLOW_RUN_INPUT_BYTES}
          value={manualRunInputJson}
          onChange={(event) => setManualRunInputJson(event.target.value)}
          aria-describedby="workflow-manual-run-input-help"
          spellCheck={false}
          style={{ width: "100%", padding: "var(--space-3) var(--space-4)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)", background: "var(--bg-surface)", color: "var(--text-primary)", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", boxSizing: "border-box", resize: "vertical" }}
        />
        <p id="workflow-manual-run-input-help" style={{ margin: 0, color: "var(--text-tertiary)", fontSize: "var(--text-xs)", lineHeight: 1.6 }}>
          Conditional stages read explicit scalar fields from this input. Runs reject invalid JSON, non-object values, and inputs over {MAX_WORKFLOW_RUN_INPUT_BYTES.toLocaleString("en-US")} UTF-8 bytes.
        </p>
      </div>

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
            {workflows.map((wf) => {
              const isApprovalGated = Boolean(wf.requiresApproval);
              const isAwaitingRunApproval = wf.lastRunStatus === "awaiting_approval" && Boolean(wf.lastRunId);
              const isRunActive = Boolean(wf.lastRunStatus && ACTIVE_RUN_STATUSES.has(wf.lastRunStatus));
              const isActionPending = runActionIds.has(wf.id);
              const requiresGitHubBinding = wf.triggerType === "github_issue" || wf.triggerType === "pull_request";
              const hasGitHubBinding = !requiresGitHubBinding || Boolean(wf.githubRepository);
              return (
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
                      {isApprovalGated && (
                        <span style={{ marginLeft: "var(--space-2)", color: "#eab308", display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 700, verticalAlign: "middle" }}>
                          <LockKey size={10} weight="fill" /> Approval gate
                        </span>
                      )}
                    </p>
                    {wf.lastRunStatus && (
                      <p role="status" style={{ color: "var(--text-secondary)", fontSize: "var(--text-xs)", marginTop: "var(--space-1)" }}>
                        Latest run: {wf.lastRunStatus.replace(/_/g, " ")}
                      </p>
                    )}
                    {(wf.triggerType === "github_issue" || wf.triggerType === "pull_request") && (
                      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap", marginTop: "var(--space-2)" }}>
                        <label htmlFor={`github-repository-${wf.id}`} style={{ color: "var(--text-secondary)", fontSize: "var(--text-xs)" }}>Repository</label>
                        <input
                          id={`github-repository-${wf.id}`}
                          type="text"
                          autoComplete="off"
                          placeholder="owner/repository"
                          value={githubRepositoryDrafts[wf.id] ?? wf.githubRepository ?? ""}
                          onChange={(event) => setGithubRepositoryDrafts((drafts) => ({ ...drafts, [wf.id]: event.target.value }))}
                          style={{ width: "min(280px, 100%)", padding: "6px 9px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-subtle)", background: "var(--surface-1)", color: "var(--text-primary)", fontSize: "var(--text-xs)" }}
                        />
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={!dataAvailable || isActionPending || !(githubRepositoryDrafts[wf.id] ?? wf.githubRepository ?? "").trim()}
                          onClick={() => void handleSaveWorkflowRepository(wf.id, wf.name)}
                        >
                          {isActionPending ? "Checking…" : wf.githubRepository ? "Update binding" : "Verify & bind"}
                        </button>
                        <span style={{ width: "100%", color: "var(--text-tertiary)", fontSize: "var(--text-xs)" }}>
                          {wf.githubRepository ? `Only ${wf.githubRepository} events can trigger this workflow.` : "No repository is bound; GitHub events cannot trigger this workflow yet."}
                        </span>
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(wf.id, wf.status)}
                      className="badge badge--stable"
                      disabled={!dataAvailable || isActionPending || (wf.status === "draft" && !hasGitHubBinding)}
                      style={{
                        cursor: "pointer",
                        textTransform: "capitalize",
                        background: wf.status === "ready" ? "rgba(34,197,94,0.15)" : undefined,
                        borderColor: wf.status === "ready" ? "rgba(34,197,94,0.4)" : undefined,
                        color: wf.status === "ready" ? "#22c55e" : undefined,
                      }}
                      title={wf.status === "draft" && !hasGitHubBinding ? "Bind and verify a GitHub repository before marking this workflow ready" : "Click to toggle between draft and ready"}
                    >
                      {wf.status}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTriggerWorkflow(wf.id, wf.name)}
                      className="btn btn--secondary btn--sm"
                      disabled={!dataAvailable || isActionPending || isRunActive || isAwaitingRunApproval || !hasGitHubBinding}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "4px 8px",
                        opacity: isApprovalGated ? 0.85 : 1,
                      }}
                      title={!hasGitHubBinding ? "Bind and verify a GitHub repository before running this workflow" : isApprovalGated ? "Create a run request, then explicitly approve it before execution" : "Trigger workflow run"}
                    >
                      {isApprovalGated ? <LockKey size={14} weight="fill" color="#eab308" /> : <Play size={14} weight="fill" />}
                      <span>{isActionPending ? "Working…" : isRunActive ? `${wf.lastRunStatus}…` : isAwaitingRunApproval ? "Approval pending" : isApprovalGated ? "Request run" : "Run"}</span>
                    </button>
                    {isAwaitingRunApproval && wf.lastRunId && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        disabled={!dataAvailable || isActionPending}
                        onClick={() => void handleApproveWorkflowRun(wf.id, wf.name, wf.lastRunId!)}
                        title="Approve this run and enqueue it for execution"
                      >
                        {isActionPending ? "Approving…" : "Approve & execute"}
                      </button>
                    )}
                    {isRunActive && wf.lastRunId && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        disabled={isActionPending}
                        onClick={() => void handleRefreshWorkflowRun(wf.id, wf.name, wf.lastRunId!)}
                        title="Refresh this workflow run status"
                      >
                        Refresh status
                      </button>
                    )}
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
              );
            })}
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
