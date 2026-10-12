import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { getAllSkills, getSkill, loadVerifiedSkillArtifact } from "./skill-reader";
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

  assert.ok(publishedSkills.length >= 53, `The published filesystem registry contains at least 53 active skills (found: ${publishedSkills.length}).`);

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
    assert.ok(artifact, `${skill.skillName} must pass the activation integrity check.`);
    assert.equal(
      createHash("sha256").update(artifact.skill.content, "utf8").digest("hex"),
      artifact.sha256,
      `${skill.skillName} activation content must match its reported SHA-256 fingerprint.`,
    );
  }
});
