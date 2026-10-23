import test from "node:test";
import assert from "node:assert/strict";
import {
  BODY_COMPONENT_KEYS,
  COMPONENT_LABELS,
} from "./sds-spec-generated";
import {
  executeClientSideSkillVerification,
  generateLocalCompletion,
  getWebGPUCapabilities,
  initWebLLMEngine,
  isWebGPUSupported,
  WebLLMUnavailableError,
} from "./web-llm-engine";

function makeValidSdsDocument(): string {
  const body = BODY_COMPONENT_KEYS.map((key) => `## ${COMPONENT_LABELS[key]}\n\nTest content.`).join("\n\n");
  return `---\nskillName: test-skill\nversion: 1.0.0\ndomain: testing\n---\n\n${body}`;
}

test("web-llm: reports WebGPU unavailable in standard Node.js runtime", () => {
  assert.equal(isWebGPUSupported(), false);
});

test("web-llm: reports why WebGPU capability discovery is unavailable in headless runtime", async () => {
  const report = await getWebGPUCapabilities();
  assert.equal(report.isAvailable, false);
  assert.match(report.reason ?? "", /WebGPU is not available/);
});

test("web-llm: refuses to claim a model is ready outside a browser", async () => {
  await assert.rejects(
    initWebLLMEngine(),
    (error: unknown) => error instanceof WebLLMUnavailableError && error.code === "BROWSER_REQUIRED",
  );
});

test("web-llm: local completion fails explicitly instead of simulating inference in Node", async () => {
  await assert.rejects(
    generateLocalCompletion("Summarize this document"),
    (error: unknown) => error instanceof WebLLMUnavailableError && error.code === "BROWSER_REQUIRED",
  );
});

test("web-llm: SDS structural check validates YAML metadata and all canonical body headings", async () => {
  const validation = await executeClientSideSkillVerification(makeValidSdsDocument(), "Review quarterly audit");
  assert.equal(validation.validStructure, true);
  assert.equal(validation.checksPassed, validation.checksTotal);
  assert.equal(validation.engineMode, "static_sds");
  assert.ok(validation.findings.includes("All 12 required SDS body component headings are present."));
});

test("web-llm: SDS structural check names missing headings and malformed metadata", async () => {
  const invalidSds = "---\nskillName: [malformed\n---\n\n## Component 2 — Professional Identity";
  const validation = await executeClientSideSkillVerification(invalidSds);
  assert.equal(validation.validStructure, false);
  assert.ok(validation.findings.some((finding) => finding.includes("YAML frontmatter could not be parsed")));
  assert.ok(validation.findings.some((finding) => finding.includes("Component 13")));
});

test("web-llm: oversized model inputs are rejected before any model initialization", async () => {
  const oversizedPrompt = "x".repeat(12_001);
  await assert.rejects(generateLocalCompletion(oversizedPrompt), RangeError);
});
