/**
 * SkillOS Labs Inc Platform — SDS Evolution Protocol Engine (BUILD-HH)
 *
 * Implements semantic versioning validation, backward compatibility checks,
 * and grace-period lifecycle management for the Skill Definition Standard (SDS).
 *
 * Rules (MID v12 Section 3):
 * - SDS v1.1.x (Patch): Editorial clarifications; zero structural changes.
 * - SDS v1.2.x (Minor): Optional components; 100% backward compatible.
 * - Required components in Minor updates grant existing skills a 90-day grace period.
 *   - During grace period: Activatable with a "needs update" badge.
 *   - After 90 days: Enters PROVISIONAL state (activatable, but hidden from default marketplace).
 * - SDS v2.0.0 (Major): Breaking architectural changes; migration required.
 */

export interface SdsVersion {
  major: number;
  minor: number;
  patch: number;
}

export type SdsCompatibilityStatus =
  | "COMPATIBLE"
  | "GRACE_PERIOD"
  | "PROVISIONAL"
  | "MIGRATION_REQUIRED"
  | "INCOMPATIBLE";

export interface SdsCompatibilityResult {
  status: SdsCompatibilityStatus;
  skillVersion: string;
  standardVersion: string;
  isActivatable: boolean;
  marketplaceVisible: boolean;
  requiresUpdate: boolean;
  graceDaysRemaining?: number;
  reasons: string[];
}

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Parses a semantic version string (e.g. "1.1.0", "v1.2", "1.1") into numeric components.
 */
export function parseSemVer(versionStr: string): SdsVersion | null {
  if (!versionStr) return null;
  const clean = versionStr.trim().replace(/^v/i, "");
  const parts = clean.split(".");
  if (parts.length < 2) return null;

  const major = parseInt(parts[0], 10);
  const minor = parseInt(parts[1], 10);
  const patch = parts.length > 2 ? parseInt(parts[2], 10) : 0;

  if (isNaN(major) || isNaN(minor) || isNaN(patch)) return null;
  return { major, minor, patch };
}

/**
 * Evaluates compatibility of a skill against the current platform standard.
 */
export function evaluateSdsCompatibility(
  skillSdsVersionStr: string,
  currentStandardVersionStr: string = "1.1.0",
  standardReleaseDate: Date = new Date("2026-09-01T00:00:00Z"),
  currentDate: Date = new Date()
): SdsCompatibilityResult {
  const skillVer = parseSemVer(skillSdsVersionStr);
  const standardVer = parseSemVer(currentStandardVersionStr);

  if (!skillVer || !standardVer) {
    return {
      status: "INCOMPATIBLE",
      skillVersion: skillSdsVersionStr,
      standardVersion: currentStandardVersionStr,
      isActivatable: false,
      marketplaceVisible: false,
      requiresUpdate: true,
      reasons: ["Malformed semantic version identifier."],
    };
  }

  // 1. Major Version Mismatch (e.g. v1.x skill against v2.0 standard)
  if (skillVer.major < standardVer.major) {
    return {
      status: "MIGRATION_REQUIRED",
      skillVersion: skillSdsVersionStr,
      standardVersion: currentStandardVersionStr,
      isActivatable: false,
      marketplaceVisible: false,
      requiresUpdate: true,
      reasons: [
        `Major standard version mismatch: skill uses SDS v${skillVer.major}, platform enforces SDS v${standardVer.major}. Architectural migration required.`,
      ],
    };
  }

  // 2. Future Skill Version against Older Standard
  if (skillVer.major > standardVer.major) {
    return {
      status: "INCOMPATIBLE",
      skillVersion: skillSdsVersionStr,
      standardVersion: currentStandardVersionStr,
      isActivatable: false,
      marketplaceVisible: false,
      requiresUpdate: false,
      reasons: [
        `Skill targets future SDS major version v${skillVer.major}. Platform upgrade required.`,
      ],
    };
  }

  // 3. Exact or Higher Minor Version in same Major
  if (skillVer.minor >= standardVer.minor) {
    return {
      status: "COMPATIBLE",
      skillVersion: skillSdsVersionStr,
      standardVersion: currentStandardVersionStr,
      isActivatable: true,
      marketplaceVisible: true,
      requiresUpdate: false,
      reasons: ["Skill conforms to current SDS specification."],
    };
  }

  // 4. Backward Compatibility: Minor version is older (e.g. v1.1 skill on v1.2 standard)
  // Calculate 90-day grace period from standard release
  const elapsedMs = currentDate.getTime() - standardReleaseDate.getTime();
  const remainingMs = NINETY_DAYS_MS - elapsedMs;
  const daysRemaining = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  if (elapsedMs <= NINETY_DAYS_MS) {
    // Within 90-day grace period
    return {
      status: "GRACE_PERIOD",
      skillVersion: skillSdsVersionStr,
      standardVersion: currentStandardVersionStr,
      isActivatable: true,
      marketplaceVisible: true,
      requiresUpdate: true,
      graceDaysRemaining: daysRemaining,
      reasons: [
        `Skill is authored for SDS v${skillVer.major}.${skillVer.minor}. Operating within 90-day grace period (${daysRemaining} days remaining) under SDS v${standardVer.major}.${standardVer.minor}.`,
      ],
    };
  }

  // Grace period expired: Enters PROVISIONAL state
  return {
    status: "PROVISIONAL",
    skillVersion: skillSdsVersionStr,
    standardVersion: currentStandardVersionStr,
    isActivatable: true,
    marketplaceVisible: false, // Hidden from default marketplace view
    requiresUpdate: true,
    graceDaysRemaining: 0,
    reasons: [
      `90-day grace period expired for SDS v${skillVer.major}.${skillVer.minor}. Skill remains activatable by direct reference but is relegated to PROVISIONAL status.`,
    ],
  };
}
