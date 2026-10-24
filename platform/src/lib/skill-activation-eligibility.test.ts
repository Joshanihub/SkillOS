import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { AccessLevel, SkillArtifact, SkillMeta } from "./skill-reader";
import { resolveSkillActivation, type SkillActivationDatabaseRecord } from "./skill-activation-eligibility";

const SKILL_NAME = "example_skill";
const CONTENT = `# Example Skill\n\n${"A verified and substantive activation artifact with an explicit operational scope. ".repeat(3)}`;

function createArtifact(options: {
  status?: string;
  accessLevel?: string;
  filePath?: string;
  omitStatus?: boolean;
  omitVersion?: boolean;
  omitAccessLevel?: boolean;
} = {}): SkillArtifact {
  const status = options.status ?? "stable";
  const accessLevel = options.accessLevel ?? "ordinary";
  const statusLine = options.omitStatus ? "" : `status: ${status}\n`;
  const versionLine = options.omitVersion ? "" : "version: 1.0.0\n";
  const accessLevelLine = options.omitAccessLevel ? "" : `access_level: ${accessLevel}`;
  const rawContent = [
    "---",
    `skill_name: ${SKILL_NAME}`,
    "display_name: Example Skill",
    versionLine.trimEnd(),
    "tier: 0",
    "domain: Testing",
    statusLine.trimEnd(),
    accessLevelLine,
    "---",
    CONTENT,
  ].filter((line) => line !== "").join("\n");
  const skill = {
    skillName: SKILL_NAME,
    slug: "example-skill",
    displayName: "Example Skill",
    version: options.omitVersion ? "1.0.0" : "1.0.0",
    tier: 0,
    domain: "Testing",
    subdomain: null,
    status: (status === "draft" || status === "deprecated" ? status : "stable") as SkillMeta["status"],
    accessLevel: (accessLevel === "core" ? "ordinary" : accessLevel) as AccessLevel,
    temperatureMode: "balanced",
    vertical: null,
    tags: [],
    platforms: ["universal"],
    license: "MIT",
    filePath: options.filePath ?? "../registry/tier-0/example-skill-v1.0.0.md",
    content: CONTENT,
    description: "Example artifact for activation eligibility checks.",
    activationCount: 0,
  } satisfies SkillMeta;

  return {
    skill,
    sha256: createHash("sha256").update(CONTENT, "utf8").digest("hex"),
    rawContent,
  };
}

function publishedRecord(overrides: Partial<SkillActivationDatabaseRecord> = {}): SkillActivationDatabaseRecord {
  return {
    skillName: SKILL_NAME,
    featureFlag: true,
    status: "stable",
    accessLevel: "ordinary",
    ...overrides,
  };
}

test("DB publication metadata is authoritative and blocked or malformed rows never fall back", async () => {
  const blockedRecords: Array<[string, SkillActivationDatabaseRecord]> = [
    ["disabled", publishedRecord({ featureFlag: false })],
    ["draft", publishedRecord({ status: "draft" })],
    ["deprecated", publishedRecord({ status: "deprecated" })],
    ["missing feature flag", publishedRecord({ featureFlag: undefined })],
    ["missing status", publishedRecord({ status: undefined })],
    ["unknown status", publishedRecord({ status: "pending" })],
    ["invalid access level", publishedRecord({ accessLevel: "root" })],
    ["invalid skill name", publishedRecord({ skillName: "different_skill" })],
  ];

  for (const [label, record] of blockedRecords) {
    let artifactLoads = 0;
    const resolution = await resolveSkillActivation(SKILL_NAME, {
      findDatabaseRecords: async () => [record],
      loadVerifiedArtifact: async () => {
        artifactLoads += 1;
        return createArtifact();
      },
    });
    assert.equal(resolution.allowed, false, label);
    assert.equal(artifactLoads, 0, `${label} record must deny before any registry fallback`);
  }
});

