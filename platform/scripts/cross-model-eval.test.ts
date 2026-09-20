import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  extractScenarioPrompts,
  evaluateSkillCrossModel,
  runCrossModelEvaluation,
} from "./cross-model-eval";

test("Cross-Model Eval - extractScenarioPrompts parses prompts from validation record", () => {
  const sampleValidationRecord = `
test_1_simple:
  prompt: "Design a high-throughput payment transaction pipeline."
  result: PASS

test_2_ambiguous:
  prompt: "We are considering migrating our monolithic backend."
  result: PASS

test_3_edge_case:
  prompt: "Design an ultra-low-latency order matching engine."
  result: PASS
  `;

  const prompts = extractScenarioPrompts(sampleValidationRecord, "backend_specialist", "Backend Engineering");
  assert.equal(prompts.length, 3);
  assert.equal(prompts[0].prompt, "Design a high-throughput payment transaction pipeline.");
  assert.equal(prompts[1].prompt, "We are considering migrating our monolithic backend.");
  assert.equal(prompts[2].prompt, "Design an ultra-low-latency order matching engine.");
});

test("Cross-Model Eval - unavailable providers produce no synthetic evidence", async () => {
  const targetFile = path.resolve(__dirname, "../../registry/tier-0/software-architect-v1.0.3.md");
  const report = await evaluateSkillCrossModel(targetFile, { targetProviders: ["not-configured"] });

  assert.equal(report.skillName, "software_architect");
  assert.equal(report.tier, 0);
  assert.equal(report.scenarioResults.length, 3);
  assert.equal(report.overallAgreementScore, 0);
  assert.equal(report.overallVerdict, "FAIL");
  assert.ok(report.scenarioResults.every((scenario) => scenario.modelResults.every((result) => result.content === "" && Boolean(result.error))));
});

test("Cross-Model Eval - runCrossModelEvaluation discovers Tier 0 skills without fabricating provider results", async () => {
  const reports = await runCrossModelEvaluation({
    tier: 0,
    targetProviders: ["not-configured"],
  });

  assert.ok(reports.length >= 2, `Expected at least 2 tier-0 skills, found ${reports.length}`);
  for (const r of reports) {
    assert.equal(r.tier, 0);
    assert.equal(r.scenarioResults.length, 3);
    assert.equal(r.overallVerdict, "FAIL");
  }
});
