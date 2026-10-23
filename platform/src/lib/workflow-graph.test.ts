import assert from "node:assert/strict";
import test from "node:test";
import {
  applyWorkflowTopologyPreset,
  executeWorkflowGraph,
  getWorkflowGraphLevels,
  matchesWorkflowInputCondition,
  MAX_PARALLEL_WORKFLOW_STAGES,
  MAX_WORKFLOW_RUN_INPUT_BYTES,
  MAX_WORKFLOW_STAGE_CONTEXT_CHARS,
  normalizeWorkflowGraph,
  normalizeWorkflowRunInput,
  parseWorkflowRunInput,
  WorkflowGraphValidationError,
  type WorkflowGraphStageInput,
  type WorkflowTopology,
} from "./workflow-graph";

const stage = (id: string, dependsOn?: string[]) => ({ id, skillName: `skill_${id}`, purpose: `Execute ${id}`, dependsOn });

test("linear preset persists a sequential dependency chain", () => {
  const graph = normalizeWorkflowGraph([stage("one"), stage("two"), stage("three")], "linear");
  assert.deepEqual(graph.stages.map((item) => item.dependsOn), [[], ["one"], ["two"]]);
  assert.deepEqual(getWorkflowGraphLevels(graph).map((level) => level.map((item) => item.id)), [["one"], ["two"], ["three"]]);
});

test("concurrent preset persists independent stages in one parallel level", () => {
  const graph = normalizeWorkflowGraph([stage("one", ["missing"]), stage("two")], "concurrent");
  assert.deepEqual(graph.stages.map((item) => item.dependsOn), [[], []]);
  assert.deepEqual(getWorkflowGraphLevels(graph).map((level) => level.map((item) => item.id)), [["one", "two"]]);
});

test("custom DAG preserves dependencies and computes a stable fan-out and fan-in plan", () => {
  const graph = normalizeWorkflowGraph([
    stage("root", []),
    stage("security", ["root"]),
    stage("quality", ["root"]),
    { ...stage("synthesis", ["security", "quality"]), dependencyPolicy: "all" },
  ], "dag");
  assert.deepEqual(getWorkflowGraphLevels(graph).map((level) => level.map((item) => item.id)), [
    ["root"],
    ["security", "quality"],
    ["synthesis"],
  ]);
});

test("conditional workflows require a predicate and compare only explicit run-input scalars", () => {
  assert.throws(
    () => normalizeWorkflowGraph([stage("one")], "conditional"),
    /need an input condition/i,
  );
  const condition = { path: "route.level", operator: "equals" as const, value: "high" };
  const graph = normalizeWorkflowGraph([
    { ...stage("high"), condition },
    { ...stage("low"), condition: { ...condition, operator: "not_equals", value: "high" } },
  ], "conditional");
  assert.equal(matchesWorkflowInputCondition(graph.stages[0].condition!, { route: { level: "high" } }), true);
  assert.equal(matchesWorkflowInputCondition(graph.stages[1].condition!, { route: { level: "high" } }), false);
  assert.equal(matchesWorkflowInputCondition(graph.stages[0].condition!, { route: { level: "low" } }), false);
  assert.equal(matchesWorkflowInputCondition(graph.stages[1].condition!, { route: { level: "low" } }), true);
  assert.equal(matchesWorkflowInputCondition(graph.stages[1].condition!, {}), false);
  assert.equal(matchesWorkflowInputCondition(graph.stages[0].condition!, { route: { level: { nested: "high" } } }), false);
});

test("input conditions reject prototype traversal and are not allowed in other topologies", () => {
  assert.throws(
    () => normalizeWorkflowGraph([
      { ...stage("one"), condition: { path: "__proto__.polluted", operator: "equals", value: "true" } },
    ], "conditional"),
    /invalid input condition path/i,
  );
  assert.throws(
    () => normalizeWorkflowGraph([
      { ...stage("one"), condition: { path: "route", operator: "equals", value: "yes" } },
    ], "linear"),
    /only in conditional workflows/i,
  );
  assert.throws(
    () => normalizeWorkflowGraph([
      { ...stage("one"), condition: { path: "route", operator: "equals", value: "" } },
    ], "conditional"),
    /condition values must contain/i,
  );
});

test("graph validation rejects duplicate IDs, missing dependencies, cycles, and invalid any-join policies", () => {
  assert.throws(() => normalizeWorkflowGraph([stage("same"), stage("same")], "dag"), /unique/i);
  assert.throws(() => normalizeWorkflowGraph([stage("one", ["missing"])], "dag"), /unknown dependency/i);
  assert.throws(() => normalizeWorkflowGraph([stage("one", ["two"]), stage("two", ["one"])], "dag"), /cyclic dependencies/i);
  assert.throws(() => normalizeWorkflowGraph([{ ...stage("one"), dependencyPolicy: "any" }], "dag"), WorkflowGraphValidationError);
});

