import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDefaultEvaluationCases,
  EvaluationServiceError,
  validateEvaluationCases,
  type EvaluationSkillSummary,
} from "./service";

const skill: EvaluationSkillSummary = {
  id: "skill-1",
  skillName: "software_architect",
  displayName: "Software Architect",
  version: "1.0.0",
  domain: "Software Architecture",
  tier: 0,
};

test("default evaluation cases target the exact active skill version", () => {
  const cases = buildDefaultEvaluationCases(skill);
  assert.equal(cases.length, 3);
  assert.ok(cases.every((evaluationCase) => evaluationCase.skillId === skill.skillName));
  assert.ok(cases.every((evaluationCase) => evaluationCase.skillVersion === skill.version));
  assert.ok(cases.some((evaluationCase) => evaluationCase.category === "adversarial"));
});

test("evaluation case validation rejects cross-version, duplicate, and human-only cases", () => {
  const [validCase] = buildDefaultEvaluationCases(skill);
  assert.doesNotThrow(() => validateEvaluationCases([validCase], skill));

  assert.throws(
    () => validateEvaluationCases([{ ...validCase, skillVersion: "0.9.0" }], skill),
    (error: unknown) => error instanceof EvaluationServiceError && error.code === "INVALID_PARAMS",
  );
  assert.throws(
    () => validateEvaluationCases([validCase, validCase], skill),
    (error: unknown) => error instanceof EvaluationServiceError && error.code === "INVALID_PARAMS",
  );
  assert.throws(
    () => validateEvaluationCases([{ ...validCase, grader: "human" }], skill),
    (error: unknown) => error instanceof EvaluationServiceError && error.code === "INVALID_PARAMS",
  );
});

test("evaluation case validation bounds prompt size and case count", () => {
  const [validCase] = buildDefaultEvaluationCases(skill);
  assert.throws(
    () => validateEvaluationCases([{ ...validCase, input: "x".repeat(10_001) }], skill),
    (error: unknown) => error instanceof EvaluationServiceError && error.code === "INVALID_PARAMS",
  );
  assert.throws(
    () => validateEvaluationCases(Array.from({ length: 21 }, (_, index) => ({ ...validCase, id: `case-${index}` })), skill),
    (error: unknown) => error instanceof EvaluationServiceError && error.code === "INVALID_PARAMS",
  );
});