test("ambiguous DB aliases and unavailable DB lookups fail closed", async () => {
  let artifactLoads = 0;
  const ambiguous = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [publishedRecord(), publishedRecord({ skillName: "example-skill" })],
    loadVerifiedArtifact: async () => {
      artifactLoads += 1;
      return createArtifact();
    },
  });
  assert.deepEqual(ambiguous, { allowed: false, reason: "database_metadata_ambiguous" });
  assert.equal(artifactLoads, 0);

  const unavailable = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => { throw new Error("database down"); },
    loadVerifiedArtifact: async () => {
      artifactLoads += 1;
      return createArtifact();
    },
  });
  assert.deepEqual(unavailable, { allowed: false, reason: "database_unavailable" });
  assert.equal(artifactLoads, 0);
});

test("a DB-absent fallback requires an explicitly publishable, integrity-matching packaged artifact", async () => {
  for (const status of ["stable", "experimental"] as const) {
    const artifact = createArtifact({ status });
    const resolution = await resolveSkillActivation(SKILL_NAME, {
      findDatabaseRecords: async () => [],
      loadVerifiedArtifact: async () => artifact,
    });
    assert.equal(resolution.allowed, true, `${status} packaged artifact should be eligible`);
    if (resolution.allowed) assert.equal(resolution.accessLevel, "ordinary");
  }

  const deniedArtifacts: Array<[string, SkillArtifact]> = [
    ["missing status", createArtifact({ omitStatus: true })],
    ["draft", createArtifact({ status: "draft" })],
    ["deprecated", createArtifact({ status: "deprecated" })],
    ["unknown status", createArtifact({ status: "pending" })],
    ["missing version", createArtifact({ omitVersion: true })],
    ["invalid access label", createArtifact({ accessLevel: "root" })],
    ["database-only source", createArtifact({ filePath: "mcp-submissions/example_skill/SKILL.md" })],
  ];
  for (const [label, artifact] of deniedArtifacts) {
    const resolution = await resolveSkillActivation(SKILL_NAME, {
      findDatabaseRecords: async () => [],
      loadVerifiedArtifact: async () => artifact,
    });
    assert.deepEqual(resolution, { allowed: false, reason: "artifact_invalid" }, label);
  }

  const defaultAccessArtifact = createArtifact({ omitAccessLevel: true });
  const defaultAccessResolution = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [],
    loadVerifiedArtifact: async () => defaultAccessArtifact,
  });
  assert.equal(defaultAccessResolution.allowed, true, "tier-derived access is allowed when it matches the established default");
  defaultAccessArtifact.skill.accessLevel = "premium";
  const mismatchedDefaultAccess = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [],
    loadVerifiedArtifact: async () => defaultAccessArtifact,
  });
  assert.deepEqual(mismatchedDefaultAccess, { allowed: false, reason: "artifact_invalid" });

  const corruptArtifact = createArtifact();
  corruptArtifact.sha256 = "0".repeat(64);
  const corruptResolution = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [],
    loadVerifiedArtifact: async () => corruptArtifact,
  });
  assert.deepEqual(corruptResolution, { allowed: false, reason: "artifact_invalid" });
});

test("missing artifacts are denied, and DB rows with no verified artifact remain unavailable", async () => {
  const absentSkill = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [],
    loadVerifiedArtifact: async () => null,
  });
  assert.deepEqual(absentSkill, { allowed: false, reason: "skill_not_found" });

  const unavailableDatabaseArtifact = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [publishedRecord()],
    loadVerifiedArtifact: async () => null,
  });
  assert.deepEqual(unavailableDatabaseArtifact, { allowed: false, reason: "artifact_unavailable" });
});

test("published DB access level controls entitlements while verified artifact content remains canonical", async () => {
  const resolution = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [publishedRecord({ status: "experimental", accessLevel: "premium" })],
    loadVerifiedArtifact: async () => createArtifact({ status: "stable" }),
  });

  assert.equal(resolution.allowed, true);
  if (resolution.allowed) {
    assert.equal(resolution.skillName, SKILL_NAME);
    assert.equal(resolution.accessLevel, "premium");
    assert.equal(resolution.artifact.skill.content, CONTENT);
  }
});

test("the established tier-0 `core` label has the ordinary access meaning", async () => {
  const resolution = await resolveSkillActivation(SKILL_NAME, {
    findDatabaseRecords: async () => [],
    loadVerifiedArtifact: async () => createArtifact({ accessLevel: "core" }),
  });
  assert.equal(resolution.allowed, true);
  if (resolution.allowed) assert.equal(resolution.accessLevel, "ordinary");
});
