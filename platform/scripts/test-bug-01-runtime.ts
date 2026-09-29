/**
 * scripts/test-bug-01-runtime.ts
 *
 * Runtime verification for BUG-01:
 * Verifies that activateSkill() in src/lib/sdk.ts cleanly throws the expected
 * governance error when a skill row exists with falsy/null content, preventing
 * empty system prompts from crashing downstream executors.
 */

import { prisma } from "../src/lib/prisma";
import { SkillOSClient } from "../src/lib/sdk";

const TEST_SKILL_NAME = "__test_null_content_skill__";

async function main() {
  console.log("\n[BUG-01 Test] Starting runtime verification...");
  const client = new SkillOSClient();

  try {
    // 1. Create a test skill with empty/falsy content
    console.log(`Creating test skill '${TEST_SKILL_NAME}' with empty content...`);
    await prisma.skill.upsert({
      where: { skillName: TEST_SKILL_NAME },
      create: {
        skillName: TEST_SKILL_NAME,
        displayName: "Null Content Test Skill",
        version: "1.0.0",
        tier: 1,
        domain: "Testing",
        accessLevel: "ordinary",
        filePath: "test/null-skill.md",
        content: "", // Falsy content in DB
      },
      update: {
        content: "",
      },
    });

    // Also attempt raw SQL update to NULL if database engine permits
    try {
      await prisma.$executeRawUnsafe(
        `UPDATE "Skill" SET content = NULL WHERE "skillName" = $1`,
        TEST_SKILL_NAME
      );
      console.log("Successfully set content to NULL via raw SQL.");
    } catch {
      console.log("Database column enforces NOT NULL constraint; testing with empty string falsy content.");
    }

    // 2. Call activateSkill
    console.log("Calling activateSkill() on test skill...");
    let threwError = false;
    let errorMessage = "";

    try {
      await client.activateSkill({ skillName: TEST_SKILL_NAME });
    } catch (err: any) {
      threwError = true;
      errorMessage = err.message;
    }

    // 3. Verify assertion
    const expectedPrefix = `SkillOS Labs Inc Registry Error: Skill '${TEST_SKILL_NAME}' exists in the registry but has no content.`;
    if (!threwError) {
      console.error("❌ FAILED: activateSkill() did not throw on falsy/null content!");
      process.exit(1);
    }

    if (!errorMessage.includes(expectedPrefix)) {
      console.error(`❌ FAILED: Error message mismatch.\nExpected prefix: "${expectedPrefix}"\nActual message: "${errorMessage}"`);
      process.exit(1);
    }

    console.log("✅ PASSED: activateSkill() threw exact expected error:");
    console.log(`   "${errorMessage}"`);

  } finally {
    // 4. Cleanup
    console.log("Cleaning up test skill and activation records...");
    await prisma.skillActivation.deleteMany({ where: { skillName: TEST_SKILL_NAME } }).catch(() => { });
    await prisma.skill.delete({ where: { skillName: TEST_SKILL_NAME } }).catch(() => { });
    await prisma.$disconnect();
    console.log("[BUG-01 Test] Teardown complete.\n");
  }
}

main().catch(async (err) => {
  console.error("[BUG-01 Test] Unexpected test error:", err);
  await prisma.$disconnect();
  process.exit(1);
});
