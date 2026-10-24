import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { prisma } from "../../../lib/prisma";
import { getAllSkills, invalidateSkillCache } from "../../../lib/skill-reader";
import { POST as postMcp } from "./route";
import { POST as postLegacyActivation } from "./activate/route";

type SkillRecord = {
  skillName: string;
  featureFlag?: boolean;
  status?: string;
  accessLevel?: string;
};

type MutationDelegate = { create: (...args: unknown[]) => Promise<unknown> };
type ActivationReadDelegate = { groupBy: (...args: unknown[]) => Promise<unknown> };
type SkillDelegate = {
  findFirst: (...args: unknown[]) => Promise<unknown>;
  findMany: (...args: unknown[]) => Promise<unknown>;
};
type ApiKeyDelegate = {
  findUnique: (...args: unknown[]) => Promise<unknown>;
  update: (...args: unknown[]) => Promise<unknown>;
};
type TransactionDelegate = { $transaction: (...args: unknown[]) => Promise<unknown> };
type TestTransaction = {
  $queryRaw: (...args: unknown[]) => Promise<unknown>;
  rateLimitUsage: {
    findMany: (...args: unknown[]) => Promise<Array<{ id: string; count: number; skillBreakdown: string }>>;
    create: (...args: unknown[]) => Promise<unknown>;
  };
};

const SKILL_NAME = "codebase_audit_before_build";
const API_ORIGIN = "https://skillos.example";

async function exerciseActivation(
  endpoint: "mcp" | "legacy",
  databaseRows: SkillRecord[],
): Promise<{ status: number; bodyText: string; quotaReservations: number; activationWrites: number }> {
  const rawApiKey = `sk_test_activation_gate_${randomUUID().replace(/-/g, "")}`;
  const apiKeyHash = createHash("sha256").update(rawApiKey).digest("hex");

  const skillDelegate = prisma.skill as unknown as SkillDelegate;
  const apiKeyDelegate = prisma.apiKey as unknown as ApiKeyDelegate;
  const activationDelegate = prisma.skillActivation as unknown as MutationDelegate;
  const activationReadDelegate = prisma.skillActivation as unknown as ActivationReadDelegate;
  const transactionDelegate = prisma as unknown as TransactionDelegate;
  const originalSkillFindFirst = skillDelegate.findFirst;
  const originalSkillFindMany = skillDelegate.findMany;
  const originalApiKeyFindUnique = apiKeyDelegate.findUnique;
  const originalApiKeyUpdate = apiKeyDelegate.update;
  const originalActivationCreate = activationDelegate.create;
  const originalActivationGroupBy = activationReadDelegate.groupBy;
  const originalTransaction = transactionDelegate.$transaction;

  let quotaReservations = 0;
  let activationWrites = 0;

  apiKeyDelegate.findUnique = async (...args: unknown[]) => {
    const query = args[0] as { where?: { keyHash?: string } };
    assert.equal(query.where?.keyHash, apiKeyHash);
    return {
      id: "activation-gate-test-key",
      keyHash: apiKeyHash,
      userId: "activation-gate-test-owner",
      scope: "read,write,admin",
      revokedAt: null,
      expiresAt: null,
      user: {
        id: "activation-gate-test-owner",
        role: "platform_owner",
        accountStatus: "active",
        platformOwnership: { id: "activation-gate-test-owner-capability" },
        founderSubscriptionSelection: null,
        subscription: null,
        accessOverrides: [],
        orgMemberships: [],
      },
    };
  };
  apiKeyDelegate.update = async () => ({});
  skillDelegate.findMany = async () => [];
  skillDelegate.findFirst = async (...args: unknown[]) => {
    const databaseRow = databaseRows[0];
    if (!databaseRow) return null;
    const query = args[0] as { where?: { featureFlag?: boolean; status?: { not?: string } } };
    if (query.where?.featureFlag === true && databaseRow.featureFlag !== true) return null;
    if (query.where?.status?.not && databaseRow.status === query.where.status.not) return null;
    return databaseRow;
  };
  activationDelegate.create = async () => {
    activationWrites += 1;
    return {};
  };
  activationReadDelegate.groupBy = async () => [];
  transactionDelegate.$transaction = async (...args: unknown[]) => {
    quotaReservations += 1;
    const operation = args[0];
    assert.equal(typeof operation, "function");
    const transaction: TestTransaction = {
      $queryRaw: async () => null,
      rateLimitUsage: {
        findMany: async () => [],
        create: async () => ({}),
      },
    };
    return (operation as (tx: TestTransaction) => Promise<unknown>)(transaction);
  };

  try {
    // Reproduce a real visibility-cache window: the packaged artifact was
    // already cached while there was no DB override, then an operator adds a
    // blocking row. The old filtered lookup treated that row as absence and
    // loaded from the stale registry cache.
    invalidateSkillCache();
    await getAllSkills();
    skillDelegate.findMany = async () => databaseRows;

    const response = endpoint === "mcp"
      ? await postMcp(new NextRequest(`${API_ORIGIN}/api/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${rawApiKey}`,
          "Content-Type": "application/json",
          "MCP-Protocol-Version": "2025-03-26",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: `blocked-${endpoint}`,
          method: "tools/call",
          params: { name: "activate_skill", arguments: { skill_name: SKILL_NAME } },
        }),
      }))
      : await postLegacyActivation(new NextRequest(`${API_ORIGIN}/api/mcp/activate`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${rawApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ skillName: SKILL_NAME }),
      }));

    return {
      status: response.status,
      bodyText: JSON.stringify(await response.json()),
      quotaReservations,
      activationWrites,
    };
  } finally {
    invalidateSkillCache();
    skillDelegate.findFirst = originalSkillFindFirst;
    skillDelegate.findMany = originalSkillFindMany;
    apiKeyDelegate.findUnique = originalApiKeyFindUnique;
    apiKeyDelegate.update = originalApiKeyUpdate;
    activationDelegate.create = originalActivationCreate;
    activationReadDelegate.groupBy = originalActivationGroupBy;
    transactionDelegate.$transaction = originalTransaction;
  }
}

