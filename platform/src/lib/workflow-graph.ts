export const MAX_WORKFLOW_GRAPH_STAGES = 10;
export const MAX_PARALLEL_WORKFLOW_STAGES = 4;
export const MAX_WORKFLOW_STAGE_CONTEXT_CHARS = 12_000;
export const MAX_WORKFLOW_RUN_INPUT_BYTES = 10_000;
const WORKFLOW_CONTEXT_TRUNCATION_NOTICE = `\n\n[Earlier workflow context truncated to the ${MAX_WORKFLOW_STAGE_CONTEXT_CHARS.toLocaleString("en-US")}-character stage limit.]\n\n`;

export type WorkflowTopology = "linear" | "concurrent" | "dag" | "conditional";

export interface WorkflowInputCondition {
  path: string;
  operator: "equals" | "not_equals";
  value: string;
}

export interface WorkflowGraphStage {
  id: string;
  skillName: string;
  purpose: string;
  dependsOn: string[];
  dependencyPolicy: "all" | "any";
  condition?: WorkflowInputCondition;
}

export interface WorkflowGraph {
  version: 1;
  topology: WorkflowTopology;
  stages: WorkflowGraphStage[];
}

export type WorkflowGraphStageOutcome<T> =
  | { kind: "executed"; value: T }
  | { kind: "blocked"; orderId: string }
  | { kind: "control_unavailable" };

export interface WorkflowGraphStageRun<T> {
  stage: WorkflowGraphStage;
  status: "succeeded" | "skipped" | "blocked" | "control_unavailable";
  value?: T;
  reason?: string;
}

export interface WorkflowGraphExecutionSummary<T> {
  stages: WorkflowGraphStageRun<T>[];
  cumulativeTokens: number;
  finalContext: string;
  stopped?: { kind: "blocked"; orderId: string; stageId: string } | { kind: "control_unavailable"; stageId: string };
}

export interface WorkflowGraphStageInput {
  id?: string;
  skillName: string;
  purpose: string;
  dependsOn?: string[];
  dependencyPolicy?: "all" | "any";
  condition?: WorkflowInputCondition;
}

export class WorkflowGraphValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkflowGraphValidationError";
  }
}

export class WorkflowRunInputValidationError extends Error {
  constructor(message: string, readonly code: "invalid_json" | "invalid_object" | "too_large") {
    super(message);
    this.name = "WorkflowRunInputValidationError";
  }
}

/** Validate the bounded JSON object passed to a workflow run. */
export function normalizeWorkflowRunInput(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new WorkflowRunInputValidationError("Workflow run input must be a JSON object.", "invalid_object");
  }
  let serialized: string;
  try {
    const encodedValue = JSON.stringify(value);
    if (typeof encodedValue !== "string") throw new Error("input is not serializable");
    serialized = encodedValue;
  } catch {
    throw new WorkflowRunInputValidationError("Workflow run input must be a JSON-serializable object.", "invalid_json");
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_WORKFLOW_RUN_INPUT_BYTES) {
    throw new WorkflowRunInputValidationError(
      `Workflow run input exceeds the ${MAX_WORKFLOW_RUN_INPUT_BYTES.toLocaleString("en-US")}-byte limit.`,
      "too_large",
    );
  }
  return value as Record<string, unknown>;
}

/** Parse and validate persisted run input; invalid stored values must fail closed. */
export function parseWorkflowRunInput(serializedInput: string | null | undefined): Record<string, unknown> {
  let value: unknown;
  try {
    value = serializedInput ? JSON.parse(serializedInput) as unknown : {};
  } catch {
    throw new WorkflowRunInputValidationError("Workflow run input must contain valid JSON.", "invalid_json");
  }
  return normalizeWorkflowRunInput(value);
}

const STAGE_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
const SKILL_NAME_PATTERN = /^[A-Za-z0-9_.-]{2,128}$/;
const INPUT_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const BLOCKED_INPUT_PATH_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);
const MAX_CONDITION_VALUE_LENGTH = 256;

