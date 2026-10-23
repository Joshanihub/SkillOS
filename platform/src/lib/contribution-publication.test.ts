import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { prisma } from "./prisma";
import {
  ContributionReviewError,
  matchesReviewedPackagedSource,
  planPublication,
  reviewContribution,
  type ContributionArtifact,
} from "./contribution-publication";
import { invalidateSkillCache, loadVerifiedSkillArtifact } from "./skill-reader";

const SDS_SECTION_HEADERS = [
  "## Component 2 — Professional Identity",
  "## Component 3 — Knowledge Taxonomy",
  "## Component 4 — Capability Boundaries",
  "## Component 5 — Decision Engine",
  "## Component 6 — Constraint Matrix",
  "## Component 7 — Failure Mode Library",
  "## Component 8 — Quality Gates",
  "## Component 9 — Output Templates",
  "## Component 10 — Ethical Constraint Layer",
  "## Component 11 — Safety Layer",
  "## Component 12 — Collaboration Contract",
  "## Component 13 — Validation Record",
];

function reviewedArtifact(skillName: string, displayName: string): string {
  const frontmatter = [
    "---",
    `skill_name: ${skillName}`,
    `display_name: ${displayName}`,
    "version: 1.0.0",
    "tier: 2",
    "domain: Software assurance",
    "---",
  ].join("\n");
  const components = SDS_SECTION_HEADERS.map((heading, index) => {
    const body = heading.includes("Safety Layer")
      ? `Component ${index + 2} requires refusal of unsafe requests, explicit boundaries, and escalation when evidence is insufficient for ${skillName}.`
      : `Component ${index + 2} defines its own scope, inputs, decision checks, failure signals, and recovery steps for ${skillName}.`;
    return `${heading}\n${body}`;
  });
  return `${frontmatter}\n\n${components.join("\n\n")}`;
}

function artifactContribution(skillName: string, sourceContent: string, artifactSha256: string | null = null): ContributionArtifact {
  return {
    id: "test-contribution",
    type: "studio_submission",
    status: "pending",
    skillName,
    sourceContent,
    artifactSha256: artifactSha256 ?? createHash("sha256").update(sourceContent, "utf8").digest("hex"),
    skillId: null,
    prUrl: null,
  };
}

test("publication planner admits database-only artifacts and enforces digest and metadata boundaries", () => {
  const sourceContent = reviewedArtifact("publication_plan_test", "Publication Plan Test");
  const contribution = artifactContribution("publication_plan_test", sourceContent);
  const plan = planPublication(contribution, new Set(), null);
  assert.equal(plan.status, "published");
  assert.equal(plan.filePath, "mcp-submissions/publication_plan_test/SKILL.md");

  assert.throws(
    () => planPublication(artifactContribution("publication_plan_test", sourceContent, "0".repeat(64)), new Set(), null),
    (error: unknown) => error instanceof ContributionReviewError && error.code === "ARTIFACT_DIGEST_MISMATCH",
  );
  assert.throws(
    () => planPublication(contribution, new Set(), null, {
      displayName: "Wrong title",
      domain: "Software assurance",
      tier: 2,
      version: "1.0.0",
    }),
    (error: unknown) => error instanceof ContributionReviewError && error.code === "PUBLISH_METADATA_MISMATCH",
  );

  const packagedPlan = planPublication(contribution, new Set(["publication_plan_test"]), null);
  assert.equal(packagedPlan.status, "source_release_required");
});

test("packaged release matching normalizes line endings but not artifact content", () => {
  const submitted = "---\nskill_name: source_check\n---\nbody\n";
  assert.equal(matchesReviewedPackagedSource(submitted, submitted.replace(/\n/g, "\r\n")), true);
  assert.equal(matchesReviewedPackagedSource(submitted, submitted.replace("body", "changed body")), false);
});

