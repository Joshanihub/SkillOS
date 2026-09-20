/**
 * SDK Unit Tests — SkillOSClient (v1.1.0)
 *
 * Tests the 8 SDK methods using real Prisma seeded data.
 * Run with: npx tsx platform/src/__tests__/sdk.test.ts
 *
 * Requires:
 *   - DATABASE_URL + DIRECT_URL in .env (Neon PostgreSQL)
 *   - At least one skill seeded in the Skill table
 *   - A valid userId for memory/decision tests (can be non-existent; returns empty arrays)
 */

import { SkillOSClient, SkillOSError } from "../lib/sdk";
import { prisma } from "../lib/prisma";

const client = new SkillOSClient({ region: "eu-west-1" });
const FAKE_USER_ID = "test-sdk-user-" + Math.random().toString(36).slice(2);

let pass = 0;
let fail = 0;

function ok(label: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    pass++;
  } else {
    console.error(`  ✗ ${label}${detail ? `: ${detail}` : ""}`);
    fail++;
  }
}

async function assertThrows(fn: () => Promise<unknown>, expectedCode: string): Promise<boolean> {
  try {
    await fn();
    return false;
  } catch (error) {
    if (error instanceof SkillOSError) {
      return error.code === expectedCode;
    }
    return false;
  }
}

// ─── Test 1: activateSkill — happy path ───────────────────────────────────────
async function testActivateSkillHappy() {
  console.log("\n[1] activateSkill — happy path");
  const firstSkill = await prisma.skill.findFirst();

  if (!firstSkill) {
    console.log("  ⚠ No skill with content in DB, skipping.");
    return;
  }

  const result = await client.activateSkill({ skillName: firstSkill.skillName });
  ok("returns skillName",   result.skillName === firstSkill.skillName);
  ok("returns version",     typeof result.version === "string" && result.version.length > 0);
  ok("returns systemPrompt",result.systemPrompt.length > 0);
  ok("allowed=true",        result.allowed === true);
  ok("region propagated",   result.region === "eu-west-1");
}

// ─── Test 2: activateSkill — not found ────────────────────────────────────────
async function testActivateSkillNotFound() {
  console.log("\n[2] activateSkill — SKILL_NOT_FOUND");
  const threw = await assertThrows(
    () => client.activateSkill({ skillName: "this-skill-does-not-exist-xyz123" }),
    "SKILL_NOT_FOUND"
  );
  ok("throws SKILL_NOT_FOUND", threw);
}

// ─── Test 3: listSkills — no filter ───────────────────────────────────────────
async function testListSkillsAll() {
  console.log("\n[3] listSkills — all (no filter)");
  const skills = await client.listSkills({ limit: 10 });
  ok("returns array",      Array.isArray(skills));
  ok("up to limit 10",     skills.length <= 10);
  if (skills.length > 0) {
    const s = skills[0];
    ok("has skillName",    typeof s.skillName === "string");
    ok("has displayName",  typeof s.displayName === "string");
    ok("has tier",         typeof s.tier === "number");
    ok("has domain",       typeof s.domain === "string");
    ok("has accessLevel",  typeof s.accessLevel === "string");
  }
}

// ─── Test 4: listSkills — tier filter ─────────────────────────────────────────
async function testListSkillsByTier() {
  console.log("\n[4] listSkills — tier:1 filter");
  const skills = await client.listSkills({ tier: 1, limit: 5 });
  ok("all tier-1",  skills.every((s) => s.tier === 1));
}

// ─── Test 5: createWorkflow — validation error ────────────────────────────────
async function testCreateWorkflowValidation() {
  console.log("\n[5] createWorkflow — VALIDATION_ERROR (empty skills)");
  const threw = await assertThrows(
    () => client.createWorkflow({
      name: "Valid Name",
      skills: [],
      outcome: "Generate a security report",
      userId: FAKE_USER_ID,
    }),
    "VALIDATION_ERROR"
  );
  ok("throws VALIDATION_ERROR on empty skills", threw);
}

// ─── Test 6: createWorkflow — happy path ─────────────────────────────────────
async function testCreateWorkflowHappy() {
  console.log("\n[6] createWorkflow — happy path");
  // Need a real user — find first from DB or skip
  const user = await prisma.user.findFirst();
  if (!user) {
    console.log("  ⚠ No user in DB, skipping create workflow test.");
    return;
  }

  const result = await client.createWorkflow({
    name: "SDK Integration Test Workflow",
    skills: ["software-architect", "security-principles"],
    outcome: "Generate a threat model for a Node.js API",
    triggerType: "manual",
    requiresApproval: true,
    userId: user.id,
  });
  ok("returns workflowId", typeof result.workflowId === "string" && result.workflowId.length > 0);
  ok("status is draft",    result.status === "draft");

  // Cleanup
  await prisma.workflow.delete({ where: { id: result.workflowId } }).catch(() => {});
}