function defaultDependencies(
  stageIndex: number,
  stageIds: string[],
  topology: WorkflowTopology,
): string[] {
  if (topology === "concurrent" || stageIndex === 0) return [];
  return [stageIds[stageIndex - 1]];
}

function normalizeCondition(condition: WorkflowInputCondition | undefined, stageId: string): WorkflowInputCondition | undefined {
  if (!condition) return undefined;
  if (typeof condition !== "object" || Array.isArray(condition) || typeof condition.path !== "string") {
    throw new WorkflowGraphValidationError(`Stage "${stageId}" has an invalid input condition.`);
  }
  const pathSegments = condition.path.split(".");
  if (
    pathSegments.length === 0 ||
    pathSegments.some((segment) =>
      !INPUT_PATH_SEGMENT_PATTERN.test(segment) || BLOCKED_INPUT_PATH_SEGMENTS.has(segment.toLowerCase())
    )
  ) {
    throw new WorkflowGraphValidationError(`Stage "${stageId}" has an invalid input condition path.`);
  }
  if (condition.operator !== "equals" && condition.operator !== "not_equals") {
    throw new WorkflowGraphValidationError(`Stage "${stageId}" has an unsupported input condition operator.`);
  }
  if (typeof condition.value !== "string" || condition.value.length < 1 || condition.value.length > MAX_CONDITION_VALUE_LENGTH) {
    throw new WorkflowGraphValidationError(`Stage "${stageId}" condition values must contain between 1 and ${MAX_CONDITION_VALUE_LENGTH} characters.`);
  }
  return { path: condition.path, operator: condition.operator, value: condition.value };
}

/** Normalize and validate persisted workflow stages before saving or executing them. */
export function normalizeWorkflowGraph(
  stages: WorkflowGraphStageInput[],
  topology: WorkflowTopology,
): WorkflowGraph {
  if (topology !== "linear" && topology !== "concurrent" && topology !== "dag" && topology !== "conditional") {
    throw new WorkflowGraphValidationError("Workflow topology is unsupported.");
  }
  if (!Array.isArray(stages) || stages.length < 1 || stages.length > MAX_WORKFLOW_GRAPH_STAGES) {
    throw new WorkflowGraphValidationError(`A workflow must contain between 1 and ${MAX_WORKFLOW_GRAPH_STAGES} stages.`);
  }
  if (stages.some((stage) => typeof stage !== "object" || stage === null || Array.isArray(stage))) {
    throw new WorkflowGraphValidationError("Every workflow stage must be an object.");
  }

  const stageIds = stages.map((stage, index) => {
    if (stage.id !== undefined && (typeof stage.id !== "string" || stage.id.trim().length === 0)) {
      throw new WorkflowGraphValidationError(`Stage ${index + 1} has an invalid ID.`);
    }
    return stage.id?.trim() || `stage_${index + 1}`;
  });
  if (stageIds.some((id) => !STAGE_ID_PATTERN.test(id))) {
    throw new WorkflowGraphValidationError("Stage IDs may contain only letters, numbers, hyphens, and underscores (up to 40 characters).");
  }
  if (new Set(stageIds).size !== stageIds.length) {
    throw new WorkflowGraphValidationError("Workflow stage IDs must be unique.");
  }

  const normalizedStages = stages.map((stage, index): WorkflowGraphStage => {
    const id = stageIds[index];
    if (typeof stage.skillName !== "string" || typeof stage.purpose !== "string") {
      throw new WorkflowGraphValidationError(`Stage "${id}" must include a skill name and purpose.`);
    }
    const skillName = stage.skillName.trim();
    if (!SKILL_NAME_PATTERN.test(skillName)) {
      throw new WorkflowGraphValidationError(`Stage "${id}" has an invalid skill name.`);
    }
    const purpose = stage.purpose.trim();
    if (!purpose || purpose.length > 500) {
      throw new WorkflowGraphValidationError(`Stage "${id}" purpose must contain between 1 and 500 characters.`);
    }

    if (stage.dependsOn !== undefined && (!Array.isArray(stage.dependsOn) || stage.dependsOn.some((dependencyId) => typeof dependencyId !== "string"))) {
      throw new WorkflowGraphValidationError(`Stage "${id}" has an invalid dependency list.`);
    }
    const dependsOn = topology === "linear"
      ? defaultDependencies(index, stageIds, "linear")
      : topology === "concurrent"
        ? []
        : stage.dependsOn?.map((dependencyId) => dependencyId.trim()) ?? defaultDependencies(index, stageIds, topology);
    if (new Set(dependsOn).size !== dependsOn.length) {
      throw new WorkflowGraphValidationError(`Stage "${id}" lists the same dependency more than once.`);
    }
    for (const dependencyId of dependsOn) {
      if (dependencyId === id) {
        throw new WorkflowGraphValidationError(`Stage "${id}" cannot depend on itself.`);
      }
      if (!stageIds.includes(dependencyId)) {
        throw new WorkflowGraphValidationError(`Stage "${id}" references unknown dependency "${dependencyId}".`);
      }
    }

    const dependencyPolicy = stage.dependencyPolicy ?? "all";
    if (dependencyPolicy !== "all" && dependencyPolicy !== "any") {
      throw new WorkflowGraphValidationError(`Stage "${id}" has an invalid dependency policy.`);
    }
    if (dependencyPolicy === "any" && dependsOn.length < 2) {
      throw new WorkflowGraphValidationError(`Stage "${id}" can use "any" dependency policy only with at least two dependencies.`);
    }

    return {
      id,
      skillName,
      purpose,
      dependsOn,
      dependencyPolicy,
      condition: normalizeCondition(stage.condition, id),
    };
  });

  if (topology === "conditional" && !normalizedStages.some((stage) => stage.condition)) {
    throw new WorkflowGraphValidationError("Conditional workflows need an input condition on at least one stage.");
  }
  if (topology !== "conditional" && normalizedStages.some((stage) => stage.condition)) {
    throw new WorkflowGraphValidationError("Input conditions are supported only in conditional workflows.");
  }

  const graph: WorkflowGraph = { version: 1, topology, stages: normalizedStages };
  getWorkflowGraphLevels(graph);
  return graph;
}

