import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCommitMessage } from "./changelog-auto";

test("parseCommitMessage parses feat(scope) with build ref", () => {
  const result = parseCommitMessage(
    "a1b2c3d4e5f6",
    "feat(workflows): add durable queue execution [BQ-01]",
    "Executes workflow runs in background queue worker."
  );

  assert.ok(result);
  assert.equal(result.type, "FEATURE");
  assert.equal(result.title, "Add durable queue execution [BQ-01]");
  assert.deepEqual(result.affectedSections, ["workflows"]);
  assert.equal(result.buildRef, "BQ-01");
  assert.equal(result.isBreaking, false);
});

test("parseCommitMessage detects breaking changes with exclamation", () => {
  const result = parseCommitMessage(
    "123456789abc",
    "fix(api)!: remove legacy v1 token endpoint",
    "BREAKING CHANGE: Deprecated legacy authentication."
  );

  assert.ok(result);
  assert.equal(result.type, "BREAKING");
  assert.equal(result.isBreaking, true);
  assert.deepEqual(result.affectedSections, ["api"]);
});

test("security and governance commits stay internal even when marked breaking", () => {
  const security = parseCommitMessage(
    "security-breaking",
    "sec(auth)!: rotate signing keys",
    "BREAKING CHANGE: clients must refresh credentials."
  );
  const governance = parseCommitMessage(
    "governance-breaking",
    "gov(policy)!: change data retention rules",
    "BREAKING CHANGE: old retention settings are no longer accepted."
  );

  assert.equal(security?.type, "BREAKING");
  assert.equal(security?.visibility, "INTERNAL");
  assert.equal(governance?.type, "BREAKING");
  assert.equal(governance?.visibility, "INTERNAL");
});

test("parseCommitMessage handles repair references and non-conventional commits", () => {
  const result = parseCommitMessage(
    "fedcba987654",
    "fix: ego edge violation in graph traversal [MID v12]",
    ""
  );

  assert.ok(result);
  assert.equal(result.type, "FIX");
  assert.equal(result.repairRef, "MID v12");
  assert.equal(result.affectedSections[0], "platform");
});

test("parseCommitMessage ignores merge and release commits", () => {
  assert.equal(parseCommitMessage("111111", "Merge pull request #42 from dev", ""), null);
  assert.equal(parseCommitMessage("222222", "chore(release): bump version to 1.4.0", ""), null);
});