// ─── Test 7: getProjectMemory — empty result for fake user ────────────────────
async function testGetProjectMemory() {
  console.log("\n[7] getProjectMemory — returns array (no crash on unknown user)");
  const records = await client.getProjectMemory(FAKE_USER_ID, { search: "xyznotexist" });
  ok("returns array", Array.isArray(records));
}

// ─── Test 8: getProjectMemory — seeded records are visible ────────────────────
async function testGetProjectMemorySeeded() {
  console.log("\n[8] getProjectMemory — seeded records visible to all users");
  const seeded = await prisma.memoryRecord.count({ where: { isSeeded: true } });
  if (seeded === 0) {
    console.log("  ⚠ No seeded memory records, skipping.");
    return;
  }
  const records = await client.getProjectMemory(FAKE_USER_ID);
  ok("seeded records returned", records.length > 0);
}

// ─── Test 9: ingestKnowledge — validation error ───────────────────────────────
async function testIngestKnowledgeValidation() {
  console.log("\n[9] ingestKnowledge — VALIDATION_ERROR (no url or text)");
  const threw = await assertThrows(
    () => client.ingestKnowledge({ title: "Empty doc" }),
    "VALIDATION_ERROR"
  );
  ok("throws VALIDATION_ERROR", threw);
}

// ─── Test 10: ingestKnowledge — text path ─────────────────────────────────────
async function testIngestKnowledgeText() {
  console.log("\n[10] ingestKnowledge — text path (synchronous persist)");
  const result = await client.ingestKnowledge({
    title: "SDK Integration Test Document",
    text: "This is a synthetic test document created by the SDK test suite.",
    sourceId: "sdk-test",
    authorityScore: 50,
  });
  ok("status=persisted",    result.status === "persisted");
  ok("documentId returned", typeof result.documentId === "string");

  // Cleanup
  if (result.documentId) {
    await prisma.knowledgeDocument.delete({ where: { id: result.documentId } }).catch(() => {});
  }
}

// ─── Test 11: getDecisionSummary ──────────────────────────────────────────────
async function testGetDecisionSummary() {
  console.log("\n[11] getDecisionSummary");
  const summary = await client.getDecisionSummary();
  ok("total is number",              typeof summary.total === "number");
  ok("aligned is number",            typeof summary.aligned === "number");
  ok("overrideCount is number",      typeof summary.overrideCount === "number");
  ok("inconclusiveCount is number",  typeof summary.inconclusiveCount === "number");
  ok("alignmentRate null or number", summary.alignmentRate === null || typeof summary.alignmentRate === "number");
  ok("aligned <= total",             summary.aligned <= summary.total);
}

// ─── Test 12: SkillOSError structure ─────────────────────────────────────────
async function testSkillOSErrorStructure() {
  console.log("\n[12] SkillOSError — has .code and .message");
  try {
    await client.activateSkill({ skillName: "nonexistent-skill-abc" });
  } catch (error) {
    if (error instanceof SkillOSError) {
      ok("is SkillOSError",     error.name === "SkillOSError");
      ok("has code property",   typeof error.code === "string");
      ok("code is SCREAMING",   error.code === error.code.toUpperCase());
      ok("message is readable", error.message.length > 0);
    } else {
      ok("is SkillOSError", false, "threw non-SkillOSError");
    }
  }
}

// ─── Runner ───────────────────────────────────────────────────────────────────
async function runAll() {
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  SkillOS SDK Test Suite v1.1.0");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

  try {
    await testActivateSkillHappy();
    await testActivateSkillNotFound();
    await testListSkillsAll();
    await testListSkillsByTier();
    await testCreateWorkflowValidation();
    await testCreateWorkflowHappy();
    await testGetProjectMemory();
    await testGetProjectMemorySeeded();
    await testIngestKnowledgeValidation();
    await testIngestKnowledgeText();
    await testGetDecisionSummary();
    await testSkillOSErrorStructure();
  } finally {
    await prisma.$disconnect();
  }

  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`  Results: ${pass} passed / ${fail} failed`);
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
  process.exit(fail > 0 ? 1 : 0);
}

runAll().catch((error) => {
  console.error("Fatal test runner error:", error);
  process.exit(1);
});