/** Return stable topological execution levels; peers in each level may run concurrently. */
export function getWorkflowGraphLevels(graph: WorkflowGraph): WorkflowGraphStage[][] {
  const completed = new Set<string>();
  const remaining = new Set(graph.stages.map((stage) => stage.id));
  const levels: WorkflowGraphStage[][] = [];

  while (remaining.size > 0) {
    const level = graph.stages.filter((stage) =>
      remaining.has(stage.id) && stage.dependsOn.every((dependencyId) => completed.has(dependencyId))
    );
    if (level.length === 0) {
      const cycleIds = [...remaining].join(", ");
      throw new WorkflowGraphValidationError(`Workflow contains cyclic dependencies involving: ${cycleIds}.`);
    }
    levels.push(level);
    for (const stage of level) {
      remaining.delete(stage.id);
      completed.add(stage.id);
    }
  }

  return levels;
}

/** Evaluate a condition against a JSON run input without evaluating code or traversing prototypes. */
export function matchesWorkflowInputCondition(
  condition: WorkflowInputCondition,
  input: Record<string, unknown>,
): boolean {
  let value: unknown = input;
  for (const segment of condition.path.split(".")) {
    if (
      value === null ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      !Object.prototype.hasOwnProperty.call(value, segment)
    ) {
      return false;
    }
    value = (value as Record<string, unknown>)[segment];
  }
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return false;
  const actual = String(value);
  return condition.operator === "equals" ? actual === condition.value : actual !== condition.value;
}

/**
 * Execute a validated graph in stable topological levels. A bounded number of
 * independent stages run at once; all stage promises settle before an error is
 * propagated, so a failed peer cannot leave unobserved work running.
 */