test("Studio approval atomically publishes a database-only skill and creates an exact executable artifact", async () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 14);
  const skillName = `publication_e2e_${suffix}`;
  const displayName = `Publication E2E ${suffix}`;
  const userId = `publication-e2e-${suffix}`;
  const userEmail = `${userId}@example.invalid`;
  const sourceContent = reviewedArtifact(skillName, displayName);
  const artifactSha256 = createHash("sha256").update(sourceContent, "utf8").digest("hex");
  let contributionId: string | null = null;
  let skillId: string | null = null;

  try {
    await prisma.user.create({ data: { id: userId, email: userEmail, name: "Disposable publication E2E" } });
    const contribution = await prisma.contribution.create({
      data: {
        userId,
        type: "studio_submission",
        status: "pending",
        skillName,
        description: "Disposable local database-backed publication test.",
        sourceContent,
        artifactSha256,
        securityReport: JSON.stringify({ testFixture: true }),
      },
    });
    contributionId = contribution.id;

    const result = await reviewContribution({ contributionId, reviewerId: userId, action: "approve" });
    assert.equal(result.reviewApplied, true);
    assert.equal(result.status, "approved");
    assert.equal(result.publicationStatus, "published");
    assert.ok(result.skillId);
    skillId = result.skillId;

    const [publishedSkill, reviewedContribution, auditCount] = await Promise.all([
      prisma.skill.findUnique({ where: { id: result.skillId! } }),
      prisma.contribution.findUnique({ where: { id: contributionId } }),
      prisma.adminAuditLog.count({ where: { adminId: userId, action: "contribution.published", targetId: result.skillId! } }),
    ]);
    assert.equal(publishedSkill?.content, sourceContent);
    assert.equal(publishedSkill?.filePath, `mcp-submissions/${skillName}/SKILL.md`);
    assert.equal(reviewedContribution?.status, "approved");
    assert.equal(reviewedContribution?.skillId, result.skillId);
    assert.equal(reviewedContribution?.artifactSha256, artifactSha256);
    assert.equal(auditCount, 1);

    invalidateSkillCache();
    const executableArtifact = await loadVerifiedSkillArtifact(skillName);
    assert.equal(executableArtifact?.rawContent, sourceContent);
    assert.equal(executableArtifact?.skill.skillName, skillName);

    const retry = await reviewContribution({ contributionId, reviewerId: userId, action: "approve" });
    assert.equal(retry.reviewApplied, false);
    assert.equal(retry.publicationStatus, "already_published");
    assert.equal(await prisma.adminAuditLog.count({ where: { adminId: userId, action: "contribution.published", targetId: result.skillId! } }), 1);
  } finally {
    await prisma.$transaction(async (transaction) => {
      await transaction.adminAuditLog.deleteMany({ where: { adminId: userId } });
      if (contributionId) await transaction.contribution.deleteMany({ where: { id: contributionId } });
      if (skillId) await transaction.skill.deleteMany({ where: { id: skillId } });
      await transaction.user.deleteMany({ where: { id: userId } });
    }, { maxWait: 15_000, timeout: 30_000 });
    invalidateSkillCache();
  }
});

test("an invalid artifact digest leaves the contribution pending and publishes no skill", async () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 14);
  const skillName = `publication_bad_digest_${suffix}`;
  const userId = `publication-digest-e2e-${suffix}`;
  const sourceContent = reviewedArtifact(skillName, `Bad Digest ${suffix}`);
  let contributionId: string | null = null;

  try {
    await prisma.user.create({ data: { id: userId, email: `${userId}@example.invalid`, name: "Disposable digest E2E" } });
    const contribution = await prisma.contribution.create({
      data: {
        userId,
        type: "studio_submission",
        status: "pending",
        skillName,
        description: "Disposable digest failure check.",
        sourceContent,
        artifactSha256: "0".repeat(64),
      },
    });
    contributionId = contribution.id;

    await assert.rejects(
      reviewContribution({ contributionId, reviewerId: userId, action: "approve" }),
      (error: unknown) => error instanceof ContributionReviewError && error.code === "ARTIFACT_DIGEST_MISMATCH",
    );
    const [storedContribution, skill, reviewAuditCount] = await Promise.all([
      prisma.contribution.findUnique({ where: { id: contributionId } }),
      prisma.skill.findUnique({ where: { skillName } }),
      prisma.adminAuditLog.count({ where: { adminId: userId, targetType: "contribution", targetId: contributionId } }),
    ]);
    assert.equal(storedContribution?.status, "pending");
    assert.equal(skill, null);
    assert.equal(reviewAuditCount, 0);
  } finally {
    await prisma.$transaction(async (transaction) => {
      await transaction.adminAuditLog.deleteMany({ where: { adminId: userId } });
      if (contributionId) await transaction.contribution.deleteMany({ where: { id: contributionId } });
      await transaction.skill.deleteMany({ where: { skillName } });
      await transaction.user.deleteMany({ where: { id: userId } });
    }, { maxWait: 15_000, timeout: 30_000 });
  }
});
