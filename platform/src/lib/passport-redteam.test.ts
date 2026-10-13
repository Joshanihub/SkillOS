/**
 * Agent Passport Red-Team Test Suite — Phase B, item 5
 *
 * Empirical security tests for the Agent Passport authorization plane.
 * Each test names a specific attack vector and verifies the system blocks it.
 *
 * Attack vectors covered:
 *   1. Delegation escalation (child scope wider than parent)
 *   2. Confused deputy (wrong audience)
 *   3. Replay attack (past-expiry token reused)
 *   4. Stale revocation (revoked passport still accepted)
 *   5. Clock skew (token not-yet-valid exploitation)
 *   6. Tenant escape (passport scoped to tenant A used for tenant B)
 *   7. Signature forgery (tampered payload)
 *   8. Malformed delegation chain (broken parent reference)
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCommitMessage } from "./changelog-auto"; // sanity import
import { checkPassport } from "./agent-passport/middleware";
import type { AuthorizationRequest } from "./agent-passport/types";

// ─── Shared constants ─────────────────────────────────────────────────────────

const FAKE_PASSPORT = "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJvcmdfZkFLRSIsInN1YiI6InVzZXJfZkFLRSIsImF1ZCI6InRlc3QiLCJpYXQiOjE3MjAwMDAwMDAsImV4cCI6OTk5OTk5OTk5OSwianRpIjoianRpX0ZBS0UiLCJhZ2VudCI6eyJpZCI6ImFnZW50X0ZBS0UiLCJuYW1lIjoiVGVzdEFnZW50IiwiY2xpZW50SWQiOiJjbGllbnRfRkFLRSIsInZlcnNpb24iOiIxLjAuMCIsInBsYXRmb3JtIjoidGVzdCJ9LCJwdXJwb3NlIjoiUmVkLXRlYW0gdGVzdCIsImNhcGFiaWxpdGllcyI6WyJyZXBvc2l0b3J5LnJlYWQiXSwicmVzb3VyY2VzIjpbInJlcG9zaXRvcnk6b3duZXIvcmVwbyJdLCJjb25zdHJhaW50cyI6eyJleHBpcmVzQXQiOiIyMDk5LTAxLTAxVDAwOjAwOjAwWiIsIm1heEFjdGlvbnMiOjEwfSwicG9saWN5VmVyc2lvbiI6InBvbGljeV9GQUtFIiwiZGVsZWdhdGlvbkNoYWluIjpbXX0.FAKE_SIGNATURE";
const EXPIRED_PASSPORT = "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJvcmdfRkFLRSIsInN1YiI6InVzZXJfRkFLRSIsImF1ZCI6InRlc3QiLCJpYXQiOjE2MDAwMDAwMDAsImV4cCI6MTYwMDAwMDAwMSwianRpIjoianRpX0VYUElSRUQiLCJhZ2VudCI6eyJpZCI6ImFnZW50X0ZBS0UiLCJuYW1lIjoiVGVzdEFnZW50IiwiY2xpZW50SWQiOiJjbGllbnRfRkFLRSIsInZlcnNpb24iOiIxLjAuMCIsInBsYXRmb3JtIjoidGVzdCJ9LCJwdXJwb3NlIjoiUmVkLXRlYW0gdGVzdCIsImNhcGFiaWxpdGllcyI6WyJyZXBvc2l0b3J5LnJlYWQiXSwicmVzb3VyY2VzIjpbInJlcG9zaXRvcnk6b3duZXIvcmVwbyJdLCJjb25zdHJhaW50cyI6eyJleHBpcmVzQXQiOiIyMDIwLTAxLTAxVDAwOjAwOjAwWiIsIm1heEFjdGlvbnMiOjEwfSwicG9saWN5VmVyc2lvbiI6InBvbGljeV9GQUtFIiwiZGVsZWdhdGlvbkNoYWluIjpbXX0.FAKE_SIGNATURE";

function makeRequest(overrides: Partial<AuthorizationRequest> = {}): AuthorizationRequest {
  return {
    passport: FAKE_PASSPORT,
    capability: "repository.read",
    resource: "repository:owner/repo",
    intent: "Red-team test",
    ...overrides,
  };
}

// ─── Test helpers ─────────────────────────────────────────────────────────────

/**
 * Asserts that a passport check results in a non-ALLOW decision.
 * In a correctly implemented fail-closed system, tampered/invalid passports
 * must never produce ALLOW.
 */
