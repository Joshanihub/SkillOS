import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMcpSystemHealthReport } from "./mcp-system-health";

const baseInput = {
  timestamp: "2026-10-22T12:00:00.000Z",
  authenticated: true,
  role: "platform_owner",
  plan: "enterprise",
  registeredToolCount: 49,
  registryArtifactCount: 54,
  unloadableArtifactCount: 0,
  missingPolicyCount: 0,
  artifactCanary: "available" as const,
  connectorCatalog: "readable" as const,
  researchProviderConfigured: true,
};

test("system health distinguishes passed activation prerequisites from live execution", () => {
  const report = formatMcpSystemHealthReport(baseInput);

  assert.match(report, /Activation prerequisites passed; live execution remains unverified/);
  assert.match(report, /this does not execute activate_skill/);
  assert.match(report, /each tool remains subject to its own authorization policy/);
  assert.match(report, /provider reachability was not tested/);
  assert.doesNotMatch(report, /all tools accessible|Operational|Neon PostgreSQL/);
});

test("system health reports unavailable policy evidence instead of treating it as zero missing rows", () => {
  const report = formatMcpSystemHealthReport({ ...baseInput, missingPolicyCount: null });

  assert.match(report, /Degraded/);
  assert.match(report, /UNAVAILABLE — policy metadata could not be checked/);
});

test("admin query failures remain unavailable instead of becoming zero counts", () => {
  const report = formatMcpSystemHealthReport({
    ...baseInput,
    adminCounts: { databaseSkillPolicyRows: null, memoryRecords: null },
  });

  assert.match(report, /Database skill policy rows:\*\* unavailable/);
  assert.match(report, /Memory records:\*\* unavailable/);
});