for (const endpoint of ["mcp", "legacy"] as const) {
  for (const [caseName, databaseRow] of [
    ["featureFlag false", { skillName: SKILL_NAME, featureFlag: false, status: "stable", accessLevel: "ordinary" }],
    ["draft status", { skillName: SKILL_NAME, featureFlag: true, status: "draft", accessLevel: "ordinary" }],
    ["deprecated status", { skillName: SKILL_NAME, featureFlag: true, status: "deprecated", accessLevel: "ordinary" }],
    ["missing status", { skillName: SKILL_NAME, featureFlag: true, accessLevel: "ordinary" }],
    ["unknown status", { skillName: SKILL_NAME, featureFlag: true, status: "pending", accessLevel: "ordinary" }],
    ["invalid access level", { skillName: SKILL_NAME, featureFlag: true, status: "stable", accessLevel: "root" }],
  ] as Array<[string, SkillRecord]>) {
    test(`${endpoint} activation denies ${caseName} before quota or activation side effects`, async () => {
      const result = await exerciseActivation(endpoint, [databaseRow]);

      assert.doesNotMatch(result.bodyText, /Skill Activated|Skill Definition Standard v1\.1/);
      assert.equal(result.quotaReservations, 0);
      assert.equal(result.activationWrites, 0);
    });
  }

  test(`${endpoint} permits an explicit stable registry artifact when no DB row exists`, async () => {
    const result = await exerciseActivation(endpoint, []);

    assert.equal(result.status, 200);
    assert.match(result.bodyText, /Skill Activated|"systemPrompt"/);
    assert.equal(result.quotaReservations, 1);
    assert.equal(result.activationWrites, 1);
  });
}

for (const [endpoint, url, post] of [
  ["mcp", `${API_ORIGIN}/api/mcp`, postMcp],
  ["legacy", `${API_ORIGIN}/api/mcp/activate`, postLegacyActivation],
] as const) {
  test(`${endpoint} activation rejects an invalid Bearer key before skill lookup`, async () => {
    const apiKeyDelegate = prisma.apiKey as unknown as ApiKeyDelegate;
    const skillDelegate = prisma.skill as unknown as SkillDelegate;
    const originalApiKeyFindUnique = apiKeyDelegate.findUnique;
    const originalSkillFindMany = skillDelegate.findMany;
    const originalSkillFindFirst = skillDelegate.findFirst;
    const transactionDelegate = prisma as unknown as TransactionDelegate;
    const originalTransaction = transactionDelegate.$transaction;
    let skillLookups = 0;
    let quotaReservations = 0;
    apiKeyDelegate.findUnique = async () => null;
    skillDelegate.findFirst = async () => {
      skillLookups += 1;
      return null;
    };
    skillDelegate.findMany = async () => {
      skillLookups += 1;
      return [];
    };
    transactionDelegate.$transaction = async () => {
      quotaReservations += 1;
      return null;
    };

    try {
      const rawApiKey = `sk_test_activation_gate_invalid_${randomUUID().replace(/-/g, "")}`;
      const request = endpoint === "mcp"
        ? new NextRequest(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${rawApiKey}`,
            "Content-Type": "application/json",
            "MCP-Protocol-Version": "2025-03-26",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: "invalid-activation-key",
            method: "tools/call",
            params: { name: "activate_skill", arguments: { skill_name: SKILL_NAME } },
          }),
        })
        : new NextRequest(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${rawApiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ skillName: SKILL_NAME }),
        });

      const response = await post(request);
      const body = JSON.stringify(await response.json());
      assert.equal(response.status, 401);
      assert.equal(skillLookups, 0);
      assert.equal(quotaReservations, 0);
      assert.doesNotMatch(body, /Skill Activated|Skill Definition Standard v1\.1/);
    } finally {
      apiKeyDelegate.findUnique = originalApiKeyFindUnique;
      skillDelegate.findMany = originalSkillFindMany;
      skillDelegate.findFirst = originalSkillFindFirst;
      transactionDelegate.$transaction = originalTransaction;
    }
  });
}