export async function executeWorkflowGraph<T extends { output: string; tokensUsed: number }>(input: {
  graph: WorkflowGraph;
  runInput: Record<string, unknown>;
  initialContext: string;
  executeStage: (
    stage: WorkflowGraphStage,
    stageIndex: number,
    currentContext: string,
    cumulativeTokens: number,
  ) => Promise<WorkflowGraphStageOutcome<T>>;
  onStageSkipped?: (stage: WorkflowGraphStage, reason: string) => Promise<void>;
  maxParallelStages?: number;
}): Promise<WorkflowGraphExecutionSummary<T>> {
  const maxParallelStages = input.maxParallelStages ?? MAX_PARALLEL_WORKFLOW_STAGES;
  if (!Number.isInteger(maxParallelStages) || maxParallelStages < 1 || maxParallelStages > MAX_WORKFLOW_GRAPH_STAGES) {
    throw new RangeError(`maxParallelStages must be between 1 and ${MAX_WORKFLOW_GRAPH_STAGES}.`);
  }

  const stageIndexById = new Map(input.graph.stages.map((stage, index) => [stage.id, index]));
  const stagesById = new Map(input.graph.stages.map((stage) => [stage.id, stage]));
  const stageRunsById = new Map<string, WorkflowGraphStageRun<T>>();
  const stageResultsById = new Map<string, T>();
  let cumulativeTokens = 0;

  for (const level of getWorkflowGraphLevels(input.graph)) {
    const runnable: Array<{ stage: WorkflowGraphStage; currentContext: string; stageIndex: number }> = [];

    for (const stage of level) {
      let skipReason: string | null = null;
      if (stage.condition && !matchesWorkflowInputCondition(stage.condition, input.runInput)) {
        skipReason = `Input condition ${stage.condition.path} ${stage.condition.operator} ${JSON.stringify(stage.condition.value)} did not match.`;
      } else if (stage.dependsOn.length > 0) {
        const dependencyRuns = stage.dependsOn.map((dependencyId) => stageRunsById.get(dependencyId));
        if (dependencyRuns.some((run) => !run)) {
          throw new Error(`Workflow stage "${stage.id}" reached execution before all dependencies settled.`);
        }
        const succeededDependencies = stage.dependsOn.filter((dependencyId) => stageResultsById.has(dependencyId));
        const skippedDependencyCount = stage.dependsOn.length - succeededDependencies.length;
        if (
          (stage.dependencyPolicy === "all" && skippedDependencyCount > 0) ||
          (stage.dependencyPolicy === "any" && succeededDependencies.length === 0)
        ) {
          skipReason = stage.dependencyPolicy === "all"
            ? "One or more required dependencies were skipped."
            : "Every alternative dependency was skipped.";
        }
      }

      if (skipReason) {
        await input.onStageSkipped?.(stage, skipReason);
        stageRunsById.set(stage.id, { stage, status: "skipped", reason: skipReason });
        continue;
      }

      const dependencyOutputs = stage.dependsOn
        .filter((dependencyId) => stageResultsById.has(dependencyId))
        .map((dependencyId) => {
          const dependencyStage = stagesById.get(dependencyId)!;
          return `### ${dependencyStage.skillName} (${dependencyId})\n${stageResultsById.get(dependencyId)!.output}`;
        });
      const currentContext = boundWorkflowStageContext(dependencyOutputs.length > 0
        ? `${input.initialContext}\n\n## Required dependency outputs\n${dependencyOutputs.join("\n\n")}`
        : input.initialContext);

      runnable.push({ stage, stageIndex: stageIndexById.get(stage.id)!, currentContext });
    }

    for (let start = 0; start < runnable.length; start += maxParallelStages) {
      const batch = runnable.slice(start, start + maxParallelStages);
      const settled = await Promise.allSettled(batch.map(({ stage, stageIndex, currentContext }) =>
        input.executeStage(stage, stageIndex, currentContext, cumulativeTokens)
      ));
      const rejected = settled.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (rejected) throw rejected.reason;

      const outcomes = settled.map((result) => (result as PromiseFulfilledResult<WorkflowGraphStageOutcome<T>>).value);
      let blockedOrderId: string | null = null;
      let blockedStageId: string | null = null;
      let controlUnavailable = false;
      let unavailableStageId: string | null = null;
      for (let index = 0; index < batch.length; index++) {
        const stage = batch[index].stage;
        const outcome = outcomes[index];
        if (outcome.kind === "blocked") {
          blockedOrderId ??= outcome.orderId;
          blockedStageId ??= stage.id;
          stageRunsById.set(stage.id, { stage, status: "blocked", reason: "An active emergency control stopped this stage." });
          continue;
        }
        if (outcome.kind === "control_unavailable") {
          controlUnavailable = true;
          unavailableStageId ??= stage.id;
          stageRunsById.set(stage.id, { stage, status: "control_unavailable", reason: "Emergency-control state could not be verified." });
          continue;
        }
        stageResultsById.set(stage.id, outcome.value);
        stageRunsById.set(stage.id, { stage, status: "succeeded", value: outcome.value });
        cumulativeTokens += outcome.value.tokensUsed;
      }

      if (controlUnavailable || blockedOrderId) {
        return {
          stages: input.graph.stages.flatMap((stage) => {
            const run = stageRunsById.get(stage.id);
            return run ? [run] : [];
          }),
          cumulativeTokens,
          finalContext: buildWorkflowGraphFinalContext(input.initialContext, input.graph, stageRunsById),
          stopped: controlUnavailable
            ? { kind: "control_unavailable", stageId: unavailableStageId! }
            : { kind: "blocked", orderId: blockedOrderId!, stageId: blockedStageId! },
        };
      }
    }
  }

  return {
    stages: input.graph.stages.flatMap((stage) => {
      const run = stageRunsById.get(stage.id);
      return run ? [run] : [];
    }),
    cumulativeTokens,
    finalContext: buildWorkflowGraphFinalContext(input.initialContext, input.graph, stageRunsById),
  };
}

