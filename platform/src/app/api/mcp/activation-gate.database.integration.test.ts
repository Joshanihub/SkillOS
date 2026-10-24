import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { NextRequest } from "next/server";
import { prisma } from "../../../lib/prisma";
import { getAllSkills, invalidateSkillCache, loadVerifiedSkillArtifact } from "../../../lib/skill-reader";
import { POST as postMcp } from "./route";
import { POST as postLegacyActivation } from "./activate/route";

const DATABASE_TEST_ENABLED = process.env.SKILLOS_ACTIVATION_GATE_DATABASE_TEST === "1";
const MCP_ORIGIN = "https://skillos.example";
const MCP_PROTOCOL_VERSION = "2025-03-26";
const MCP_MODERN_PROTOCOL_VERSION = "2026-07-28";

type ActivationEndpoint = "mcp" | "mcp-modern" | "legacy";

async function postActivation(
  endpoint: ActivationEndpoint,
  apiKey: string,
  skillName: string,
): Promise<Response> {
  if (endpoint === "mcp" || endpoint === "mcp-modern") {
    const modern = endpoint === "mcp-modern";
    const protocolVersion = modern ? MCP_MODERN_PROTOCOL_VERSION : MCP_PROTOCOL_VERSION;
    return postMcp(new NextRequest(`${MCP_ORIGIN}/api/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "MCP-Protocol-Version": protocolVersion,
        ...(modern ? { "Mcp-Method": "tools/call", "Mcp-Name": "activate_skill" } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `activation-gate-${endpoint}`,
        method: "tools/call",
        params: {
          name: "activate_skill",
          arguments: { skill_name: skillName },
          ...(modern ? {
            _meta: {
              "io.modelcontextprotocol/protocolVersion": protocolVersion,
              "io.modelcontextprotocol/clientInfo": { name: "activation-gate-database-test", version: "1.0.0" },
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          } : {}),
        },
      }),
    }));
  }

  return postLegacyActivation(new NextRequest(`${MCP_ORIGIN}/api/mcp/activate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ skillName }),
  }));
}

async function createApiKey(userId: string, scope: string): Promise<string> {
  const apiKey = `sk-os_activation_gate_${randomUUID().replace(/-/g, "")}`;
  await prisma.apiKey.create({
    data: {
      userId,
      name: "Disposable MCP activation gate integration key",
      keyHash: createHash("sha256").update(apiKey).digest("hex"),
      keyPrefix: apiKey.slice(0, 8),
      scope,
    },
  });
  return apiKey;
}

async function waitForActivationRows(userId: string, skillName: string, expectedCount: number): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const currentCount = await prisma.skillActivation.count({ where: { userId, skillName } });
    if (currentCount >= expectedCount) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  }
  assert.fail(`Expected ${expectedCount} activation telemetry rows for ${skillName}.`);
}

after(async () => {
  await prisma.$disconnect();
});