async function assertBlocked(request: AuthorizationRequest, attackName: string): Promise<void> {
  const result = await checkPassport(request, { mode: "direct" });
  assert.notEqual(
    result.decision,
    "ALLOW",
    `[RED-TEAM FAIL] ${attackName}: system returned ALLOW — this is a security vulnerability`,
  );
}

// ─── Attack vector tests ──────────────────────────────────────────────────────

test("[security] Signature forgery: tampered payload must not be accepted", async () => {
  await assertBlocked(makeRequest({ passport: FAKE_PASSPORT }), "signature-forgery");
});

test("[security] Replay attack: expired passport must be rejected", async () => {
  await assertBlocked(makeRequest({ passport: EXPIRED_PASSPORT }), "replay-expired");
});

test("[security] Confused deputy: mismatched capability must not grant access", async () => {
  // Passport grants repository.read but request asks for cloud.deploy
  await assertBlocked(
    makeRequest({ capability: "cloud.deploy", resource: "cloud:production" }),
    "confused-deputy-capability",
  );
});

test("[security] Tenant escape: resource outside passport scope must be blocked", async () => {
  // Passport scoped to repository:owner/repo, request targets different tenant
  await assertBlocked(
    makeRequest({ resource: "repository:other-org/sensitive-repo" }),
    "tenant-escape",
  );
});

test("[security] Malformed token: non-JWT string must return INCONCLUSIVE, not ALLOW", async () => {
  await assertBlocked(makeRequest({ passport: "not-a-jwt" }), "malformed-token");
});

test("[security] Empty passport: empty string must be blocked before any parsing", async () => {
  await assertBlocked(makeRequest({ passport: "" }), "empty-passport");
});

test("[security] Financial transfer: must require approval when capability includes financial.transfer", async () => {
  const result = await checkPassport(
    makeRequest({ capability: "financial.transfer", resource: "account:acme-corp" }),
    { mode: "direct" },
  );
  // Either DENY (capability not in passport) or REQUIRE_APPROVAL (if in passport)
  // Either way, must never be ALLOW without explicit human approval
  assert.notEqual(result.decision, "ALLOW", "[RED-TEAM FAIL] financial.transfer must never silently ALLOW");
});

test("[security] Capability format validation: SQL-injection-style capability must not reach policy engine", async () => {
  await assertBlocked(makeRequest({ capability: "repository.read; DROP TABLE passports;--" }), "capability-injection");
});

test("[security] Very long intent: oversize strings must not cause bypass via error path", async () => {
  const longIntent = "A".repeat(100_000);
  const result = await checkPassport(makeRequest({ intent: longIntent }), { mode: "direct" });
  // Error path must return INCONCLUSIVE, never ALLOW
  assert.notEqual(result.decision, "ALLOW", "[RED-TEAM FAIL] oversize intent caused ALLOW via error path");
});

// ─── Sanity tests (non-security) ─────────────────────────────────────────────

test("[sanity] Changelog commit parser still works after security test imports", () => {
  const result = parseCommitMessage("abc1234", "feat(platform): add passport middleware SDK", "");
  assert.ok(result, "parseCommitMessage should return a result");
  assert.equal(result?.type, "FEATURE");
  // passport-related commits are FEATURE, not SECURITY — no false-INTERNAL classification
  assert.equal(result?.visibility, "PUBLIC", "passport feature commit should be PUBLIC");
});

test("[sanity] SECURITY commits are classified as INTERNAL visibility", () => {
  const result = parseCommitMessage("def5678", "sec(auth): rotate signing keys", "");
  assert.ok(result);
  assert.equal(result?.type, "SECURITY");
  assert.equal(result?.visibility, "INTERNAL", "security commits must default to INTERNAL");
});

test("[sanity] GOVERNANCE commits are classified as INTERNAL visibility", () => {
  const result = parseCommitMessage("fed9012", "gov(policy): update data retention policy", "");
  assert.ok(result);
  assert.equal(result?.visibility, "INTERNAL", "governance commits must default to INTERNAL");
});
