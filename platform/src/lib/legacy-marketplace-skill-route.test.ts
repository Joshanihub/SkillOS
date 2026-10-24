import assert from "node:assert/strict";
import test from "node:test";
import {
  createLegacyMarketplaceSkillRouteResolver,
  LEGACY_MARKETPLACE_SKILL_REF_MAX_LENGTH,
} from "./legacy-marketplace-skill-route";

test("legacy database skill IDs redirect to the canonical skill detail route", async () => {
  let registryLookupCount = 0;
  const resolveHref = createLegacyMarketplaceSkillRouteResolver({
    findDatabaseSkillName: async (skillRef) => skillRef === "skill-record-123" ? "agentic_orchestrator" : null,
    findRegistrySkillName: async () => { registryLookupCount += 1; return null; },
  });

  assert.equal(await resolveHref("skill-record-123"), "/skills/agentic_orchestrator");
  assert.equal(registryLookupCount, 0);
});

test("legacy hyphenated names resolve through the registry and use the canonical name", async () => {
  const resolveHref = createLegacyMarketplaceSkillRouteResolver({
    findDatabaseSkillName: async () => null,
    findRegistrySkillName: async (skillRef) => skillRef === "agentic-orchestrator" ? "agentic_orchestrator" : null,
  });

  assert.equal(await resolveHref("agentic-orchestrator"), "/skills/agentic_orchestrator");
});

test("unknown legacy marketplace references return users to the skill catalog", async () => {
  const resolveHref = createLegacyMarketplaceSkillRouteResolver({
    findDatabaseSkillName: async () => null,
    findRegistrySkillName: async () => null,
  });

  assert.equal(await resolveHref("removed-skill"), "/skills");
});

test("empty or oversized references avoid database and registry lookups", async () => {
  let lookupCount = 0;
  const resolveHref = createLegacyMarketplaceSkillRouteResolver({
    findDatabaseSkillName: async () => { lookupCount += 1; return null; },
    findRegistrySkillName: async () => { lookupCount += 1; return null; },
  });

  assert.equal(await resolveHref("  "), "/skills");
  assert.equal(await resolveHref("x".repeat(LEGACY_MARKETPLACE_SKILL_REF_MAX_LENGTH + 1)), "/skills");
  assert.equal(lookupCount, 0);
});
