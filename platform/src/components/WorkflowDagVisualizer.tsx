"use client";

import React, { useMemo, useState, useRef } from "react";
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
  ShieldWarning,
  GitPullRequest,
  Clock,
  Globe,
  Gear,
  TreeStructure,
  WarningCircle,
  ArrowsSplit,
  FlowArrow,
} from "@phosphor-icons/react";
import {
  computeDagLayout,
  type DagNode,
  type DagEdge,
  type LayoutNode,
} from "@/lib/dag-layout";

export type WorkflowStage = {
  id: string;
  skillName: string;
  purpose: string;
  tier?: number;
  status?: "idle" | "running" | "succeeded" | "failed" | "awaiting_approval";
  dependsOn?: string[];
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

export type TopologyMode = "linear" | "concurrent" | "conditional";

export interface WorkflowDagVisualizerProps {
  title?: string;
  trigger: WorkflowTriggerConfig;
  stages: WorkflowStage[];
  requiresApproval: boolean;
  outcome: WorkflowOutcomeConfig;
  editable?: boolean;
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

const TRIGGER_ICONS: Record<string, React.ElementType> = {
  manual: Lightning,
  github_issue: GitPullRequest,
  pull_request: GitPullRequest,
  research_request: Globe,
  webhook: Globe,
  scheduled_cron: Clock,
  custom_event: Gear,
};

const STAGE_SKILL_OPTIONS = [
  { id: "software_architect", name: "Software Architect (Tier 3)", tier: 3 },
  { id: "fact_checker", name: "Fact Checker & Research (Tier 2)", tier: 2 },
  { id: "hallucination_guard", name: "Hallucination Guard (Tier 2)", tier: 2 },
  { id: "security_auditor", name: "Security & Vulnerability Auditor (Tier 3)", tier: 3 },
  { id: "compliance_officer", name: "Regulatory Compliance Officer (Tier 3)", tier: 3 },
  { id: "financial_analyst", name: "Financial Risk & Metrics Analyst (Tier 2)", tier: 2 },
  { id: "support_triage", name: "Support Escalation & Triage (Tier 1)", tier: 1 },
];

export function WorkflowDagVisualizer({
  title = "Workflow Execution DAG",
  trigger,
  stages,
  requiresApproval,
  outcome,
  editable = false,
  onStagesChange,
  onApprovalChange,
}: WorkflowDagVisualizerProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("trigger");
  const [topologyMode, setTopologyMode] = useState<TopologyMode>("linear");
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

  const TriggerIcon = TRIGGER_ICONS[trigger.type] ?? Lightning;

  // ── Construct Graph (Nodes & Edges) Based on Mode & Stages ────────────────
  const { rawNodes, rawEdges } = useMemo(() => {
    if (topologyMode === "concurrent") {
      // Non-linear Multi-Branch DAG: Concurrent Fan-Out -> Fan-In (Synthesis) -> Gate -> Outcome
      const parallelStages =
        stages.length >= 2
          ? stages
          : [
              {
                id: "sec_auditor",
                skillName: "security_auditor",
                purpose: "Scan dependencies and endpoints for CVEs & SSRF vectors",
                tier: 3,
                status: "idle" as const,
              },
              {
                id: "fact_checker",
                skillName: "fact_checker",
                purpose: "Extract and cite primary evidence receipts",
                tier: 2,
                status: "idle" as const,
              },
              {
                id: "compliance_officer",
                skillName: "compliance_officer",
                purpose: "Evaluate against HIPAA, SOC2, and data residency",
                tier: 3,
                status: "idle" as const,
              },
            ];

      const nodes: DagNode[] = [
        {
          id: "trigger",
          label: trigger.label,
          sublabel: trigger.detail || trigger.type,
          type: "trigger",
          status: "idle",
        },
      ];

      parallelStages.forEach((st) => {
        nodes.push({
          id: st.id,
          label: st.skillName.replace(/_/g, " "),
          sublabel: st.purpose,
          type: "skill",
          tier: st.tier ?? 2,
          status: st.status ?? "idle",
        });
      });

      nodes.push({
        id: "synthesis_join",
        label: "Multi-Skill Synthesis",
        sublabel: "Reconcile concurrent findings into unified risk draft",
        type: "skill",
        tier: 3,
        status: "idle",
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
      parallelStages.forEach((st) => {
        edges.push({ from: "trigger", to: st.id, animated: true });
        edges.push({ from: st.id, to: "synthesis_join", animated: true });
      });
      edges.push({ from: "synthesis_join", to: "gate", animated: true });
      edges.push({ from: "gate", to: "outcome", animated: true });

      return { rawNodes: nodes, rawEdges: edges };
    }

    if (topologyMode === "conditional") {
      // Conditional Split: Trigger -> Triage -> [Fast Path, Deep Specialist] -> Gate -> Outcome
      const primarySkill = stages[0]?.skillName ? stages[0].skillName.replace(/_/g, " ") : "Principal Architect";
      const primarySublabel = stages[0]?.purpose ?? "Deep invariant inspection for complex changes";
      const primaryTier = stages[0]?.tier ?? 3;

      const nodes: DagNode[] = [
        {
          id: "trigger",
          label: trigger.label,
          sublabel: trigger.detail || trigger.type,
          type: "trigger",
          status: "idle",
        },
        {
          id: "triage_router",
          label: "Triage & Risk Classifier",
          sublabel: "Determine urgency, risk tier, and optimal routing",
          type: "skill",
          tier: 1,
          status: "idle",
        },
        {
          id: "standard_resolver",
          label: "Fast-Path Auto-Resolver",
          sublabel: "Pre-approved templates for low-risk changes",
          type: "skill",
          tier: 1,
          status: "idle",
        },
        {
          id: "deep_specialist",
          label: primarySkill,
          sublabel: primarySublabel,
          type: "skill",
          tier: primaryTier,
          status: "idle",
        },
        {
          id: "gate",
          label: requiresApproval ? "Peer Review Gate" : "Direct Pass-through",
          sublabel: requiresApproval ? "Mandatory for high-risk path" : "Bypass for fast path",
          type: "gate",
          status: requiresApproval ? "awaiting_approval" : "idle",
        },
        {
          id: "outcome",
          label: outcome.label,
          sublabel: outcome.detail || "Synthesized deliverable",
          type: "outcome",
          status: "idle",
        },
      ];

      const edges: DagEdge[] = [
        { from: "trigger", to: "triage_router", animated: true },
        { from: "triage_router", to: "standard_resolver", label: "Low Risk", animated: true },
        { from: "triage_router", to: "deep_specialist", label: "High Risk", animated: true },
        { from: "standard_resolver", to: "outcome", animated: true },
        { from: "deep_specialist", to: "gate", animated: true },
        { from: "gate", to: "outcome", animated: true },
      ];

      return { rawNodes: nodes, rawEdges: edges };
    }

    // Dynamic Pipeline Mode: Trigger -> Stages sequentially / dependencies -> Gate -> Outcome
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
      nodes.push({
        id: st.id,
        label: st.skillName.replace(/_/g, " "),
        sublabel: st.purpose,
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
      stages.forEach((st, idx) => {
        if (st.dependsOn && st.dependsOn.length > 0) {
          st.dependsOn.forEach((dep) => {
            edges.push({ from: dep, to: st.id, animated: true });
          });
        } else {
          const prevId = idx === 0 ? "trigger" : stages[idx - 1].id;
          edges.push({ from: prevId, to: st.id, animated: true });
        }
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

  // Actions for custom linear mode
  const handleAddStage = () => {
    if (!editable || !onStagesChange) return;
    const newStage: WorkflowStage = {
      id: `stage-${Date.now()}`,
      skillName: "hallucination_guard",
      purpose: "Verify factual citations and validate outputs against source evidence",
      tier: 2,
      status: "idle",
    };
    onStagesChange([...stages, newStage]);
    setSelectedNodeId(newStage.id);
  };

  const handleRemoveStage = (id: string) => {
    if (!editable || !onStagesChange) return;
    if (stages.length <= 1) return;
    const updated = stages.filter((s) => s.id !== id);
    if (selectedNodeId === id) setSelectedNodeId("trigger");
    onStagesChange(updated);
  };

  // Node Inspector renderer
  const selectedNode = layout.nodes.find((n) => n.id === selectedNodeId);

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

          {selectedNode.type === "skill" && editable && onStagesChange && stages.some((s) => s.id === selectedNode.id) && (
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
                    value={stages.find((s) => s.id === selectedNode.id)?.skillName ?? ""}
                    onChange={(e) => {
                      const selectedOpt = STAGE_SKILL_OPTIONS.find((o) => o.id === e.target.value);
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
                    {STAGE_SKILL_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "var(--text-tertiary)", marginBottom: "4px" }}>
                    Operational Purpose / Role
                  </label>
                  <input
                    type="text"
                    value={stages.find((s) => s.id === selectedNode.id)?.purpose ?? ""}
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
          <div className={styles.topologyControls} role="group" aria-label="Select workflow topology">
            <button
              type="button"
              className={`${styles.topologyBtn} ${topologyMode === "linear" ? styles.topologyBtnActive : ""}`}
              onClick={() => setTopologyMode("linear")}
              title="Sequential single-path pipeline"
            >
              <FlowArrow size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
              Linear Chain
            </button>
            <button
              type="button"
              className={`${styles.topologyBtn} ${topologyMode === "concurrent" ? styles.topologyBtnActive : ""}`}
              onClick={() => setTopologyMode("concurrent")}
              title="Concurrent fan-out to parallel analyst skills with fan-in synthesis"
            >
              <ArrowsSplit size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
              Concurrent Fan-Out & Join
            </button>
            <button
              type="button"
              className={`${styles.topologyBtn} ${topologyMode === "conditional" ? styles.topologyBtnActive : ""}`}
              onClick={() => setTopologyMode("conditional")}
              title="Conditional branching split based on risk classification"
            >
              <TreeStructure size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
              Conditional Split
            </button>
          </div>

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

                    {editable && topologyMode === "linear" && node.type === "skill" && (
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

      {/* Editable Stage Adder (Linear Mode) */}
      {editable && topologyMode === "linear" && stages.length < 5 && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={handleAddStage}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <Plus size={14} weight="bold" />
            <span>Add Step to Pipeline</span>
          </button>
        </div>
      )}

      {/* Node Inspector Drawer */}
      {renderInspector()}
    </div>
  );
}
