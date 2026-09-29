import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluatePromotionCriteria,
  promoteSkill,
  PromotionEventDispatcher,
} from "./index";
import type { PromotionEvaluationContext } from "./types";
import type { BivReport } from "../biv/types";
import type { SkillSecurityAudit } from "../security/types";

const mockBivReport: BivReport = {
  skillSlug: "agentic-orchestrator",
  skillVersion: "1.0.0",
  trigger: "import",
  verifiedAt: "2026-09-08T00:00:00.000Z",
  overallScore: 92,
  verdict: "certified",
  checks: [],
  passToTheK: 100,
  passAtK: 100,
  recommendations: [],
  executionTimeMs: 120,
};

const mockSecurityAudit: SkillSecurityAudit = {
  skillSlug: "agentic-orchestrator",
  version: "1.0.0",
  signature: {
    status: "valid",
    signer: "SkillOS Labs Inc-ci",
    digestSha256: "abc123sha",
    verifiedAt: "2026-09-08T00:00:00.000Z",
  },
  staticAnalysis: {
    passed: true,
    riskScore: 0,
    findings: [],
  },
  runtimeIsolation: {
    isolationLevel: "capability_restricted",
    networkEgressBlocked: false,
    filesystemAccessRestricted: true,
    environmentAccessBlocked: true,
    allowedConnectors: ["github"],
  },
  certifiedSafe: true,
  auditedAt: "2026-09-08T00:00:00.000Z",
  summary: "Clean audit.",
};

test("blocks promotion to stable when BIV report is missing", () => {
  const context: PromotionEvaluationContext = {
    skillSlug: "untested-skill",
    currentStage: "experimental",
    tier: 1,
    targetStage: "stable",
    trigger: "evaluation_passed",
  };

  const result = evaluatePromotionCriteria(context);
  assert.equal(result.eligible, false);
  assert.ok(result.blockers.some((b) => b.includes("Missing required Behavioral Integrity Verification")));
});

test("blocks promotion to stable when security audit fails", () => {
  const failedAudit: SkillSecurityAudit = {
    ...mockSecurityAudit,
    certifiedSafe: false,
    staticAnalysis: {
      passed: false,
      riskScore: 60,
      findings: [{ id: "f1", category: "code_execution", severity: "critical", message: "eval detected" }],
    },
  };

  const context: PromotionEvaluationContext = {
    skillSlug: "agentic-orchestrator",
    currentStage: "experimental",
    tier: 4,
    targetStage: "stable",
    trigger: "biv_certified",
    bivReport: mockBivReport,
    securityAudit: failedAudit,
  };

  const result = evaluatePromotionCriteria(context);
  assert.equal(result.eligible, false);
  assert.ok(result.blockers.some((b) => b.includes("security certification")));
});

test("promotes skill to stable when all quality and security gates pass", async () => {
  const context: PromotionEvaluationContext = {
    skillSlug: "agentic-orchestrator",
    currentStage: "experimental",
    tier: 4,
    targetStage: "stable",
    trigger: "biv_certified",
    bivReport: mockBivReport,
    securityAudit: mockSecurityAudit,
  };

  const criteria = evaluatePromotionCriteria(context);
  assert.equal(criteria.eligible, true);

  const customDispatcher = new PromotionEventDispatcher({
    filesystem: { dispatch: async () => ({ success: true, message: "Mock fs updated" }) },
    database: { dispatch: async () => ({ success: true, message: "Mock db updated" }) },
    web: { dispatch: async () => ({ success: true, message: "Web cache purged" }) },
    cli: { dispatch: async () => ({ success: true, message: "CLI broadcasted" }) },
    mcp: { dispatch: async () => ({ success: true, message: "MCP catalog reloaded" }) },
  });

  const outcome = await promoteSkill(context, customDispatcher);
  assert.equal(outcome.success, true);
  assert.equal(outcome.event.status, "dispatched");
  assert.equal(outcome.event.toStage, "stable");
  assert.equal(outcome.dispatchResults.filesystem.success, true);
  assert.equal(outcome.dispatchResults.database.success, true);
  assert.equal(outcome.dispatchResults.web.success, true);
  assert.equal(outcome.dispatchResults.cli.success, true);
  assert.equal(outcome.dispatchResults.mcp.success, true);
});

test("allows admin override with documented reason", () => {
  const context: PromotionEvaluationContext = {
    skillSlug: "emergency-patch",
    currentStage: "draft",
    tier: 2,
    targetStage: "stable",
    trigger: "admin_override",
    reason: "Critical zero-day hotfix deployed under incident INC-4091",
  };

  const result = evaluatePromotionCriteria(context);
  assert.equal(result.eligible, true);
  assert.ok(result.reasons.some((r) => r.includes("INC-4091")));
});

test("does not report a promotion successful when any propagation target fails", async () => {
  const context: PromotionEvaluationContext = {
    skillSlug: "agentic-orchestrator", currentStage: "experimental", tier: 4, targetStage: "stable", trigger: "biv_certified", bivReport: mockBivReport, securityAudit: mockSecurityAudit,
  };
  const dispatcher = new PromotionEventDispatcher({
    filesystem: { dispatch: async () => ({ success: true }) }, database: { dispatch: async () => ({ success: true }) }, web: { dispatch: async () => ({ success: false, message: "cache unavailable" }) }, cli: { dispatch: async () => ({ success: true }) }, mcp: { dispatch: async () => ({ success: true }) },
  });
  const outcome = await promoteSkill(context, dispatcher);
  assert.equal(outcome.success, false);
  assert.equal(outcome.event.status, "failed");
  assert.match(outcome.error ?? "", /web/);
});
