"use client";

import { useMemo, useState, useRef } from "react";
import styles from "./WorkflowDagVisualizer.module.css";
import {
  Lightning,
  Sparkle,
  ShieldCheck,
  CheckCircle,
  Plus,
  Minus,
  ArrowsIn,
  Trash,
  X,
  LockKey,
  TreeStructure,
  WarningCircle,
  ArrowsSplit,
  FlowArrow,
} from "@phosphor-icons/react";
import {
  computeDagLayout,
  type DagNode,
  type DagEdge,
} from "@/lib/dag-layout";
import {
  applyWorkflowTopologyPreset,
  MAX_WORKFLOW_GRAPH_STAGES,
  type WorkflowInputCondition,
  type WorkflowTopology,
} from "@/lib/workflow-graph";
import type { WorkflowSkillOption } from "@/lib/workflow-template-skills";

export type WorkflowStage = {
  id: string;
  skillName: string;
  purpose: string;
  tier?: number;
  status?: "idle" | "running" | "succeeded" | "failed" | "awaiting_approval";
  dependsOn?: string[];
  dependencyPolicy?: "all" | "any";
  condition?: WorkflowInputCondition;
};

export type WorkflowTriggerConfig = {
  type: string;
  label: string;
  detail?: string;
};

export type WorkflowOutcomeConfig = {
  label: string;
  detail?: string;
};

export type TopologyMode = WorkflowTopology;

export interface WorkflowDagVisualizerProps {
  title?: string;
  trigger: WorkflowTriggerConfig;
  stages: WorkflowStage[];
  requiresApproval: boolean;
  outcome: WorkflowOutcomeConfig;
  availableSkills: readonly WorkflowSkillOption[];
  editable?: boolean;
  topologyMode?: TopologyMode;
  onTopologyModeChange?: (topology: TopologyMode) => void;
  onStagesChange?: (stages: WorkflowStage[]) => void;
  onApprovalChange?: (requiresApproval: boolean) => void;
}

const TIER_COLORS: Record<number, string> = {
  0: "#94a3b8", // grey
  1: "#3b82f6", // blue
  2: "#10b981", // emerald
  3: "#8b5cf6", // purple
  4: "#f59e0b", // amber
};

