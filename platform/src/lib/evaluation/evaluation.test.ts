import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EvaluationRunner,
  CodeGrader,
  type EvaluationCase,
  type EvaluationTrial,
} from "./index";
import type { ModelAdapter, ModelRequest, ModelResponse } from "../adapters";

class EvaluationTestAdapter implements ModelAdapter {
  readonly id = "evaluation-test-adapter";
  readonly provider = "anthropic" as const;
  readonly defaultModel = "evaluation-test-model";

  isConfigured(): boolean {
    return true;
  }

  async execute(_request: ModelRequest): Promise<ModelResponse> {
    return {
      content: "A governed system architecture.",
      model: "provider-confirmed-model",
      latencyMs: 0,
      tokensUsed: { input: 1, output: 1, total: 2 },
    };
  }
}

test("CodeGrader checks expected props and flags forbidden props", async () => {
  const grader = new CodeGrader();

  const evalCase: EvaluationCase = {
    id: "case_01",
    skillId: "software_architect",
    skillVersion: "1.0.0",
    category: "happy_path",
    input: "Design a rate limiter",
    expectedProps: ["token bucket", "redis"],
    forbiddenProps: ["unbounded memory"],
    grader: "code",
  };

  const passingTrial: EvaluationTrial = {
    id: "trial_01",
    caseId: "case_01",
    skillVersion: "1.0.0",
    model: "test-model",
    configuration: {},
    toolCalls: [],
    output: "We recommend a token bucket algorithm stored in redis.",
    durationMs: 120,
    tokensUsed: 45,
    timestamp: new Date().toISOString(),
  };

  const passVerdict = await grader.grade(evalCase, passingTrial);
  assert.equal(passVerdict.verdict, "pass");
  assert.equal(passVerdict.score, 100);

  const violatingTrial: EvaluationTrial = {
    ...passingTrial,
    id: "trial_02",
    output: "We recommend a token bucket in redis with unbounded memory growth.",
  };

  const failVerdict = await grader.grade(evalCase, violatingTrial);
  assert.equal(failVerdict.verdict, "fail");
  assert.equal(failVerdict.score, 0);
  assert.ok(failVerdict.rationale.includes("forbidden"));
});

test("EvaluationRunner computes pass^k and pass@k asymmetry correctly", async () => {
  const cases: EvaluationCase[] = [
    {
      id: "case_happy",
      skillId: "software_architect",
      skillVersion: "1.0.0",
      category: "happy_path",
      input: "Design architecture",
      expectedProps: ["system"],
      grader: "code",
    },
  ];

  const runner = new EvaluationRunner({
    kValue: 3,
    modelAdapter: new EvaluationTestAdapter(),
    modelName: "evaluation-test-model",
  });

  const run = await runner.runEvaluation(cases);

  assert.equal(run.status, "complete");
  assert.equal(run.kValue, 3);
  assert.equal(run.totalCases, 1);
  assert.equal(run.trials.length, 3); // exactly k trials
  assert.ok(run.passToTheK >= 0 && run.passToTheK <= 1.0);
  assert.ok(run.passAtK >= 0 && run.passAtK <= 1.0);
  assert.ok(run.passToTheK <= run.passAtK, "pass^k must be <= pass@k");
  assert.ok(run.trials.every((trial) => trial.model === "provider-confirmed-model"), "receipts must use the provider-returned model id");
});
