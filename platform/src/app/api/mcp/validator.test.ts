import assert from "node:assert/strict";
import test from "node:test";
import { validateSdsArtifact } from "./route";

function artifact(sectionBody: string): string {
  return [
    "---",
    "name: filler_skill",
    "version: 1.0.0",
    "---",
    ...Array.from({ length: 12 }, (_, index) => `## Component ${index + 2}: Section ${index + 2}\n${sectionBody}`),
  ].join("\n");
}

test("rejects repeated filler across SDS components", () => {
  const result = validateSdsArtifact(artifact("This generic guidance applies to every situation and should be followed carefully with appropriate review and mitigation."));

  assert.equal(result.structuralValid, true);
  assert.equal(result.valid, false);
  assert.match(result.issues.join(" "), /Repeated component content/);
});

test("accepts varied substantive component text", () => {
  const sections = [
    "Identity describes the specialist's professional scope, confidence calibration, and escalation boundary.",
    "Knowledge taxonomy separates current stable legacy deprecated and experimental concepts by domain.",
    "Capability boundaries define included requests, excluded requests, routing rules, and refusal conditions.",
    "Decision engine evaluates ethics completeness constraints failure modes output quality confidence and delivery.",
    "Constraint matrix weighs security privacy cost accessibility performance reversibility and regulatory exposure.",
    "Failure mode library documents detection signals, prevention controls, recovery steps, and real-world impact.",
    "Quality gates require evidence, testable assumptions, reproducible checks, and explicit acceptance thresholds.",
    "Output templates specify architecture reviews, implementation plans, debugging reports, and teaching responses.",
    "Ethical constraints prohibit manipulation, concealment, unsafe escalation, and unauthorized disclosure.",
    "Safety layer limits data access, blast radius, irreversible actions, and downstream operational harm; must refuse unsafe requests.",
    "Collaboration contract defines typed inputs, outputs, upstream dependencies, handoffs, and portability.",
    "Validation record names test scenarios, model versions, evidence receipts, failures, and review dates.",
  ];
  const content = ["---", "name: varied_skill", "version: 1.0.0", "---", ...sections.map((section, index) => `## Component ${index + 2}: Section ${index + 2}\n${section}`)].join("\n");
  const result = validateSdsArtifact(content);

  assert.equal(result.structuralValid, true);
  assert.equal(result.valid, true);
  assert.doesNotMatch(result.issues.join(" "), /Repeated component content|Low lexical diversity/);
});

test("rejects calibration and collaboration text in safety-critical SDS sections", () => {
  const content = artifact("Input Calibration and Disambiguation: ask targeted calibration questions before proceeding.")
    .replace("## Component 11: Section 11", "## Component 11: Section 11\nCross-Skill Synergies: coordinate with related specialists.");
  const result = validateSdsArtifact(content);

  assert.match(result.issues.join(" "), /input-calibration guidance/);
  assert.match(result.issues.join(" "), /collaboration guidance/);
});