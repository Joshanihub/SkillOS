import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { analyzeDocumentation, type DocumentationFactDefinition } from "./documentation-propagation-core";

const fixtureRoot = path.join(__dirname, "fixtures", "documentation-propagation");

test("proposes a version update only when documentation differs from known source evidence", () => {
  const definitions: DocumentationFactDefinition[] = [{
    id: "platform.next_version",
    kind: "package_dependency",
    source: "package.json",
    property: "dependencies.next",
    destinations: [{
      path: "README.md",
      patterns: ["Next\\.js (?<version>\\d+) application"],
      instruction: "Update the framework major version.",
    }],
  }];

  const analysis = analyzeDocumentation(fixtureRoot, definitions);
  assert.equal(analysis.facts[0]?.state, "KNOWN");
  assert.equal(analysis.facts[0]?.value, "16");
  assert.equal(analysis.proposals.length, 1);
  assert.equal(analysis.proposals[0]?.status, "ACTION_REQUIRED");
  assert.equal(analysis.proposals[0]?.observed, "15");
  assert.equal(analysis.proposals[0]?.expected, "16");
});

test("marks unavailable source evidence inconclusive instead of inventing an update", () => {
  const definitions: DocumentationFactDefinition[] = [{
    id: "missing.version",
    kind: "package_dependency",
    source: "missing/package.json",
    property: "dependencies.next",
    destinations: [{
      path: "README.md",
      patterns: ["Next\\.js (?<version>\\d+) application"],
      instruction: "Review the source before editing documentation.",
    }],
  }];

  const analysis = analyzeDocumentation(fixtureRoot, definitions);
  assert.equal(analysis.facts[0]?.state, "INCONCLUSIVE");
  assert.equal(analysis.proposals[0]?.status, "REVIEW_REQUIRED");
  assert.equal(analysis.proposals[0]?.expected, "no inferred value");
});

test("counts only frontmatter-backed registry skills, excluding archive documentation", () => {
  const definitions: DocumentationFactDefinition[] = [{
    id: "registry.skill_count",
    kind: "registry_skill_definition_count",
    source: "registry",
    destinations: [],
  }];

  const analysis = analyzeDocumentation("C:\\Dev\\SkillOS Labs Inc", definitions);
  assert.equal(analysis.facts[0]?.state, "KNOWN");
  // Canonical skill definitions reached 50; archive prose must not affect it.
  assert.equal(analysis.facts[0]?.value, "50");
});

test("reads a declared mixed-license scope without guessing its component boundaries", () => {
  const definitions: DocumentationFactDefinition[] = [{
    id: "repository.license",
    kind: "license_scope_notice",
    source: "LICENSE",
    destinations: [],
  }];

  const analysis = analyzeDocumentation("C:\\Dev\\SkillOS Labs Inc", definitions);
  assert.equal(analysis.facts[0]?.state, "KNOWN");
  assert.equal(analysis.facts[0]?.value, "Apache 2.0 (standard, registry, runtime) · BSL 1.1 (platform)");
});