function buildWorkflowGraphFinalContext<T extends { output: string }>(
  initialContext: string,
  graph: WorkflowGraph,
  stageRuns: Map<string, WorkflowGraphStageRun<T>>,
): string {
  const stageOutputs = graph.stages
    .map((stage) => stageRuns.get(stage.id))
    .filter((run): run is WorkflowGraphStageRun<T> & { status: "succeeded"; value: T } => run?.status === "succeeded" && run.value !== undefined)
    .map((run) => `### ${run.stage.skillName} (${run.stage.id})\n${run.value.output}`);
  return boundWorkflowStageContext(stageOutputs.length > 0
    ? `${initialContext}\n\n## Completed workflow stages\n${stageOutputs.join("\n\n")}`
    : `${initialContext}\n\nNo workflow stage ran because its input conditions or dependencies did not match.`);
}

export function boundWorkflowStageContext(context: string): string {
  if (context.length <= MAX_WORKFLOW_STAGE_CONTEXT_CHARS) return context;
  const retainedCharacters = MAX_WORKFLOW_STAGE_CONTEXT_CHARS - WORKFLOW_CONTEXT_TRUNCATION_NOTICE.length;
  const prefixCharacters = Math.floor(retainedCharacters / 2);
  const suffixCharacters = retainedCharacters - prefixCharacters;
  return `${context.slice(0, prefixCharacters)}${WORKFLOW_CONTEXT_TRUNCATION_NOTICE}${context.slice(-suffixCharacters)}`;
}

/** Apply the linear or concurrent preset; custom DAG and conditional modes retain the user's edges. */
export function applyWorkflowTopologyPreset<T extends WorkflowGraphStageInput>(
  stages: T[],
  topology: WorkflowTopology,
): T[] {
  return stages.map((stage, index) => ({
    ...stage,
    dependsOn: topology === "linear"
      ? index === 0 ? [] : [stages[index - 1].id?.trim() || `stage_${index}`]
      : topology === "concurrent"
        ? []
        : stage.dependsOn,
    ...(topology === "conditional" ? {} : { condition: undefined }),
    dependencyPolicy: stage.dependencyPolicy === "any" && topology !== "dag" && topology !== "conditional"
      ? "all"
      : stage.dependencyPolicy,
  }));
}
