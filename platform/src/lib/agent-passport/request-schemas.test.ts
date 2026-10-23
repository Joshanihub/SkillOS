import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import {
  IssuePassportRequestSchema,
  ZkDelegateRequestSchema,
} from "./request-schemas";
import {
  MAX_PASSPORT_CAPABILITIES,
  MAX_PASSPORT_CONSTRAINT_ENTRIES,
  MAX_PASSPORT_METADATA_TAGS,
  MAX_PASSPORT_RESOURCES,
  MAX_PASSPORT_TIME_WINDOWS,
} from "./schema-limits";

function validIssueRequest() {
  return {
    agent: {
      name: "Audit Agent",
      clientId: "audit-agent-local",
      version: "1.0.0",
      platform: "custom" as const,
    },
    purpose: "Verify bounded passport request schemas.",
    capabilities: ["registry.read"],
    resources: ["skill:software_architect"],
    constraints: { durationSeconds: 3_600 },
  };
}

type MutableIssueRequest = z.input<typeof IssuePassportRequestSchema>;

test("passport request schemas accept declared list boundaries and reject the next entry", () => {
  const withinLimits: MutableIssueRequest = validIssueRequest();
  withinLimits.capabilities = Array.from({ length: MAX_PASSPORT_CAPABILITIES }, () => "registry.read");
  withinLimits.resources = Array.from({ length: MAX_PASSPORT_RESOURCES }, (_, index) => `skill:resource_${index}`);
  withinLimits.constraints.humanApprovalRequired = Array.from({ length: MAX_PASSPORT_CONSTRAINT_ENTRIES }, () => "registry.read");
  withinLimits.constraints.allowedIpRanges = Array.from({ length: MAX_PASSPORT_CONSTRAINT_ENTRIES }, () => "192.0.2.1/32");
  withinLimits.constraints.allowedTimeWindows = Array.from({ length: MAX_PASSPORT_TIME_WINDOWS }, () => ({
    startTime: "08:00",
    endTime: "17:00",
    timezone: "Africa/Nairobi",
  }));
  withinLimits.metadata = { tags: Array.from({ length: MAX_PASSPORT_METADATA_TAGS }, () => "audit") };
  assert.equal(IssuePassportRequestSchema.safeParse(withinLimits).success, true);

  assert.equal(IssuePassportRequestSchema.safeParse({
    ...withinLimits,
    capabilities: [...withinLimits.capabilities, "registry.read"],
  }).success, false);
  assert.equal(IssuePassportRequestSchema.safeParse({
    ...withinLimits,
    constraints: {
      ...withinLimits.constraints,
      allowedTimeWindows: [...(withinLimits.constraints.allowedTimeWindows ?? []), {
        startTime: "08:00",
        endTime: "17:00",
        timezone: "Africa/Nairobi",
      }],
    },
  }).success, false);
  assert.equal(IssuePassportRequestSchema.safeParse({
    ...withinLimits,
    metadata: { tags: [...(withinLimits.metadata?.tags ?? []), "audit"] },
  }).success, false);
});

test("blinded delegation rejects unbounded capability and resource lists", () => {
  const validRequest = {
    parentPassport: "signed-parent-passport",
    targetAudience: "skillos-platform",
    capabilities: Array.from({ length: MAX_PASSPORT_CAPABILITIES }, () => "registry.read"),
    resources: Array.from({ length: MAX_PASSPORT_RESOURCES }, () => "skill:software_architect"),
  };
  assert.equal(ZkDelegateRequestSchema.safeParse(validRequest).success, true);
  assert.equal(ZkDelegateRequestSchema.safeParse({
    ...validRequest,
    capabilities: [...validRequest.capabilities, "registry.read"],
  }).success, false);
  assert.equal(ZkDelegateRequestSchema.safeParse({
    ...validRequest,
    resources: [...validRequest.resources, "skill:software_architect"],
  }).success, false);
});
