/**
 * scripts/verify-bq12-memory.ts
 *
 * Live end-to-end verification of BQ-12:
 * 1. Verifies column is native text[] in PostgreSQL.
 * 2. Tests prisma.memoryRecord.create with string[].
 * 3. Tests native array query operators: has, hasSome.
 * 4. Tests SkillOSClient.getProjectMemory with tag, tags, and search.
 * 5. Cleans up test record.
 */
import { prisma } from "../src/lib/prisma";
import { SkillOSClient } from "../src/lib/sdk";
import assert from "node:assert/strict";

async function main() {
  console.log("\n[BQ-12 Verification] Starting live PostgreSQL verification...");

  // 1. Verify DB column type
  const cols = await prisma.$queryRawUnsafe<any[]>(
    "SELECT column_name, data_type, udt_name FROM information_schema.columns WHERE table_name = 'MemoryRecord' AND column_name = 'tags'"
  );
  assert.strictEqual(cols[0].data_type, "ARRAY", "Column data_type must be ARRAY");
  assert.strictEqual(cols[0].udt_name, "_text", "Column udt_name must be _text");
  console.log("✔ Column verified: MemoryRecord.tags is PostgreSQL text[] (_text)");

  // 2. Resolve existing user or test with seeded pattern
  const existingUser = await prisma.user.findFirst({ select: { id: true } });
  const testUserId = existingUser ? existingUser.id : null;
  const testId = `mem_test_${Date.now()}`;

  const created = await prisma.memoryRecord.create({
    data: {
      id: testId,
      userId: testUserId,
      isSeeded: testUserId === null,
      title: "BQ-12 Test: PostgreSQL Native Arrays",
      category: "standard",
      content: "Demonstrating zero-JSON serialization and native array indexing in Neon PostgreSQL.",
      tags: ["postgres_native", "bq12_verified", "zero_mock"],
      authorSkill: "software-architect",
    },
  });
  assert.strictEqual(created.id, testId);
  assert.deepStrictEqual(created.tags, ["postgres_native", "bq12_verified", "zero_mock"]);
  console.log("✔ Record created with native array:", created.tags);

  // 3. Query with native array operator: has
  const byHas = await prisma.memoryRecord.findMany({
    where: { tags: { has: "bq12_verified" } },
  });
  assert.ok(byHas.some((r) => r.id === testId), "Query with { tags: { has } } must find test record");
  console.log("✔ Native operator { tags: { has: 'bq12_verified' } } succeeded");

  // 4. Query with native array operator: hasSome
  const byHasSome = await prisma.memoryRecord.findMany({
    where: { tags: { hasSome: ["nonexistent_tag", "postgres_native"] } },
  });
  assert.ok(byHasSome.some((r) => r.id === testId), "Query with { tags: { hasSome } } must find test record");
  console.log("✔ Native operator { tags: { hasSome: [...] } } succeeded");

  // 5. Query via SkillOSClient SDK with tag filter
  const client = new SkillOSClient({ region: "global" });
  const callerId = testUserId ?? "test_caller";
  const sdkMemoriesByTag = await client.getProjectMemory(callerId, { tag: "bq12_verified" });
  assert.ok(sdkMemoriesByTag.some((r) => r.id === testId), "SDK query by tag must return test record");
  console.log("✔ SkillOSClient.getProjectMemory({ tag: 'bq12_verified' }) succeeded");

  // 6. Query via SkillOSClient SDK with multi-tags filter
  const sdkMemoriesByTags = await client.getProjectMemory(callerId, { tags: ["bq12_verified"] });
  assert.ok(sdkMemoriesByTags.some((r) => r.id === testId), "SDK query by tags must return test record");
  console.log("✔ SkillOSClient.getProjectMemory({ tags: ['bq12_verified'] }) succeeded");

  // 7. Query via SkillOSClient SDK with search
  const sdkMemoriesBySearch = await client.getProjectMemory(callerId, { search: "Neon PostgreSQL" });
  assert.ok(sdkMemoriesBySearch.some((r) => r.id === testId), "SDK query by search must return test record");
  console.log("✔ SkillOSClient.getProjectMemory({ search: 'Neon PostgreSQL' }) succeeded");

  // 8. Clean up
  await prisma.memoryRecord.delete({ where: { id: testId } });
  console.log("✔ Test record cleanly deleted.");

  console.log("\n[BQ-12 Verification] ALL 8 VERIFICATION CHECKS PASSED!\n");
}

main()
  .catch((err) => {
    console.error("Verification failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
