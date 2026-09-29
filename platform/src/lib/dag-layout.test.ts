import assert from "node:assert/strict";
import { test } from "node:test";
import { computeDagLayout, type DagNode, type DagEdge } from "./dag-layout";

test("computeDagLayout renders a linear pipeline correctly", () => {
  const nodes: DagNode[] = [
    { id: "trigger", label: "Trigger", type: "trigger" },
    { id: "stage1", label: "Skill 1", type: "skill" },
    { id: "outcome", label: "Outcome", type: "outcome" },
  ];
  const edges: DagEdge[] = [
    { from: "trigger", to: "stage1" },
    { from: "stage1", to: "outcome" },
  ];

  const result = computeDagLayout(nodes, edges);
  assert.equal(result.hasCycle, false);
  assert.equal(result.nodes.length, 3);
  assert.equal(result.edges.length, 2);

  // Layers should be 0, 1, 2
  const triggerNode = result.nodes.find((n) => n.id === "trigger")!;
  const stage1Node = result.nodes.find((n) => n.id === "stage1")!;
  const outcomeNode = result.nodes.find((n) => n.id === "outcome")!;

  assert.equal(triggerNode.layer, 0);
  assert.equal(stage1Node.layer, 1);
  assert.equal(outcomeNode.layer, 2);

  // Monotonically increasing X coordinates
  assert.ok(triggerNode.x < stage1Node.x);
  assert.ok(stage1Node.x < outcomeNode.x);

  // Verify Bezier path format
  assert.ok(result.edges[0].path.startsWith("M "));
  assert.ok(result.edges[0].path.includes(" C "));
});

test("computeDagLayout supports concurrent fan-out and fan-in", () => {
  // Trigger fans out to 3 parallel analyst skills, which fan in to Synthesis
  const nodes: DagNode[] = [
    { id: "trigger", label: "GitHub Issue", type: "trigger" },
    { id: "sec_analyst", label: "Security Auditor", type: "skill" },
    { id: "fact_checker", label: "Fact Checker", type: "skill" },
    { id: "perf_analyst", label: "Performance Analyst", type: "skill" },
    { id: "synthesis", label: "Synthesis Report", type: "skill" },
    { id: "outcome", label: "PR Comment", type: "outcome" },
  ];

  const edges: DagEdge[] = [
    // Fan-out from trigger
    { from: "trigger", to: "sec_analyst" },
    { from: "trigger", to: "fact_checker" },
    { from: "trigger", to: "perf_analyst" },
    // Fan-in to synthesis
    { from: "sec_analyst", to: "synthesis" },
    { from: "fact_checker", to: "synthesis" },
    { from: "perf_analyst", to: "synthesis" },
    // Final output
    { from: "synthesis", to: "outcome" },
  ];

  const result = computeDagLayout(nodes, edges);
  assert.equal(result.hasCycle, false);
  assert.equal(result.nodes.length, 6);
  assert.equal(result.edges.length, 7);

  // Parallel nodes must all be in Layer 1
  const secNode = result.nodes.find((n) => n.id === "sec_analyst")!;
  const factNode = result.nodes.find((n) => n.id === "fact_checker")!;
  const perfNode = result.nodes.find((n) => n.id === "perf_analyst")!;
  const synthNode = result.nodes.find((n) => n.id === "synthesis")!;

  assert.equal(secNode.layer, 1);
  assert.equal(factNode.layer, 1);
  assert.equal(perfNode.layer, 1);
  assert.equal(synthNode.layer, 2);

  // Parallel nodes share the same X column but have distinct Y coordinates
  assert.equal(secNode.x, factNode.x);
  assert.equal(factNode.x, perfNode.x);
  assert.notEqual(secNode.y, factNode.y);
  assert.notEqual(factNode.y, perfNode.y);

  // Synthesis is positioned horizontally after parallel nodes
  assert.ok(synthNode.x > secNode.x);
});

test("computeDagLayout detects cycles and fails safely without infinite loop", () => {
  const nodes: DagNode[] = [
    { id: "A", label: "Node A" },
    { id: "B", label: "Node B" },
    { id: "C", label: "Node C" },
  ];
  // Cycle: A -> B -> C -> A
  const edges: DagEdge[] = [
    { from: "A", to: "B" },
    { from: "B", to: "C" },
    { from: "C", to: "A" },
  ];

  const result = computeDagLayout(nodes, edges);
  assert.equal(result.hasCycle, true);
  assert.ok(result.cycleNodes && result.cycleNodes.length > 0);
  assert.equal(result.nodes.length, 0);
  assert.equal(result.edges.length, 0);
});

test("computeDagLayout handles empty graph and single node gracefully", () => {
  const emptyResult = computeDagLayout([], []);
  assert.equal(emptyResult.hasCycle, false);
  assert.equal(emptyResult.nodes.length, 0);

  const singleResult = computeDagLayout([{ id: "single", label: "Lone Node" }], []);
  assert.equal(singleResult.hasCycle, false);
  assert.equal(singleResult.nodes.length, 1);
  assert.equal(singleResult.nodes[0].layer, 0);
});

test("computeDagLayout routes multi-layer bypass edges through virtual dummy nodes", () => {
  // Graph where Trigger (Layer 0) connects to Stage 1 (Layer 1) -> Stage 2 (Layer 2) -> Outcome (Layer 3)
  // AND Trigger has a direct bypass edge straight to Outcome (skipping Layer 1 and Layer 2: span = 3)
  const nodes: DagNode[] = [
    { id: "trigger", label: "Trigger", type: "trigger" },
    { id: "stage1", label: "Stage 1", type: "skill" },
    { id: "stage2", label: "Stage 2", type: "skill" },
    { id: "outcome", label: "Outcome", type: "outcome" },
  ];

  const edges: DagEdge[] = [
    { id: "e1", from: "trigger", to: "stage1" },
    { id: "e2", from: "stage1", to: "stage2" },
    { id: "e3", from: "stage2", to: "outcome" },
    // Multi-layer bypass edge jumping from Layer 0 to Layer 3
    { id: "bypass", from: "trigger", to: "outcome" },
  ];

  const result = computeDagLayout(nodes, edges);
  assert.equal(result.hasCycle, false);
  // Real nodes in returned result must only be the 4 original nodes
  assert.equal(result.nodes.length, 4);

  const bypassEdge = result.edges.find((e) => e.id === "bypass")!;
  assert.ok(bypassEdge, "Bypass edge must exist in layout");

  // Multi-layer edge must have intermediate waypoints for Layer 1 and Layer 2
  assert.ok(bypassEdge.waypoints && bypassEdge.waypoints.length === 2, "Must create 2 dummy waypoints for span=3");

  // The path must contain 3 Bezier segments (3 " C " occurrences)
  const bezierSegments = bypassEdge.path.split(" C ").length - 1;
  assert.equal(bezierSegments, 3, "Spline must consist of 3 chained cubic Bezier segments");

  // Waypoints must progress horizontally between source and target
  assert.ok(bypassEdge.sourcePoint.x < bypassEdge.waypoints[0].x);
  assert.ok(bypassEdge.waypoints[0].x < bypassEdge.waypoints[1].x);
  assert.ok(bypassEdge.waypoints[1].x < bypassEdge.targetPoint.x);
});