export function WorkflowDagVisualizer({
  title = "Workflow Execution DAG",
  trigger,
  stages,
  requiresApproval,
  outcome,
  availableSkills,
  editable = false,
  topologyMode = "linear",
  onTopologyModeChange,
  onStagesChange,
  onApprovalChange,
}: WorkflowDagVisualizerProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("trigger");
  const [zoom, setZoom] = useState(1);
  const viewportRef = useRef<HTMLDivElement>(null);

  const handleZoomIn = () => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100));
  const handleZoomOut = () => setZoom((z) => Math.max(0.4, Math.round((z - 0.15) * 100) / 100));
  const handleZoomReset = () => setZoom(1);
  const handleFitToView = () => {
    if (viewportRef.current && layout.width > 0) {
      const availWidth = viewportRef.current.clientWidth - 48;
      const fit = Math.max(0.4, Math.min(1, availWidth / layout.width));
      setZoom(Math.round(fit * 100) / 100);
    }
  };

  // The canvas is a view of the persisted graph; it must never invent execution nodes.
  const { rawNodes, rawEdges } = useMemo(() => {
    const nodes: DagNode[] = [
      {
        id: "trigger",
        label: trigger.label,
        sublabel: trigger.detail || trigger.type,
        type: "trigger",
        status: "idle",
      },
    ];

    stages.forEach((st) => {
      const conditionLabel = st.condition
        ? `Run when ${st.condition.path} ${st.condition.operator === "equals" ? "equals" : "does not equal"} ${JSON.stringify(st.condition.value)}`
        : undefined;
      nodes.push({
        id: st.id,
        label: st.skillName.replace(/_/g, " "),
        sublabel: conditionLabel ? `${st.purpose} · ${conditionLabel}` : st.purpose,
        type: "skill",
        tier: st.tier ?? 2,
        status: st.status ?? "idle",
      });
    });

    nodes.push({
      id: "gate",
      label: requiresApproval ? "Peer Review Gate" : "Direct Pass-through",
      sublabel: requiresApproval ? "Human sign-off required" : "Automated bypass",
      type: "gate",
      status: requiresApproval ? "awaiting_approval" : "idle",
    });

    nodes.push({
      id: "outcome",
      label: outcome.label,
      sublabel: outcome.detail || "Synthesized deliverable",
      type: "outcome",
      status: "idle",
    });

    const edges: DagEdge[] = [];
    if (stages.length === 0) {
      edges.push({ from: "trigger", to: "gate", animated: true });
      edges.push({ from: "gate", to: "outcome", animated: true });
    } else {
      const stageIds = new Set(stages.map((stage) => stage.id));
      stages.forEach((stage, stageIndex) => {
        const dependencies = topologyMode === "linear"
          ? stageIndex > 0 ? [stages[stageIndex - 1].id] : []
          : topologyMode === "concurrent"
            ? []
            : (stage.dependsOn ?? []).filter((dependencyId) => stageIds.has(dependencyId));
        if (dependencies.length === 0) {
          edges.push({ from: "trigger", to: stage.id, animated: true });
          return;
        }
        dependencies.forEach((dependencyId) => {
          edges.push({ from: dependencyId, to: stage.id, animated: true });
        });
      });

      // Find all stages that have at least one downstream dependent stage
      const hasDownstream = new Set<string>();
      edges.forEach((e) => {
        if (stages.some((s) => s.id === e.from)) {
          hasDownstream.add(e.from);
        }
      });

      // Connect every leaf stage to gate so no nodes are left unlinked
      stages.forEach((st) => {
        if (!hasDownstream.has(st.id)) {
          edges.push({ from: st.id, to: "gate", animated: true });
        }
      });

      edges.push({ from: "gate", to: "outcome", animated: true });
    }

    return { rawNodes: nodes, rawEdges: edges };
  }, [topologyMode, trigger, stages, requiresApproval, outcome]);

  // ── Compute 2D Topological Layout via Sugiyama Algorithm ──────────────────
  const layout = useMemo(() => {
    return computeDagLayout(rawNodes, rawEdges, {
      nodeWidth: 240,
      nodeHeight: 126,
      layerGap: 80,
      rowGap: 36,
      padding: 36,
    });
  }, [rawNodes, rawEdges]);

  // Active / Highlighted Edges
  const activeEdgeIds = useMemo(() => {
    if (!selectedNodeId) return new Set<string>();
    const set = new Set<string>();
    layout.edges.forEach((edge) => {
      if (edge.from === selectedNodeId || edge.to === selectedNodeId) {
        set.add(edge.id);
      }
    });
    return set;
  }, [selectedNodeId, layout.edges]);

  // Add/remove only real workflow stages; topology changes are owned by the builder.
  const handleAddStage = () => {
    if (!editable || !onStagesChange || stages.length >= MAX_WORKFLOW_GRAPH_STAGES) return;
    const priorStage = stages.at(-1);
    const existingIds = new Set(stages.map((stage) => stage.id));
    let nextStageNumber = stages.length + 1;
    while (existingIds.has(`stage_${nextStageNumber}`)) nextStageNumber += 1;
    const newStage: WorkflowStage = {
      id: `stage_${nextStageNumber}`,
      skillName: "hallucination_guard",
      purpose: "Verify factual citations and validate outputs against source evidence",
      tier: 2,
      status: "idle",
      dependsOn: topologyMode === "concurrent" ? [] : priorStage ? [priorStage.id] : [],
    };
    onStagesChange([...stages, newStage]);
    setSelectedNodeId(newStage.id);
  };

  const handleRemoveStage = (id: string) => {
    if (!editable || !onStagesChange) return;
    if (stages.length <= 1) return;
    const remaining = stages.filter((stage) => stage.id !== id).map((stage) => {
      const dependsOn = stage.dependsOn?.filter((dependencyId) => dependencyId !== id);
      return {
        ...stage,
        dependsOn,
        ...(dependsOn && dependsOn.length < 2 ? { dependencyPolicy: "all" as const } : {}),
      };
    });
    const updated = topologyMode === "linear"
      ? applyWorkflowTopologyPreset(remaining, "linear")
      : remaining;
    if (selectedNodeId === id) setSelectedNodeId("trigger");
    onStagesChange(updated);
  };

  // Node Inspector renderer
  const selectedNode = layout.nodes.find((n) => n.id === selectedNodeId);
  const selectedStage = stages.find((stage) => stage.id === selectedNodeId);

  const renderInspector = () => {
    if (!selectedNode) return null;

    return (
      <div className={styles.inspector}>
        <div className={styles.inspectorHeader}>
          <div className={styles.inspectorTitle}>
            {selectedNode.type === "trigger" && <Lightning size={18} weight="duotone" color="var(--accent)" />}
            {selectedNode.type === "skill" && <Sparkle size={18} weight="duotone" color="#8b5cf6" />}
            {selectedNode.type === "gate" && <LockKey size={18} weight="duotone" color="#eab308" />}
            {selectedNode.type === "outcome" && <CheckCircle size={18} weight="duotone" color="#22c55e" />}
            <span>
              {selectedNode.type?.toUpperCase()}: {selectedNode.label}
            </span>
          </div>
          <button
            type="button"
            className={styles.stageActionBtn}
            onClick={() => setSelectedNodeId(null)}
            aria-label="Close inspector"
          >
            <X size={16} />
          </button>
        </div>
        <div className={styles.inspectorGrid}>
          <div className={styles.inspectorItem}>
            <span className={styles.inspectorLabel}>Topological Layer</span>
            <span className={styles.inspectorValue}>
              Layer {selectedNode.layer} (Column {selectedNode.layer + 1})
            </span>
          </div>
          <div className={styles.inspectorItem}>
            <span className={styles.inspectorLabel}>Function / Purpose</span>
            <span className={styles.inspectorValue}>{selectedNode.sublabel || "Operational component"}</span>
          </div>
          <div className={styles.inspectorItem}>
            <span className={styles.inspectorLabel}>Dependencies (Upstream)</span>
            <span className={styles.inspectorValue}>
              {rawEdges.filter((e) => e.to === selectedNode.id).map((e) => e.from).join(", ") || "Root Trigger"}
            </span>
          </div>
          <div className={styles.inspectorItem}>
            <span className={styles.inspectorLabel}>Dependents (Downstream)</span>
            <span className={styles.inspectorValue}>
              {rawEdges.filter((e) => e.from === selectedNode.id).map((e) => e.to).join(", ") || "Terminal Deliverable"}
            </span>
          </div>
          {selectedNode.type === "gate" && editable && onApprovalChange && (
            <div className={styles.inspectorItem}>
              <span className={styles.inspectorLabel}>Safety Gate Control</span>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => onApprovalChange(!requiresApproval)}
                style={{ alignSelf: "flex-start", marginTop: "var(--space-1)" }}
              >
                {requiresApproval ? "Disable Approval Gate" : "Enable Approval Gate"}
              </button>
            </div>
          )}

          {selectedNode.type === "skill" && editable && onStagesChange && selectedStage && (
            <div
              className={styles.inspectorItem}
              style={{
                gridColumn: "1 / -1",
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: "var(--space-3)",
                marginTop: "var(--space-1)",
              }}
            >
              <span className={styles.inspectorLabel} style={{ marginBottom: "var(--space-2)", display: "block" }}>
                Configure Step Parameters
              </span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-3)" }}>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "var(--text-tertiary)", marginBottom: "4px" }}>
                    Specialist Skill
                  </label>
                  <select
                    value={selectedStage.skillName}
                    onChange={(e) => {
                      const selectedOpt = availableSkills.find((option) => option.skillName === e.target.value);
                      const updated = stages.map((s) =>
                        s.id === selectedNode.id
                          ? { ...s, skillName: e.target.value, tier: selectedOpt?.tier ?? s.tier }
                          : s
                      );
                      onStagesChange(updated);
                    }}
                    style={{
                      width: "100%",
                      padding: "var(--space-2) var(--space-3)",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--surface-1)",
                      color: "var(--text-primary)",
                      fontSize: "var(--text-xs)",
                    }}
                  >
                    {availableSkills.length === 0 && (
                      <option value="" disabled>No published skills available</option>
                    )}
                    {availableSkills.map((option) => (
                      <option key={option.skillName} value={option.skillName}>
                        {option.displayName} (Tier {option.tier})
                      </option>
                    ))}
                    {selectedStage.skillName && !availableSkills.some((option) => option.skillName === selectedStage.skillName) && (
                      <option value={selectedStage.skillName} disabled>
                        {selectedStage.skillName} (unavailable)
                      </option>
                    )}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "var(--text-tertiary)", marginBottom: "4px" }}>
                    Operational Purpose / Role
                  </label>
                  <input
                    type="text"
                    value={selectedStage.purpose}
                    onChange={(e) => {
                      const updated = stages.map((s) =>
                        s.id === selectedNode.id ? { ...s, purpose: e.target.value } : s
                      );
                      onStagesChange(updated);
                    }}
                    style={{
                      width: "100%",
                      padding: "var(--space-2) var(--space-3)",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--surface-1)",
                      color: "var(--text-primary)",
                      fontSize: "var(--text-xs)",
                    }}
                  />
                </div>
                {(topologyMode === "dag" || topologyMode === "conditional") && (
                  <div>
                    <label htmlFor={`workflow-dependencies-${selectedStage.id}`} style={{ display: "block", fontSize: "11px", color: "var(--text-tertiary)", marginBottom: "4px" }}>
                      Run after these stages
                    </label>
                    <select
                      id={`workflow-dependencies-${selectedStage.id}`}
                      multiple
                      size={Math.min(4, Math.max(2, stages.length - 1))}
                      value={selectedStage.dependsOn ?? []}
                      onChange={(event) => {
                        const dependsOn = Array.from(event.target.selectedOptions, (option) => option.value);
                        onStagesChange(stages.map((stage) => stage.id === selectedStage.id
                          ? { ...stage, dependsOn, dependencyPolicy: dependsOn.length < 2 ? "all" : stage.dependencyPolicy ?? "all" }
                          : stage));
                      }}
                      aria-describedby={`workflow-dependencies-help-${selectedStage.id}`}
                      style={{ width: "100%", minHeight: "82px", padding: "var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)", background: "var(--surface-1)", color: "var(--text-primary)", fontSize: "var(--text-xs)" }}
                    >
                      {stages.filter((stage) => stage.id !== selectedStage.id).map((stage) => (
                        <option key={stage.id} value={stage.id}>{stage.skillName} · {stage.id}</option>
                      ))}
                    </select>
                    <span id={`workflow-dependencies-help-${selectedStage.id}`} style={{ display: "block", color: "var(--text-tertiary)", fontSize: "11px", marginTop: "4px" }}>
                      Leave empty to start this stage directly from the trigger.
                    </span>
                    {(selectedStage.dependsOn?.length ?? 0) >= 2 && (
                      <label style={{ display: "grid", gap: "4px", fontSize: "11px", color: "var(--text-tertiary)", marginTop: "var(--space-2)" }}>
                        Dependency rule
                        <select
                          value={selectedStage.dependencyPolicy ?? "all"}
                          onChange={(event) => onStagesChange(stages.map((stage) => stage.id === selectedStage.id
                            ? { ...stage, dependencyPolicy: event.target.value as "all" | "any" }
                            : stage))}
                          style={{ width: "100%", padding: "var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)", background: "var(--surface-1)", color: "var(--text-primary)", fontSize: "var(--text-xs)" }}
                        >
                          <option value="all">Wait for every selected stage</option>
                          <option value="any">After dependencies settle, run if any selected stage succeeds</option>
                        </select>
                      </label>
                    )}
                  </div>
                )}
                {topologyMode === "conditional" && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ display: "block", fontSize: "11px", color: "var(--text-tertiary)", marginBottom: "4px" }}>
                      Run condition from manual run input
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, 1fr) minmax(120px, 0.8fr) minmax(120px, 1fr)", gap: "var(--space-2)" }}>
                      <input
                        type="text"
                        aria-label="Condition input path"
                        placeholder="risk.level"
                        value={selectedStage.condition?.path ?? ""}
                        onChange={(event) => {
                          const path = event.target.value;
                          const condition = path
                            ? { path, operator: selectedStage.condition?.operator ?? "equals", value: selectedStage.condition?.value ?? "" }
                            : undefined;
                          onStagesChange(stages.map((stage) => stage.id === selectedStage.id ? { ...stage, condition } : stage));
                        }}
                        style={{ width: "100%", padding: "var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)", background: "var(--surface-1)", color: "var(--text-primary)", fontSize: "var(--text-xs)" }}
                      />
                      <select
                        aria-label="Condition operator"
                        value={selectedStage.condition?.operator ?? "equals"}
                        onChange={(event) => {
                          const operator = event.target.value as "equals" | "not_equals";
                          const condition = selectedStage.condition ? { ...selectedStage.condition, operator } : undefined;
                          onStagesChange(stages.map((stage) => stage.id === selectedStage.id ? { ...stage, condition } : stage));
                        }}
                        style={{ width: "100%", padding: "var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)", background: "var(--surface-1)", color: "var(--text-primary)", fontSize: "var(--text-xs)" }}
                      >
                        <option value="equals">equals</option>
                        <option value="not_equals">does not equal</option>
                      </select>
                      <input
                        type="text"
                        aria-label="Condition comparison value"
                        placeholder="high"
                        value={selectedStage.condition?.value ?? ""}
                        onChange={(event) => {
                          const value = event.target.value;
                          const condition = selectedStage.condition?.path
                            ? { ...selectedStage.condition, value }
                            : undefined;
                          onStagesChange(stages.map((stage) => stage.id === selectedStage.id ? { ...stage, condition } : stage));
                        }}
                        style={{ width: "100%", padding: "var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)", background: "var(--surface-1)", color: "var(--text-primary)", fontSize: "var(--text-xs)" }}
                      />
                    </div>
                    <span style={{ display: "block", color: "var(--text-tertiary)", fontSize: "11px", marginTop: "4px" }}>
                      Conditions compare a scalar in the JSON run input. A missing or non-scalar path skips this stage.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={styles.dagContainer}>
      <div className={styles.dagHeader}>
        <div className={styles.dagHeaderTitle}>
          <TreeStructure size={20} weight="duotone" color="var(--accent)" />
          <span>{title}</span>
          <span className={styles.dagHeaderBadge}>
            {layout.nodes.length} Nodes · {layout.edges.length} Edges
          </span>
        </div>

        <div className={styles.dagActions}>
          {/* Topology Mode Switcher */}
          {editable && onTopologyModeChange ? (
            <div className={styles.topologyControls} role="group" aria-label="Select workflow topology">
              {([
                { mode: "linear" as const, label: "Linear", title: "Run each stage after the previous stage succeeds.", icon: FlowArrow },
                { mode: "concurrent" as const, label: "Concurrent", title: "Run every root stage in parallel, then follow saved dependencies.", icon: ArrowsSplit },
                { mode: "dag" as const, label: "Custom DAG", title: "Run saved dependencies in topological order.", icon: TreeStructure },
                { mode: "conditional" as const, label: "Conditional", title: "Run only stages whose JSON input conditions match.", icon: TreeStructure },
              ]).map(({ mode, label, title: description, icon: ModeIcon }) => (
                <button
                  key={mode}
                  type="button"
                  className={`${styles.topologyBtn} ${topologyMode === mode ? styles.topologyBtnActive : ""}`}
                  onClick={() => onTopologyModeChange(mode)}
                  aria-pressed={topologyMode === mode}
                  title={description}
                >
                  <ModeIcon size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <span className={styles.dagHeaderBadge} aria-label={`Read-only ${topologyMode} workflow topology`}>
              {topologyMode} topology · read only
            </span>
          )}

          {/* Viewport Zoom & Fit Controls (Revisiting Decision: Large Graph Viewport) */}
          <div className={styles.zoomControls} role="group" aria-label="Canvas zoom controls">
            <button
              type="button"
              className={styles.zoomBtn}
              onClick={handleZoomOut}
              disabled={zoom <= 0.4}
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <Minus size={12} weight="bold" />
            </button>
            <button
              type="button"
              className={styles.zoomBadge}
              onClick={handleZoomReset}
              title="Click to reset zoom to 100%"
              aria-label="Reset Zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className={styles.zoomBtn}
              onClick={handleZoomIn}
              disabled={zoom >= 1.6}
              title="Zoom In"
              aria-label="Zoom In"
            >
              <Plus size={12} weight="bold" />
            </button>
            <button
              type="button"
              className={styles.fitBtn}
              onClick={handleFitToView}
              title="Fit entire DAG topology to viewport width"
            >
              <ArrowsIn size={12} weight="bold" />
              <span>Fit View</span>
            </button>
          </div>
        </div>
        {editable && (
          <p style={{ gridColumn: "1 / -1", margin: 0, color: "var(--text-tertiary)", fontSize: "var(--text-xs)", lineHeight: 1.5 }}>
            {topologyMode === "linear" && "Stages run one after another in saved order."}
            {topologyMode === "concurrent" && "Independent root stages run in parallel, capped at four at once; each stage still runs once."}
            {topologyMode === "dag" && "Saved dependencies determine parallel branches and joins."}
            {topologyMode === "conditional" && "Conditions read scalar values from manual run JSON; missing or non-scalar fields skip that stage."}
          </p>
        )}
      </div>

      {/* Cycle Detection Banner (Adversary Guard) */}
      {layout.hasCycle && (
        <div className={styles.cycleAlert} role="alert">
          <WarningCircle size={20} weight="bold" />
          <div>
            <strong>Cycle Detected in Workflow Graph!</strong>
            <p style={{ margin: "4px 0 0 0", fontSize: "var(--text-xs)", opacity: 0.9 }}>
              A circular dependency was identified between nodes: {layout.cycleNodes?.join(" → ")}.
              Workflow DAGs must be strictly acyclic.
            </p>
          </div>
        </div>
      )}

      {/* 2D Topological SVG Canvas */}
      <div ref={viewportRef} className={styles.canvasViewport} role="region" aria-label="Topological Workflow DAG Canvas">
        <div
          className={styles.graphContainer}
          style={{
            width: `${layout.width}px`,
            height: `${layout.height}px`,
            transform: `scale(${zoom})`,
            transformOrigin: "top left",
            transition: "transform 0.18s cubic-bezier(0.16, 1, 0.3, 1)",
            marginBottom: zoom < 1 ? `-${Math.round((1 - zoom) * layout.height)}px` : undefined,
            marginRight: zoom < 1 ? `-${Math.round((1 - zoom) * layout.width)}px` : undefined,
          }}
        >
          {/* SVG Connector Layer */}
          <svg
            className={styles.svgLayer}
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="dag-arrow-default"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 9 5 L 0 9 z" fill="var(--border-strong)" />
              </marker>
              <marker
                id="dag-arrow-active"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 9 5 L 0 9 z" fill="var(--accent)" />
              </marker>
            </defs>

            {layout.edges.map((edge) => {
              const isActive = activeEdgeIds.has(edge.id);
              const markerId = isActive ? "url(#dag-arrow-active)" : "url(#dag-arrow-default)";

              return (
                <g key={edge.id}>
                  {/* Base cubic Bezier curve */}
                  <path
                    d={edge.path}
                    className={`${styles.edgePath} ${isActive ? styles.edgePathActive : ""}`}
                    markerEnd={markerId}
                  />
                  {/* Animated flowing dash line */}
                  <path
                    d={edge.path}
                    className={`${styles.edgePath} ${styles.edgePathDash}`}
                    style={{ stroke: isActive ? "var(--accent)" : "rgba(255, 255, 255, 0.25)" }}
                  />
                  {/* Edge label if present */}
                  {edge.label && (
                    <text
                      x={(edge.sourcePoint.x + edge.targetPoint.x) / 2}
                      y={(edge.sourcePoint.y + edge.targetPoint.y) / 2 - 8}
                      fill="var(--text-tertiary)"
                      fontSize="10"
                      textAnchor="middle"
                      fontWeight="600"
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Foreground Interactive Node Cards */}
          {layout.nodes.map((node) => {
            const isSelected = selectedNodeId === node.id;
            const tierColor = TIER_COLORS[node.tier ?? 2] ?? "#8b5cf6";

            let variantClass = styles.skillNode;
            if (node.type === "trigger") variantClass = styles.triggerNode;
            if (node.type === "gate") variantClass = styles.gateNode;
            if (node.type === "outcome") variantClass = styles.outcomeNode;

            return (
              <div
                key={node.id}
                className={`${styles.node} ${styles.positionedNode} ${variantClass} ${
                  isSelected ? styles.nodeSelected : ""
                }`}
                style={{
                  left: `${node.x}px`,
                  top: `${node.y}px`,
                  width: `${node.width}px`,
                  height: `${node.height}px`,
                }}
                onClick={() => setSelectedNodeId(node.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setSelectedNodeId(node.id);
                }}
                aria-label={`${node.type} node: ${node.label}`}
              >
                <div className={styles.nodeHeader}>
                  <span className={styles.nodeTypeBadge}>
                    {node.type === "trigger" && <Lightning size={12} weight="fill" />}
                    {node.type === "skill" && <Sparkle size={12} weight="fill" color={tierColor} />}
                    {node.type === "gate" && <ShieldCheck size={12} weight="fill" />}
                    {node.type === "outcome" && <CheckCircle size={12} weight="fill" />}
                    {node.type}
                  </span>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    {node.tier !== undefined && (
                      <span
                        className="badge"
                        style={{
                          fontSize: "9px",
                          padding: "1px 5px",
                          borderColor: tierColor,
                          color: tierColor,
                        }}
                      >
                        Tier {node.tier}
                      </span>
                    )}

                    {editable && stages.length > 1 && node.type === "skill" && (
                      <button
                        type="button"
                        className={`${styles.stageActionBtn} ${styles.stageActionBtnDanger}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveStage(node.id);
                        }}
                        title="Delete stage"
                      >
                        <Trash size={12} />
                      </button>
                    )}
                  </div>
                </div>

                <div className={styles.nodeTitle}>{node.label}</div>
                <div className={styles.nodeSubtitle}>{node.sublabel}</div>

                <div className={styles.nodeFooter}>
                  <span>
                    <span
                      className={`${styles.statusPulse} ${
                        node.status === "running"
                          ? styles.statusRunning
                          : node.status === "succeeded"
                          ? styles.statusSucceeded
                          : node.status === "failed"
                          ? styles.statusFailed
                          : node.status === "awaiting_approval"
                          ? styles.statusApproval
                          : styles.statusIdle
                      }`}
                      title={node.status ?? "idle"}
                    />
                    Layer {node.layer}
                  </span>
                  <span>{node.type === "trigger" ? "Root" : node.type === "outcome" ? "Sink" : "Specialist"}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editable && stages.length < MAX_WORKFLOW_GRAPH_STAGES && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={handleAddStage}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <Plus size={14} weight="bold" />
            <span>Add Stage</span>
          </button>
        </div>
      )}

      {/* Node Inspector Drawer */}
      {renderInspector()}
    </div>
  );
}
