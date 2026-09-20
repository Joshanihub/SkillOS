import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSdsDiff, extractSdsComponents } from "./diff-viewer";

const CANONICAL_SKILL = `---
skill_name: test_auditor
version: 1.0.0
---

# Test Auditor

## Component 2 — Professional Identity
Senior Quality Assurance Lead.

## Component 3 — Knowledge Taxonomy
Deterministic tests, invariants, fuzzing.
`;

const PROPOSED_SKILL = `---
skill_name: test_auditor
version: 1.1.0
---

# Test Auditor

## Component 2 — Professional Identity
Principal Systems Quality Assurance Lead.

## Component 3 — Knowledge Taxonomy
Deterministic tests, invariants, fuzzing.

## Component 4 — Activation Conditions
Triggers when code changes in platform.
`;

test("diff-viewer - extracts SDS components accurately", () => {
  const components = extractSdsComponents(CANONICAL_SKILL);
  assert.equal(components.has("Component 2 — Professional Identity"), true);
  assert.equal(components.has("Component 3 — Knowledge Taxonomy"), true);
  assert.equal(components.size, 2);
});

test("diff-viewer - identifies modified and added SDS components", () => {
  const result = generateSdsDiff(CANONICAL_SKILL, PROPOSED_SKILL);

  assert.equal(result.changedComponents.includes("Component 2 — Professional Identity"), true);
  assert.equal(result.componentChanges["Component 2 — Professional Identity"].status, "modified");

  assert.equal(result.componentChanges["Component 3 — Knowledge Taxonomy"].status, "unchanged");

  assert.equal(result.changedComponents.includes("Component 4 — Activation Conditions"), true);
  assert.equal(result.componentChanges["Component 4 — Activation Conditions"].status, "added");

  assert.equal(result.addedLinesCount > 0, true);
  assert.equal(result.removedLinesCount > 0, true);
});

test("diff-viewer - handles new skill where beforeContent is empty", () => {
  const result = generateSdsDiff("", PROPOSED_SKILL);
  assert.equal(result.removedLinesCount, 0);
  assert.equal(result.addedLinesCount > 0, true);
  assert.equal(result.changedComponents.length, 3);
});
