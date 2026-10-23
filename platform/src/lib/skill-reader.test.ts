import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createVerifiedDatabaseSkillArtifact, getAllSkills, getSkill, loadVerifiedSkillArtifact, verifySkillSourceIntegrity } from "./skill-reader";
import { prisma } from "./prisma";

after(async () => {
  await prisma.$disconnect();
});

/**
 * Published registry artifacts are the activation source of truth.
 *
 * Failure mode covered: registry metadata can remain browsable while a missing,
 * empty, or mismatched artifact makes actual skill activation impossible.
 */
test("every published registry skill has a canonical, non-empty activation artifact", async () => {
  const skills = await getAllSkills();
  const publishedSkills = skills.filter((skill) =>
    /^\.\.\/registry\/tier-[0-4]\/.+\.md$/.test(skill.filePath.replace(/\\/g, "/")),
  );
  const manifestPath = path.resolve(process.cwd(), "..", "registry", "skill-integrity-manifest.json");
  const integrityManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { files: Record<string, string> };
  const expectedPaths = Object.keys(integrityManifest.files).filter((relativePath) => /^tier-[0-4]\/[^/]+\.md$/.test(relativePath)).sort();
  const actualPaths = publishedSkills.map((skill) => skill.filePath.replace(/\\/g, "/").replace(/^\.\.\/registry\//, "")).sort();

  assert.deepEqual(actualPaths, expectedPaths, "Every packaged registry artifact must be represented by the checked-in integrity manifest and loaded exactly once.");

  for (const skill of publishedSkills) {
    assert.ok(skill.content.trim().length >= 100, `${skill.skillName} must have a substantive activation artifact.`);
    assert.match(skill.filePath.replace(/\\/g, "/"), /^\.\.\/registry\/tier-[0-4]\/.+\.md$/, `${skill.skillName} must resolve to a registry file.`);

    const resolved = await getSkill(skill.slug);
    assert.ok(resolved, `${skill.skillName} must resolve through its public slug.`);
    assert.equal(resolved.skillName, skill.skillName, `${skill.skillName} slug must resolve to the canonical skill.`);
    assert.equal(
      createHash("sha256").update(resolved.content, "utf8").digest("hex"),
      createHash("sha256").update(skill.content, "utf8").digest("hex"),
      `${skill.skillName} must load the same immutable artifact through direct resolution.`,
    );

    const artifact = await loadVerifiedSkillArtifact(skill.skillName);
    assert.ok(artifact, `${skill.skillName} source must match the committed registry integrity manifest.`);
    assert.equal(
      createHash("sha256").update(artifact.skill.content, "utf8").digest("hex"),
      artifact.sha256,
      `${skill.skillName} activation content must match its reported SHA-256 fingerprint.`,
    );
  }
});

test("registry source integrity detects changed bytes and missing manifest entries", () => {
  const rawContent = "---\nskill_name: example\n---\nBody\n";
  const expectedHash = createHash("sha256").update(rawContent, "utf8").digest("hex");
  const manifest = {
    schemaVersion: 1 as const,
    algorithm: "sha256-normalized-utf8-lf" as const,
    files: { "tier-0/example.md": expectedHash },
  };

  assert.equal(verifySkillSourceIntegrity("tier-0/example.md", rawContent, manifest), true);
  assert.equal(verifySkillSourceIntegrity("tier-0/example.md", rawContent.replace("Body", "Tampered"), manifest), false);
  assert.equal(verifySkillSourceIntegrity("tier-0/unlisted.md", rawContent, manifest), false);
  assert.equal(verifySkillSourceIntegrity("tier-0/example.md", rawContent.replace(/\n/g, "\r\n"), manifest), true);
});

test("database-only activation requires an exact linked reviewed artifact and matching Skill metadata", () => {
  const approvedContent = [
    "---",
    "skill_name: dynamic_skill",
    "display_name: Dynamic Skill",
    "version: 1.2.3",
    "tier: 2",
    "domain: Testing",
    "---",
    "# Dynamic Skill",
    "A substantive approved artifact with reproducible scope, boundaries, evidence handling, and recovery behavior.",
  ].join("\n");
  const approvedArtifactSha256 = createHash("sha256").update(approvedContent, "utf8").digest("hex");
  const source = {
    skillName: "dynamic_skill",
    displayName: "Dynamic Skill",
    version: "1.2.3",
    tier: 2,
    domain: "Testing",
    filePath: "mcp-submissions/dynamic_skill/SKILL.md",
    databaseContent: approvedContent,
    approvedContent,
    approvedArtifactSha256,
  };

  const artifact = createVerifiedDatabaseSkillArtifact(source);
  assert.ok(artifact);
  assert.equal(artifact.skill.skillName, "dynamic_skill");
  assert.equal(artifact.rawContent, approvedContent);

  assert.equal(createVerifiedDatabaseSkillArtifact({ ...source, databaseContent: approvedContent.replace("approved", "tampered") }), null);
  assert.equal(createVerifiedDatabaseSkillArtifact({ ...source, displayName: "Wrong Display Name" }), null);
  assert.equal(createVerifiedDatabaseSkillArtifact({ ...source, filePath: "../registry/tier-2/dynamic-skill.md" }), null);
  assert.equal(createVerifiedDatabaseSkillArtifact({ ...source, approvedArtifactSha256: "0".repeat(64) }), null);
});
