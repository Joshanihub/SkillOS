import { createHash } from "node:crypto";
import { parseMarkdownFrontmatter } from "./markdown-frontmatter";
import { isPackagedRegistryPath, type AccessLevel, type SkillArtifact } from "./skill-reader";

const ACTIVATABLE_STATUSES = new Set(["stable", "experimental"]);
const ACCESS_LEVELS = new Set<AccessLevel>(["ordinary", "premium", "enterprise_only"]);
const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/;

export interface SkillActivationDatabaseRecord {
  skillName: unknown;
  featureFlag: unknown;
  status: unknown;
  accessLevel: unknown;
}

export type SkillActivationDenial =
  | "invalid_skill_name"
  | "database_unavailable"
  | "database_metadata_invalid"
  | "database_metadata_ambiguous"
  | "not_publishable"
  | "skill_not_found"
  | "artifact_unavailable"
  | "artifact_invalid";

export type SkillActivationResolution =
  | {
      allowed: true;
      skillName: string;
      accessLevel: AccessLevel;
      artifact: SkillArtifact;
    }
  | { allowed: false; reason: SkillActivationDenial };

export interface SkillActivationResolverDependencies {
  findDatabaseRecords: (skillNameAliases: string[]) => Promise<unknown>;
  loadVerifiedArtifact: (skillName: string) => Promise<SkillArtifact | null>;
}

function canonicalizeSkillName(skillName: string): string {
  return skillName.toLowerCase().replace(/-/g, "_");
}

export function getSkillActivationNameAliases(skillName: string): string[] {
  const normalized = skillName.replace(/-/g, "_");
  const hyphenated = skillName.replace(/_/g, "-");
  return [...new Set([skillName, normalized, hyphenated])];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isAccessLevel(value: unknown): value is AccessLevel {
  return typeof value === "string" && ACCESS_LEVELS.has(value as AccessLevel);
}

function isSkillStatus(value: unknown): value is "stable" | "experimental" {
  return typeof value === "string" && ACTIVATABLE_STATUSES.has(value);
}

function validateDatabaseRecord(
  record: unknown,
  canonicalRequestedName: string,
): { allowed: true; accessLevel: AccessLevel } | { allowed: false; reason: SkillActivationDenial } {
  if (!isRecord(record)) return { allowed: false, reason: "database_metadata_invalid" };
  if (typeof record.skillName !== "string" || !SKILL_NAME_PATTERN.test(record.skillName)) {
    return { allowed: false, reason: "database_metadata_invalid" };
  }
  if (canonicalizeSkillName(record.skillName) !== canonicalRequestedName) {
    return { allowed: false, reason: "database_metadata_invalid" };
  }
  if (record.featureFlag === false) return { allowed: false, reason: "not_publishable" };
  if (record.featureFlag !== true) return { allowed: false, reason: "database_metadata_invalid" };
  if (record.status === "draft" || record.status === "deprecated") {
    return { allowed: false, reason: "not_publishable" };
  }
  if (!isSkillStatus(record.status) || !isAccessLevel(record.accessLevel)) {
    return { allowed: false, reason: "database_metadata_invalid" };
  }
  return { allowed: true, accessLevel: record.accessLevel };
}

function isExplicitlyPublishableArtifact(
  artifact: SkillArtifact,
  canonicalRequestedName: string,
): boolean {
  if (!isRecord(artifact) || !isRecord(artifact.skill)) return false;
  const skill = artifact.skill;
  if (
    typeof skill.skillName !== "string"
    || !SKILL_NAME_PATTERN.test(skill.skillName)
    || canonicalizeSkillName(skill.skillName) !== canonicalRequestedName
    || !isSkillStatus(skill.status)
    || !isAccessLevel(skill.accessLevel)
    || typeof skill.filePath !== "string"
    || typeof skill.content !== "string"
    || skill.content.trim().length < 100
    || typeof artifact.rawContent !== "string"
    || !/^[a-f0-9]{64}$/.test(artifact.sha256)
    || createHash("sha256").update(skill.content, "utf8").digest("hex") !== artifact.sha256
  ) return false;

  let metadata: Record<string, unknown>;
  try {
    metadata = parseMarkdownFrontmatter(artifact.rawContent).data;
  } catch {
    return false;
  }

  if (
    typeof metadata.skill_name !== "string"
    || canonicalizeSkillName(metadata.skill_name) !== canonicalRequestedName
    || typeof metadata.version !== "string"
    || metadata.version.trim().length === 0
    || metadata.version !== skill.version
    || !Number.isInteger(Number(metadata.tier))
    || Number(metadata.tier) !== skill.tier
    || !isSkillStatus(metadata.status)
  ) return false;

  // `core` is the existing tier-0 registry spelling for ordinary access. Keep
  // that explicit legacy mapping; unknown access labels are not publishable.
  const rawAccessLevel = metadata.access_level;
  if (rawAccessLevel !== undefined && rawAccessLevel !== "core" && !isAccessLevel(rawAccessLevel)) return false;
  if (rawAccessLevel === "core" && skill.accessLevel !== "ordinary") return false;
  if (isAccessLevel(rawAccessLevel) && rawAccessLevel !== skill.accessLevel) return false;
  if (rawAccessLevel === undefined) {
    const tierDefault: AccessLevel = Number(metadata.tier) <= 3 ? "ordinary" : "enterprise_only";
    if (skill.accessLevel !== tierDefault) return false;
  }

  return true;
}

/**
 * Resolve activation eligibility before authorization quota reservation or any
 * activation telemetry. Existing DB rows are authoritative, including rows
 * that are disabled or malformed; only a verified packaged artifact may use
 * the no-row fallback.
 */
export async function resolveSkillActivation(
  requestedSkillName: unknown,
  dependencies: SkillActivationResolverDependencies,
): Promise<SkillActivationResolution> {
  if (typeof requestedSkillName !== "string" || !SKILL_NAME_PATTERN.test(requestedSkillName)) {
    return { allowed: false, reason: "invalid_skill_name" };
  }

  const canonicalRequestedName = canonicalizeSkillName(requestedSkillName);
  let records: unknown;
  try {
    records = await dependencies.findDatabaseRecords(getSkillActivationNameAliases(requestedSkillName));
  } catch {
    return { allowed: false, reason: "database_unavailable" };
  }
  if (!Array.isArray(records)) return { allowed: false, reason: "database_metadata_invalid" };
  if (records.length > 1) return { allowed: false, reason: "database_metadata_ambiguous" };

  let databaseAccessLevel: AccessLevel | null = null;
  if (records.length === 1) {
    const databaseDecision = validateDatabaseRecord(records[0], canonicalRequestedName);
    if (!databaseDecision.allowed) return databaseDecision;
    databaseAccessLevel = databaseDecision.accessLevel;
  }

  let artifact: SkillArtifact | null;
  try {
    artifact = await dependencies.loadVerifiedArtifact(requestedSkillName);
  } catch {
    return { allowed: false, reason: "artifact_unavailable" };
  }
  if (!artifact) {
    return { allowed: false, reason: records.length === 0 ? "skill_not_found" : "artifact_unavailable" };
  }
  if (!isExplicitlyPublishableArtifact(artifact, canonicalRequestedName)) {
    return { allowed: false, reason: "artifact_invalid" };
  }

  if (records.length === 0 && !isPackagedRegistryPath(artifact.skill.filePath)) {
    return { allowed: false, reason: "artifact_invalid" };
  }

  return {
    allowed: true,
    skillName: artifact.skill.skillName,
    accessLevel: databaseAccessLevel ?? artifact.skill.accessLevel,
    artifact,
  };
}