test("graph normalization rejects runtime type drift at the trust boundary", () => {
  assert.throws(
    () => normalizeWorkflowGraph([stage("one")] as unknown as WorkflowGraphStageInput[], "automatic" as WorkflowTopology),
    /topology is unsupported/i,
  );
  assert.throws(
    () => normalizeWorkflowGraph([null] as unknown as WorkflowGraphStageInput[], "dag"),
    /stage must be an object/i,
  );
  assert.throws(
    () => normalizeWorkflowGraph([{ ...stage("one"), dependsOn: "root" }] as unknown as WorkflowGraphStageInput[], "dag"),
    /invalid dependency list/i,
  );
});

test("topology preset switching preserves custom graph edges and conditions only for conditional mode", () => {
  const input = [
    { ...stage("one"), condition: { path: "route", operator: "equals" as const, value: "yes" } },
    { ...stage("two", ["one"]), condition: { path: "route", operator: "equals" as const, value: "no" } },
  ];
  const concurrent = applyWorkflowTopologyPreset(input, "concurrent");
  assert.deepEqual(concurrent.map((item) => item.dependsOn), [[], []]);
  assert.deepEqual(concurrent.map((item) => item.condition), [undefined, undefined]);
  const conditional = applyWorkflowTopologyPreset(input, "conditional");
  assert.deepEqual(conditional.map((item) => item.dependsOn), [undefined, ["one"]]);
  assert.deepEqual(conditional.map((item) => item.condition?.path), ["route", "route"]);
});

test("graph executor runs independent stages concurrently, then waits for a fan-in stage", async () => {
  const graph = normalizeWorkflowGraph([
    stage("root", []),
    stage("security", ["root"]),
    stage("quality", ["root"]),
    { ...stage("synthesis", ["security", "quality"]), dependencyPolicy: "all" },
  ], "dag");
  let activeStages = 0;
  let maxActiveStages = 0;
  const summary = await executeWorkflowGraph({
    graph,
    runInput: {},
    initialContext: "Request context",
    executeStage: async (currentStage, _stageIndex, currentContext, _cumulativeTokens) => {
      activeStages += 1;
      maxActiveStages = Math.max(maxActiveStages, activeStages);
      await new Promise((resolve) => setTimeout(resolve, 5));
      activeStages -= 1;
      return {
        kind: "executed" as const,
        value: {
          output: `${currentStage.id} saw ${currentContext}`,
          tokensUsed: 3,
        },
      };
    },
  });

  assert.equal(maxActiveStages, 2);
  assert.equal(summary.cumulativeTokens, 12);
  assert.deepEqual(summary.stages.map((run) => run.status), ["succeeded", "succeeded", "succeeded", "succeeded"]);
  assert.match(summary.stages[3].value?.output ?? "", /security/);
  assert.match(summary.stages[3].value?.output ?? "", /quality/);
  assert.match(summary.finalContext, /synthesis/);
});

test("conditional execution skips unmatched paths and joins whichever branch ran", async () => {
  const condition = { path: "route.level", operator: "equals" as const, value: "high" };
  const graph = normalizeWorkflowGraph([
    { ...stage("high", []), condition },
    { ...stage("low", []), condition: { ...condition, operator: "not_equals", value: "high" } },
    { ...stage("join", ["high", "low"]), dependencyPolicy: "any" },
  ], "conditional");
  const skippedIds: string[] = [];
  const executedIds: string[] = [];
  const summary = await executeWorkflowGraph({
    graph,
    runInput: { route: { level: "high" } },
    initialContext: "Manual trigger",
    executeStage: async (currentStage, _stageIndex, currentContext) => {
      executedIds.push(currentStage.id);
      return {
        kind: "executed" as const,
        value: { output: `${currentStage.id} received ${currentContext}`, tokensUsed: 5 },
      };
    },
    onStageSkipped: async (currentStage) => { skippedIds.push(currentStage.id); },
  });

  assert.deepEqual(executedIds, ["high", "join"]);
  assert.deepEqual(skippedIds, ["low"]);
  assert.deepEqual(summary.stages.map((run) => [run.stage.id, run.status]), [
    ["high", "succeeded"],
    ["low", "skipped"],
    ["join", "succeeded"],
  ]);
  assert.match(summary.stages[2].value?.output ?? "", /high/);
  assert.doesNotMatch(summary.stages[2].value?.output ?? "", /low/);
});