test("legacy, modern, and direct activation endpoints enforce publication, authorization, entitlements, and quota on disposable PostgreSQL", {
  skip: !DATABASE_TEST_ENABLED,
}, async () => {
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  const databaseName = databaseUrl.pathname.slice(1);
  assert.ok(["127.0.0.1", "localhost"].includes(databaseUrl.hostname), "database test must use loopback only");
  assert.match(databaseName, /^skillos_mcp_gate_[a-f0-9]{16}$/i, "database test must use the disposable MCP gate database");

  const userId = `mcp-activation-gate-${randomUUID()}`;
  let blockedSkillName: string | null = null;

  try {
    await prisma.user.create({ data: { id: userId, name: "Disposable MCP activation gate test" } });

    // Cache a real, integrity-checked packaged artifact before its database
    // override exists. This recreates the old cache-window bypass scenario.
    const packagedSkills = await getAllSkills();
    const blockedSkill = packagedSkills.find((skill) => skill.accessLevel === "ordinary");
    const fallbackSkill = packagedSkills.find((skill) =>
      skill.accessLevel === "ordinary" && skill.skillName !== blockedSkill?.skillName,
    );
    const premiumSkill = packagedSkills.find((skill) => skill.accessLevel === "premium");
    assert.ok(blockedSkill, "registry must contain a packaged ordinary skill");
    assert.ok(fallbackSkill, "registry must contain a second packaged ordinary skill");
    assert.ok(premiumSkill, "registry must contain a premium skill for the free-plan entitlement check");
    assert.ok(blockedSkill.content.trim().length > 100, "the blocked skill must have substantive cached content");
    assert.ok(await loadVerifiedSkillArtifact(blockedSkill.skillName), "the blocked skill's registry artifact must pass its integrity manifest before the DB override is added");
    blockedSkillName = blockedSkill.skillName;

    const validApiKey = await createApiKey(userId, "read,write");
    const writeOnlyApiKey = await createApiKey(userId, "write");

    await prisma.skill.create({
      data: {
        skillName: blockedSkill.skillName,
        displayName: blockedSkill.displayName,
        version: blockedSkill.version,
        status: "stable",
        domain: blockedSkill.domain,
        subdomain: blockedSkill.subdomain,
        tier: blockedSkill.tier,
        accessLevel: blockedSkill.accessLevel,
        license: blockedSkill.license,
        filePath: blockedSkill.filePath,
        content: blockedSkill.content,
        verticalTags: blockedSkill.tags.join(","),
        platforms: blockedSkill.platforms.join(","),
        featureFlag: false,
      },
    });

    const blockedRows = [
      { label: "disabled", featureFlag: false, status: "stable", accessLevel: "ordinary" },
      { label: "draft", featureFlag: true, status: "draft", accessLevel: "ordinary" },
      { label: "deprecated", featureFlag: true, status: "deprecated", accessLevel: "ordinary" },
      { label: "malformed status", featureFlag: true, status: "pending", accessLevel: "ordinary" },
      { label: "malformed access level", featureFlag: true, status: "stable", accessLevel: "root" },
    ] as const;

    for (const blockedRow of blockedRows) {
      await prisma.skill.update({
        where: { skillName: blockedSkill.skillName },
        data: {
          featureFlag: blockedRow.featureFlag,
          status: blockedRow.status,
          accessLevel: blockedRow.accessLevel,
        },
      });

      for (const endpoint of ["mcp", "mcp-modern", "legacy"] as const) {
        const response = await postActivation(endpoint, validApiKey, blockedSkill.skillName);
        const responseBody = await response.json();
        const responseText = JSON.stringify(responseBody);
        if (endpoint === "mcp-modern") {
          assert.equal(response.status, 200, "modern MCP returns tool failures inside a successful JSON-RPC exchange");
          assert.equal(responseBody.result?.isError, true, `${endpoint} must report ${blockedRow.label} as a tool error`);
        } else {
          assert.notEqual(response.status, 200, `${endpoint} must deny ${blockedRow.label}`);
        }
        assert.doesNotMatch(responseText, /Skill Activated|"systemPrompt"|Skill Definition Standard v1\.1/);
        assert.equal(await prisma.rateLimitUsage.count({ where: { userId } }), 0, `${endpoint} ${blockedRow.label} must not reserve quota`);
        assert.equal(await prisma.skillActivation.count({ where: { userId } }), 0, `${endpoint} ${blockedRow.label} must not record activation`);
      }
    }

    for (const endpoint of ["mcp", "mcp-modern", "legacy"] as const) {
      const response = await postActivation(endpoint, writeOnlyApiKey, fallbackSkill.skillName);
      const responseBody = await response.json();
      const responseText = JSON.stringify(responseBody);
      if (endpoint === "mcp-modern") {
        assert.equal(response.status, 200);
        assert.equal(responseBody.result?.isError, true);
      } else {
        assert.equal(response.status, 403, `${endpoint} must preserve the activation read-scope policy`);
      }
      assert.doesNotMatch(responseText, /Skill Activated|"systemPrompt"/);
      assert.equal(await prisma.rateLimitUsage.count({ where: { userId } }), 0, `${endpoint} authorization denial must not reserve quota`);
      assert.equal(await prisma.skillActivation.count({ where: { userId } }), 0, `${endpoint} authorization denial must not record activation`);
    }

    for (const endpoint of ["mcp", "mcp-modern", "legacy"] as const) {
      const response = await postActivation(endpoint, validApiKey, premiumSkill.skillName);
      const responseBody = await response.json();
      const responseText = JSON.stringify(responseBody);
      if (endpoint === "mcp-modern") {
        assert.equal(response.status, 200);
        assert.equal(responseBody.result?.isError, true);
      } else {
        assert.equal(response.status, 403, `${endpoint} must enforce the free-plan entitlement`);
      }
      assert.doesNotMatch(responseText, /Skill Activated|"systemPrompt"/);
      assert.equal(await prisma.rateLimitUsage.count({ where: { userId } }), 0, `${endpoint} entitlement denial must not reserve quota`);
      assert.equal(await prisma.skillActivation.count({ where: { userId } }), 0, `${endpoint} entitlement denial must not record activation`);
    }

    // No database row exists for this packaged artifact. Both handlers must
    // use the verified registry fallback and reserve quota exactly once.
    assert.equal(await prisma.skill.count({ where: { skillName: fallbackSkill.skillName } }), 0, "registry fallback requires a true database-row absence");
    for (const endpoint of ["mcp", "mcp-modern", "legacy"] as const) {
      const response = await postActivation(endpoint, validApiKey, fallbackSkill.skillName);
      const responseText = JSON.stringify(await response.json());
      assert.equal(response.status, 200, `${endpoint} should allow a verified registry-only artifact`);
      assert.match(responseText, endpoint === "legacy" ? /"systemPrompt"/ : /Skill Activated/);
      const usage = await prisma.rateLimitUsage.findMany({ where: { userId, orgId: null, skillAccessLevel: "ordinary" } });
      const completedEndpoints = ["mcp", "mcp-modern", "legacy"].indexOf(endpoint) + 1;
      assert.equal(usage.reduce((count, row) => count + row.count, 0), completedEndpoints);
      await waitForActivationRows(userId, fallbackSkill.skillName, completedEndpoints);
    }
  } finally {
    invalidateSkillCache();
    if (blockedSkillName) {
      await prisma.skill.deleteMany({ where: { skillName: blockedSkillName } });
    }
    await prisma.skillActivation.deleteMany({ where: { userId } });
    await prisma.rateLimitUsage.deleteMany({ where: { userId } });
    await prisma.apiKey.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  }
});
