import test from "node:test";
import assert from "node:assert/strict";
import { LocalFirstReplicaManager } from "./embedded-catalog-replica";

test("local replica: loads active skills from local embedded snapshot without network", async () => {
  const manager = new LocalFirstReplicaManager(5000);
  const skills = await manager.getSkills();

  assert.ok(skills.length >= 50);
  const softwareArchitect = skills.find((s) => s.skillName === "software_architect");
  assert.ok(softwareArchitect !== undefined);
  assert.equal(softwareArchitect.tier, 0);

  const telemetry = manager.getTelemetry();
  assert.ok(telemetry.activeSkillCount >= 50);
  assert.ok(telemetry.lastRefreshedAt !== null);
});

test("local replica: SWR cache hit serves subsequent calls with zero database queries", async () => {
  const manager = new LocalFirstReplicaManager(10_000);
  manager.resetTelemetry();

  // First call: populates cache
  await manager.getSkills();
  const initialTelemetry = manager.getTelemetry();
  assert.equal(initialTelemetry.cacheMisses, 1);
  assert.equal(initialTelemetry.cacheHits, 0);

  // Second call: within TTL -> cache hit
  const cachedSkills = await manager.getSkills();
  assert.ok(cachedSkills.length >= 50);

  const hitTelemetry = manager.getTelemetry();
  assert.equal(hitTelemetry.cacheHits, 1);
  assert.equal(hitTelemetry.queriesAvoided, 1);
  assert.ok(hitTelemetry.estimatedBytesSaved > 0);
});

test("local replica: single-flight coalescing shares one promise across concurrent requests", async () => {
  const manager = new LocalFirstReplicaManager(10_000);
  manager.resetTelemetry();

  // Fire 5 concurrent requests simultaneously
  const results = await Promise.all([
    manager.getSkills({ forceFresh: true }),
    manager.getSkills({ forceFresh: true }),
    manager.getSkills({ forceFresh: true }),
    manager.getSkills({ forceFresh: true }),
    manager.getSkills({ forceFresh: true }),
  ]);

  assert.equal(results.length, 5);
  for (const res of results) {
    assert.ok(res.length >= 50);
  }

  const telemetry = manager.getTelemetry();
  // 4 of the 5 requests were coalesced into the single in-flight promise
  assert.ok(telemetry.queriesAvoided >= 4);
});

test("local replica: getSkillBySlug resolves skills cleanly from warm replica", async () => {
  const manager = new LocalFirstReplicaManager(10_000);
  await manager.getSkills();

  const bySlug = manager.getSkillBySlug("software-architect");
  assert.ok(bySlug !== null);
  assert.equal(bySlug.skillName, "software_architect");

  const byName = manager.getSkillBySlug("software_architect");
  assert.ok(byName !== null);
  assert.equal(byName.slug, "software-architect");

  const unknown = manager.getSkillBySlug("non-existent-skill-slug");
  assert.equal(unknown, null);
});