test("graph executor stops before later levels after an emergency-control block", async () => {
  const graph = normalizeWorkflowGraph([stage("first"), stage("second")], "linear");
  const executedIds: string[] = [];
  const summary = await executeWorkflowGraph({
    graph,
    runInput: {},
    initialContext: "Request context",
    executeStage: async (currentStage) => {
      executedIds.push(currentStage.id);
      return { kind: "blocked" as const, orderId: "order-1" };
    },
  });

  assert.deepEqual(executedIds, ["first"]);
  assert.deepEqual(summary.stopped, { kind: "blocked", orderId: "order-1", stageId: "first" });
  assert.equal(summary.stages[0].status, "blocked");
});

test("graph executor fails closed when emergency-control state is unavailable", async () => {
  const graph = normalizeWorkflowGraph([stage("first"), stage("second")], "linear");
  const executedIds: string[] = [];
  const summary = await executeWorkflowGraph({
    graph,
    runInput: {},
    initialContext: "Request context",
    executeStage: async (currentStage) => {
      executedIds.push(currentStage.id);
      return { kind: "control_unavailable" as const };
    },
  });

  assert.deepEqual(executedIds, ["first"]);
  assert.deepEqual(summary.stopped, { kind: "control_unavailable", stageId: "first" });
  assert.equal(summary.stages[0].status, "control_unavailable");
});

test("concurrent graph execution respects the four-stage fan-out cap", async () => {
  const graph = normalizeWorkflowGraph(
    Array.from({ length: 10 }, (_unused, index) => stage(`parallel-${index + 1}`)),
    "concurrent",
  );
  let activeStages = 0;
  let peakStages = 0;
  const summary = await executeWorkflowGraph({
    graph,
    runInput: {},
    initialContext: "Request context",
    executeStage: async (currentStage) => {
      activeStages += 1;
      peakStages = Math.max(peakStages, activeStages);
      await new Promise((resolve) => setTimeout(resolve, 5));
      activeStages -= 1;
      return { kind: "executed" as const, value: { output: currentStage.id, tokensUsed: 1 } };
    },
  });

  assert.equal(peakStages, MAX_PARALLEL_WORKFLOW_STAGES);
  assert.equal(summary.stages.length, 10);
  assert.equal(summary.cumulativeTokens, 10);
});

test("stage and final contexts remain within the configured context budget", async () => {
  const graph = normalizeWorkflowGraph([stage("first"), stage("second")], "linear");
  let stageContextLength = 0;
  const summary = await executeWorkflowGraph({
    graph,
    runInput: {},
    initialContext: "request".repeat(MAX_WORKFLOW_STAGE_CONTEXT_CHARS),
    executeStage: async (_currentStage, _stageIndex, currentContext) => {
      stageContextLength = Math.max(stageContextLength, currentContext.length);
      return { kind: "executed" as const, value: { output: "stage-output".repeat(2_000), tokensUsed: 1 } };
    },
  });

  assert.ok(stageContextLength <= MAX_WORKFLOW_STAGE_CONTEXT_CHARS);
  assert.ok(summary.finalContext.length <= MAX_WORKFLOW_STAGE_CONTEXT_CHARS);
});

test("workflow run input accepts only bounded JSON objects by UTF-8 byte size", () => {
  assert.deepEqual(parseWorkflowRunInput(null), {});
  assert.deepEqual(parseWorkflowRunInput('{"city":"Nairobi"}'), { city: "Nairobi" });
  assert.throws(() => parseWorkflowRunInput("{"), /valid JSON/);
  assert.throws(() => parseWorkflowRunInput("null"), /must be a JSON object/);
  assert.throws(() => normalizeWorkflowRunInput(["not", "an", "object"]), /must be a JSON object/);
  const inputAtByteLimit = { value: "x".repeat(MAX_WORKFLOW_RUN_INPUT_BYTES - new TextEncoder().encode('{"value":""}').byteLength) };
  assert.equal(new TextEncoder().encode(JSON.stringify(inputAtByteLimit)).byteLength, MAX_WORKFLOW_RUN_INPUT_BYTES);
  assert.equal(normalizeWorkflowRunInput(inputAtByteLimit), inputAtByteLimit);
  assert.throws(
    () => normalizeWorkflowRunInput({ value: "😀".repeat(MAX_WORKFLOW_RUN_INPUT_BYTES / 4) }),
    /exceeds the 10,000-byte limit/,
  );
});
