import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { loadRegistry, resolveRegistryRoot } from "../skill-loader.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNTIME_REGISTRY_ROOT = resolveRegistryRoot(__dirname);
const RUNTIME_ENTRY_PATH = path.resolve(__dirname, "../index.js");

interface ListedSkill {
  skill_name: string;
  display_name: string;
  version: string;
  status: string;
  tier: number;
  domain: string;
  is_archived: boolean;
}

interface SkillListPayload {
  total: number;
  skills: ListedSkill[];
  filters: { tier: number | null; domain: string | null; include_archived: boolean };
}

function responseRecord(response: unknown): Record<string, unknown> {
  assert.ok(response && typeof response === "object");
  return response as Record<string, unknown>;
}

function assertNoToolError(response: unknown): void {
  assert.notEqual(responseRecord(response).isError, true);
}

function readStructuredSkillList(response: unknown): SkillListPayload {
  const payload = responseRecord(response).structuredContent as SkillListPayload | undefined;
  assert.ok(payload, "list_skills must include machine-readable structuredContent");
  return payload;
}

function readTextContent(response: unknown): string {
  const content = responseRecord(response).content;
  assert.ok(Array.isArray(content));
  const textBlock = content.find((block) =>
    block && typeof block === "object" && "type" in block && block.type === "text" &&
    "text" in block && typeof block.text === "string"
  );
  return textBlock && "text" in textBlock && typeof textBlock.text === "string" ? textBlock.text : "";
}

test("real stdio MCP list_skills exposes complete structured records and filters archived versions", async () => {
  const registry = await loadRegistry(RUNTIME_REGISTRY_ROOT);
  const allSkills = [...registry.values()];
  const archivedSkills = allSkills.filter((skill) => skill.is_archived);
  assert.ok(archivedSkills.length > 0, "the checked-in registry must contain an archived version for this filter regression");

  const transport = new StdioClientTransport({ command: process.execPath, args: [RUNTIME_ENTRY_PATH] });
  const client = new Client({ name: "skillos-list-skills-integration", version: "1.0.0" }, { capabilities: {} });

  try {
    await client.connect(transport);

    const activeResponse = await client.callTool({ name: "list_skills", arguments: {} });
    assertNoToolError(activeResponse);
    const activePayload = readStructuredSkillList(activeResponse);
    const expectedActive = allSkills.filter((skill) => !skill.is_archived);
    assert.equal(activePayload.total, expectedActive.length);
    assert.equal(activePayload.skills.length, expectedActive.length);
    assert.ok(activePayload.skills.every((skill) => !skill.is_archived));
    assert.deepEqual(
      activePayload.skills.map(({ skill_name, display_name, version, status, tier, domain }) => ({
        skill_name, display_name, version, status, tier, domain,
      })),
      expectedActive.map((skill) => ({
        skill_name: skill.metadata.skill_name,
        display_name: skill.metadata.display_name,
        version: skill.metadata.version,
        status: skill.metadata.status,
        tier: skill.metadata.tier,
        domain: skill.metadata.domain,
      }))
    );
    assert.match(readTextContent(activeResponse), new RegExp(`${expectedActive.length} skill\\(s\\)`));

    const tierZeroResponse = await client.callTool({ name: "list_skills", arguments: { tier: 0 } });
    assertNoToolError(tierZeroResponse);
    const tierZeroPayload = readStructuredSkillList(tierZeroResponse);
    const expectedTierZero = expectedActive.filter((skill) => skill.metadata.tier === 0);
    assert.equal(tierZeroPayload.total, expectedTierZero.length);
    assert.ok(tierZeroPayload.skills.every((skill) => skill.tier === 0));

    const domainFilter = expectedActive[0]?.metadata.domain;
    assert.ok(domainFilter, "the active registry must contain at least one domain for filtering");
    const domainResponse = await client.callTool({
      name: "list_skills",
      arguments: { domain: domainFilter.toUpperCase() },
    });
    assertNoToolError(domainResponse);
    const domainPayload = readStructuredSkillList(domainResponse);
    const expectedDomainSkills = expectedActive.filter((skill) =>
      skill.metadata.domain.toLowerCase().includes(domainFilter.toLowerCase())
    );
    assert.equal(domainPayload.total, expectedDomainSkills.length);
    assert.ok(domainPayload.skills.every((skill) => skill.domain.toLowerCase().includes(domainFilter.toLowerCase())));

    const archivedTierZeroResponse = await client.callTool({
      name: "list_skills",
      arguments: { tier: 0, include_archived: true },
    });
    assertNoToolError(archivedTierZeroResponse);
    const archivedTierZeroPayload = readStructuredSkillList(archivedTierZeroResponse);
    const expectedArchivedTierZero = allSkills.filter((skill) => skill.metadata.tier === 0);
    assert.equal(archivedTierZeroPayload.total, expectedArchivedTierZero.length);
    assert.ok(archivedTierZeroPayload.skills.every((skill) => skill.tier === 0));
    assert.ok(archivedTierZeroPayload.skills.some((skill) => skill.is_archived));

    const unmatchedResponse = await client.callTool({
      name: "list_skills",
      arguments: { domain: "no-such-skill-domain", include_archived: true },
    });
    assertNoToolError(unmatchedResponse);
    const unmatchedPayload = readStructuredSkillList(unmatchedResponse);
    assert.equal(unmatchedPayload.total, 0);
    assert.deepEqual(unmatchedPayload.skills, []);
  } finally {
    await client.close().catch(() => undefined);
  }
});
