import assert from "node:assert/strict";
import { test } from "node:test";
import { buildWorkflowDag, WorkflowDesignSchema } from "./workflow-designer";

test("buildWorkflowDag generates a valid topological layout for linear stages", () => {
  const stages = [
    { skillName: "security-audit", purpose: "Scan PR for vulnerabilities" },
    { skillName: "code-review", purpose: "Review architectural design" },
    { skillName: "deployment-check", purpose: "Verify deploy safety" },
  ];

  const { normalizedStages, layout } = buildWorkflowDag(stages);

  assert.equal(normalizedStages.length, 3);
  assert.equal(normalizedStages[0].id, "stage_1");
  assert.deepEqual(normalizedStages[0].dependsOn, []);
  assert.equal(normalizedStages[1].id, "stage_2");
  assert.deepEqual(normalizedStages[1].dependsOn, ["stage_1"]);
  assert.equal(normalizedStages[2].id, "stage_3");
  assert.deepEqual(normalizedStages[2].dependsOn, ["stage_2"]);

  assert.equal(layout.hasCycle, false);
  // Nodes: trigger + 3 stages + outcome = 5 nodes
  assert.equal(layout.nodes.length, 5);
  // Edges: trigger->stage_1, stage_1->stage_2, stage_2->stage_3, stage_3->outcome = 4 edges
  assert.equal(layout.edges.length, 4);

  // Monotonic layer progression
  const trigger = layout.nodes.find((n) => n.id === "trigger")!;
  const s1 = layout.nodes.find((n) => n.id === "stage_1")!;
  const s2 = layout.nodes.find((n) => n.id === "stage_2")!;
  const s3 = layout.nodes.find((n) => n.id === "stage_3")!;
  const outcome = layout.nodes.find((n) => n.id === "outcome")!;

  assert.ok(trigger.layer < s1.layer);
  assert.ok(s1.layer < s2.layer);
  assert.ok(s2.layer < s3.layer);
  assert.ok(s3.layer < outcome.layer);
  assert.ok(trigger.x < s1.x);
  assert.ok(s1.x < s2.x);
  assert.ok(s2.x < s3.x);
  assert.ok(s3.x < outcome.x);
});

test("buildWorkflowDag generates valid concurrent fan-out and fan-in DAG", () => {
  // trigger -> [sec, perf] concurrently -> synthesis -> outcome
  const stages = [
    { id: "sec", skillName: "security-audit", purpose: "Audit security", dependsOn: [] },
    { id: "perf", skillName: "perf-audit", purpose: "Audit performance", dependsOn: [] },
    { id: "synth", skillName: "synthesis", purpose: "Synthesize findings", dependsOn: ["sec", "perf"] },
  ];

  const { normalizedStages, layout } = buildWorkflowDag(stages);

  assert.equal(normalizedStages.length, 3);
  assert.equal(layout.hasCycle, false);

  const secNode = layout.nodes.find((n) => n.id === "sec")!;
  const perfNode = layout.nodes.find((n) => n.id === "perf")!;
  const synthNode = layout.nodes.find((n) => n.id === "synth")!;

  // Both initial stages in layer 1
  assert.equal(secNode.layer, 1);
  assert.equal(perfNode.layer, 1);
  // Synthesis in layer 2
  assert.equal(synthNode.layer, 2);

  // Both sec and perf have edges from trigger
  assert.ok(layout.edges.some((e) => e.from === "trigger" && e.to === "sec"));
  assert.ok(layout.edges.some((e) => e.from === "trigger" && e.to === "perf"));

  // Both sec and perf connect to synth
  assert.ok(layout.edges.some((e) => e.from === "sec" && e.to === "synth"));
  assert.ok(layout.edges.some((e) => e.from === "perf" && e.to === "synth"));

  // Synth connects to outcome
  assert.ok(layout.edges.some((e) => e.from === "synth" && e.to === "outcome"));
});

test("buildWorkflowDag detects and rejects cyclic dependencies", () => {
  const stages = [
    { id: "a", skillName: "security-audit", purpose: "A", dependsOn: ["b"] },
    { id: "b", skillName: "code-review", purpose: "B", dependsOn: ["a"] },
  ];

  assert.throws(
    () => buildWorkflowDag(stages),
    /cyclic dependencies|cycle detected/i,
  );
});

test("buildWorkflowDag detects and rejects self-dependency", () => {
  const stages = [
    { id: "a", skillName: "security-audit", purpose: "A", dependsOn: ["a"] },
  ];

  assert.throws(
    () => buildWorkflowDag(stages),
    /cannot depend on itself/i,
  );
});

test("buildWorkflowDag detects and rejects unknown dependency reference", () => {
  const stages = [
    { id: "a", skillName: "security-audit", purpose: "A", dependsOn: ["non_existent_stage"] },
  ];

  assert.throws(
    () => buildWorkflowDag(stages),
    /references unknown dependency/i,
  );
});

test("WorkflowDesignSchema validates structured input with dependencies", () => {
  const input = {
    rationale: "Valid PR verification workflow with concurrent checks",
    requiresApproval: true,
    stages: [
      { id: "s1", skillName: "security-audit", purpose: "Analyze security", dependsOn: [] },
      { id: "s2", skillName: "code-review", purpose: "Analyze code", dependsOn: ["s1"] },
    ],
    limitations: ["No guarantee on 0-days"],
  };

  const parsed = WorkflowDesignSchema.parse(input);
  assert.equal(parsed.stages.length, 2);
  assert.equal(parsed.stages[1].dependsOn?.[0], "s1");
});
