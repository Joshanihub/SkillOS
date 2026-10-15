/**
 * lib/skill-reader.ts
 *
 * Reads and parses all skills from the SkillOS Labs Inc registry directory.
 * Uses gray-matter for reliable YAML frontmatter parsing.
 * Called server-side only (Node.js fs).
 *
 * Registry location: ../../registry/ (relative to platform root)
 * Source of truth: the .md files. DB stores ratings/activations only.
 */

import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import { createHash } from "node:crypto";
import matter from "gray-matter";
import { prisma } from "./prisma";
import { batchGetSkillActivationCounts } from "./telemetry/activation-stream";

export type AccessLevel = "ordinary" | "premium" | "enterprise_only";
export type SkillStatus = "stable" | "experimental" | "deprecated" | "draft";
export type TemperatureMode = "precise" | "balanced" | "creative";

export interface SkillMeta {
  skillName: string;
  slug: string;
  displayName: string;
  version: string;
  tier: number;
  domain: string;
  subdomain: string | null;
  status: SkillStatus;
  accessLevel: AccessLevel;
  temperatureMode: TemperatureMode;
  vertical: string | null;
  tags: string[];
  platforms: string[];  // models this skill has been validated against
  license: string;
  filePath: string;   // relative path to .md file, safe to display publicly
  content: string;   // markdown body, excluding frontmatter
  description: string;   // first substantive paragraph from body
  activationCount: number;   // injected from DB by callers; 0 here
}

export interface SkillArtifact {
  skill: SkillMeta;
  sha256: string;
  /** Full raw file content including YAML frontmatter — used by SDS validator */
  rawContent: string;
}

// Resolve the registry from an explicit deployment path first, then common local
// and serverless layouts. The first existing root is the canonical source.
function resolveRegistryRoot(): string {
  const candidates = [
    process.env.REGISTRY_PATH,
    path.resolve(process.cwd(), "registry"),
    path.resolve(process.cwd(), "..", "registry"),
    path.resolve(process.cwd(), "..", "..", "registry"),
  ].filter((candidate): candidate is string => Boolean(candidate));

  return candidates.find((candidate) => fsSync.existsSync(candidate)) ?? candidates[0];
}

const TIER_DIRS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

const VALID_ACCESS: AccessLevel[] = ["ordinary", "premium", "enterprise_only"];
const VALID_STATUS: SkillStatus[] = ["stable", "experimental", "deprecated", "draft"];
const VALID_TEMP: TemperatureMode[] = ["precise", "balanced", "creative"];

/** Default access level from tier (frontmatter overrides this) */
function defaultAccessLevel(tier: number): AccessLevel {
  if (tier <= 1) return "ordinary";
  if (tier <= 3) return "ordinary"; // Skills up to Tier 3 are free in SkillOS Labs Inc v2
  return "enterprise_only";
}

/** Extract the first substantive paragraph from markdown body */
function extractDescription(body: string): string {
  const lines = body.split(/\r?\n/);
  const paragraphLines: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    // Skip headings, horizontal rules, code blocks, YAML blocks, empty lines
    if (!t || t.startsWith("#") || t.startsWith("---") || t.startsWith("```") || t.startsWith("|")) {
      if (paragraphLines.length > 0) break;
      continue;
    }
    paragraphLines.push(t);
  }

  const raw = paragraphLines.join(" ").slice(0, 300);
  return raw || "No description available.";
}

/** Parse a single .md file into SkillMeta */
async function parseSkillFile(filePath: string): Promise<SkillMeta | null> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const { data, content } = matter(raw);

    // skill_name is required — skip files without it (e.g. README.md)
    if (!data.skill_name) return null;

    const tier = parseInt(String(data.tier ?? "0"), 10);
    const rawAccess = data.access_level as string | undefined;
    const rawStatus = data.status as string | undefined;
    const rawTemp = data.temperature_mode as string | undefined;

    const accessLevel: AccessLevel = VALID_ACCESS.includes(rawAccess as AccessLevel)
      ? (rawAccess as AccessLevel)
      : defaultAccessLevel(tier);

    const status: SkillStatus = VALID_STATUS.includes(rawStatus as SkillStatus)
      ? (rawStatus as SkillStatus)
      : "experimental";

    const temperatureMode: TemperatureMode = VALID_TEMP.includes(rawTemp as TemperatureMode)
      ? (rawTemp as TemperatureMode)
      : "balanced";

    const rawTags = data.tags;
    const tags: string[] = rawTags
      ? (typeof rawTags === "string"
        ? rawTags.split(",").map((t: string) => t.trim()).filter(Boolean)
        : Array.isArray(rawTags) ? rawTags.map(String) : [])
      : [];

    const rawPlatforms = data.platforms;
    const platforms: string[] = rawPlatforms
      ? (Array.isArray(rawPlatforms)
        ? rawPlatforms.map(String)
        : typeof rawPlatforms === "string"
          ? rawPlatforms.split(",").map((p: string) => p.trim()).filter(Boolean)
          : [])
      : [];

    return {
      skillName: String(data.skill_name),
      slug: String(data.skill_name).replace(/_/g, "-").toLowerCase(),
      displayName: String(data.display_name ?? data.skill_name).replace(/_/g, " "),
      version: String(data.version ?? "1.0.0"),
      tier,
      domain: String(data.domain ?? "General"),
      subdomain: data.subdomain ? String(data.subdomain) : null,
      status,
      accessLevel,
      temperatureMode,
      vertical: (() => {
        // Prefer explicit vertical_tags key (comma-separated string), fall back to legacy single `vertical:` key
        const rawVT = data.vertical_tags;
        if (rawVT) {
          return typeof rawVT === "string" ? rawVT.trim() : String(rawVT).trim();
        }
        return data.vertical ? String(data.vertical) : null;
      })(),
      tags,
      platforms,
      license: String(data.license ?? "Apache-2.0"),
      // Fix F1: Always store paths with forward slashes for cross-platform compatibility
      filePath: path.relative(process.cwd(), filePath).replace(/\\/g, '/'),
      content,
      description: extractDescription(content),
      activationCount: 0,
    };
  } catch (err) {
    console.warn(`[skill-reader] Failed to parse ${filePath}:`, err);
    return null;
  }
}

// In-process cache: avoids repeated disk reads on every server render
let _cache: SkillMeta[] | null = null;
let _cacheTs = 0;
const CACHE_TTL_MS = process.env.NODE_ENV === "production" ? 300_000 : 30_000;

/** Load all skills from registry. Sorted tier ASC, name ASC. */
export async function getAllSkills(): Promise<SkillMeta[]> {
  const now = Date.now();
  if (_cache && now - _cacheTs < CACHE_TTL_MS) return _cache;

  const skills: SkillMeta[] = [];
  const registryRoot = resolveRegistryRoot();

  for (const tierDir of TIER_DIRS) {
    const dirPath = path.join(/* turbopackIgnore: true */ registryRoot, tierDir);
    let files: string[];
    try {
      files = await fs.readdir(/* turbopackIgnore: true */ dirPath);
    } catch {
      continue; // Tier directory doesn't exist yet — skip gracefully
    }

    for (const file of files.filter(f => f.endsWith(".md") && f !== "README.md")) {
      const skill = await parseSkillFile(path.join(/* turbopackIgnore: true */ dirPath, file));
      if (skill && skill.status !== "deprecated") skills.push(skill);
    }
  }

  // Merge database overrides for accessLevel, status, and content, and include DB-created skills
  try {
    const dbSkills = await prisma.skill.findMany({
      where: { status: { not: "deprecated" } },
      select: {
        skillName: true, displayName: true, version: true, status: true, domain: true,
        subdomain: true, tier: true, accessLevel: true, license: true, filePath: true,
        content: true, verticalTags: true, platforms: true, activationCount: true, featureFlag: true,
      },
    });

    const dbMap = new Map<string, typeof dbSkills[number]>();
    for (const d of dbSkills) {
      dbMap.set(d.skillName, d);
      dbMap.set(d.skillName.replace(/-/g, "_"), d);
      dbMap.set(d.skillName.replace(/_/g, "-"), d);
    }

    // Apply database governance metadata and activation counts to filesystem skills.
    // Also respect the featureFlag: if an admin has hidden a filesystem skill via the
    // visibility toggle (featureFlag === false), exclude it from the public catalog.
    const hiddenByAdmin = new Set<string>();
    for (const skill of skills) {
      const override = dbMap.get(skill.skillName) ?? dbMap.get(skill.slug);
      if (override) {
        // P1 fix: respect admin visibility toggle for filesystem-backed skills
        if (override.featureFlag === false) {
          hiddenByAdmin.add(skill.skillName);
          continue;
        }
        if (VALID_ACCESS.includes(override.accessLevel as AccessLevel)) {
          skill.accessLevel = override.accessLevel as AccessLevel;
        }
        if (VALID_STATUS.includes(override.status as SkillStatus)) {
          skill.status = override.status as SkillStatus;
        }
        if (typeof override.activationCount === "number" && override.activationCount > 0) {
          skill.activationCount = override.activationCount;
        }
      }
    }
    // Remove skills whose featureFlag was set to false in the database
    if (hiddenByAdmin.size > 0) {
      skills.splice(0, skills.length, ...skills.filter(s => !hiddenByAdmin.has(s.skillName)));
    }

    // Add DB-only skills (e.g. MCP contributions or admin-created skills)
    for (const databaseSkill of dbSkills) {
      if (databaseSkill.featureFlag === false) continue;
      const alreadyExists = skills.some(
        (s) => s.skillName === databaseSkill.skillName || s.slug === databaseSkill.skillName.replace(/_/g, "-").toLowerCase()
      );
      if (alreadyExists) continue;

      const accessLevel = VALID_ACCESS.includes(databaseSkill.accessLevel as AccessLevel)
        ? (databaseSkill.accessLevel as AccessLevel)
        : "ordinary";
      const status = VALID_STATUS.includes(databaseSkill.status as SkillStatus)
        ? (databaseSkill.status as SkillStatus)
        : "experimental";

      skills.push({
        skillName: databaseSkill.skillName,
        slug: databaseSkill.skillName.replace(/_/g, "-").toLowerCase(),
        displayName: databaseSkill.displayName,
        version: databaseSkill.version,
        tier: databaseSkill.tier,
        domain: databaseSkill.domain,
        subdomain: databaseSkill.subdomain,
        status,
        accessLevel,
        temperatureMode: "balanced",
        vertical: null,
        tags: databaseSkill.verticalTags ? databaseSkill.verticalTags.split(",").map((tag) => tag.trim()).filter(Boolean) : [],
        platforms: databaseSkill.platforms ? databaseSkill.platforms.split(",").map((platform) => platform.trim()).filter(Boolean) : [],
        license: databaseSkill.license || "Apache-2.0",
        filePath: databaseSkill.filePath,
        content: databaseSkill.content,
        description: extractDescription(databaseSkill.content),
        activationCount: databaseSkill.activationCount,
      });
    }
  } catch {
    // The registry stays available from source files when the database is down.
  }

  skills.sort((a, b) => a.tier - b.tier || a.displayName.localeCompare(b.displayName));

  // Hydrate activationCount from the DB in a single aggregation query.
  // The filesystem is the source of truth for content; the DB tracks usage metrics.
  try {
    const counts = await prisma.skillActivation.groupBy({
      by: ["skillName"],
      _count: { skillName: true },
    });
    const countMap = new Map<string, number>();
    for (const c of counts) {
      countMap.set(c.skillName, c._count.skillName);
      countMap.set(c.skillName.replace(/-/g, "_"), c._count.skillName);
      countMap.set(c.skillName.replace(/_/g, "-"), c._count.skillName);
      countMap.set(c.skillName.toLowerCase(), c._count.skillName);
    }

    for (const skill of skills) {
      const fromActivations =
        countMap.get(skill.skillName) ??
        countMap.get(skill.slug) ??
        countMap.get(skill.skillName.toLowerCase()) ??
        0;
      skill.activationCount = Math.max(skill.activationCount ?? 0, fromActivations);
    }
  } catch {
    // DB unavailable (e.g. during build) — leave counts at current value, do not crash
  }

  // Hydrate real-time numbers from the Event Streaming Telemetry Buffer & Materialized Redis Counters
  // Decouples read paths from DB lock contention and shows live in-flight activations
  try {
    const telemetryCounts = await batchGetSkillActivationCounts(skills.map((s) => s.skillName));
    for (const skill of skills) {
      const liveCount = telemetryCounts.get(skill.skillName) ?? telemetryCounts.get(skill.slug) ?? 0;
      if (liveCount > (skill.activationCount ?? 0)) {
        skill.activationCount = liveCount;
      }
    }
  } catch {
    // Non-fatal fallback
  }


  _cache = skills;
  _cacheTs = now;
  return skills;
}

/** Get a single skill by name (supports both underscore and hyphen variants) */
export async function getSkill(skillName: string): Promise<SkillMeta | null> {
  const all = await getAllSkills();
  const normalized = skillName.replace(/-/g, "_");
  const hyphenated = skillName.replace(/_/g, "-");
  return (
    all.find(
      s =>
        s.skillName === normalized ||
        s.skillName === skillName ||
        s.skillName === hyphenated ||
        s.slug === skillName ||
        s.slug === hyphenated
    ) ?? null
  );
}

/** Return the SHA-256 fingerprint of the canonical activation body. */
export async function getSkillArtifactSha256(skillName: string): Promise<string | null> {
  const artifact = await loadSkillArtifact(skillName);
  return artifact?.sha256 ?? null;
}

/** Load the exact immutable artifact returned by activation and fingerprint it. */
export async function loadSkillArtifact(skillName: string): Promise<SkillArtifact | null> {
  const metadata = await getSkill(skillName);
  if (!metadata || !/^\.?[./\\]*registry[\\/]tier-[0-4][\\/]/.test(metadata.filePath)) return null;

  // Fix F1: Normalize path separators for cross-platform compatibility
  // Windows stores backslashes in filePath, but Linux needs forward slashes for path.basename()
  const normalizedPath = metadata.filePath.replace(/\\/g, '/');
  const filename = normalizedPath.split('/').pop() || '';

  const registryFile = path.join(
    resolveRegistryRoot(),
    `tier-${metadata.tier}`,
    filename,
  );
  const skill = await parseSkillFile(registryFile);
  if (!skill || skill.skillName !== metadata.skillName || skill.content.trim().length < 100) return null;

  // Read the raw file (includes YAML frontmatter) for SDS validation
  const rawContent = await fs.readFile(registryFile, "utf-8");
  const sha256 = createHash("sha256").update(skill.content, "utf8").digest("hex");
  return {
    skill,
    sha256,
    rawContent,
  };
}

/** Load the canonical activation artifact and verify the returned body hash. */
export async function loadVerifiedSkillArtifact(skillName: string): Promise<SkillArtifact | null> {
  const artifact = await loadSkillArtifact(skillName);
  if (!artifact) return null;

  const returnedHash = createHash("sha256")
    .update(artifact.skill.content, "utf8")
    .digest("hex");
  return returnedHash === artifact.sha256 ? artifact : null;
}

/** Invalidate the in-memory cache (useful after registry edits in admin) */
export function invalidateSkillCache(): void {
  _cache = null;
  _cacheTs = 0;
}

// ── Filter helpers ──────────────────────────────────────────────────────────

export async function getSkillsByTier(tier: number): Promise<SkillMeta[]> {
  return (await getAllSkills()).filter(s => s.tier === tier);
}

export async function getSkillsByDomain(domain: string): Promise<SkillMeta[]> {
  return (await getAllSkills()).filter(
    s => s.domain.toLowerCase() === domain.toLowerCase()
  );
}

export async function getFeaturedSkills(limit = 6): Promise<SkillMeta[]> {
  const all = await getAllSkills();
  // Featured = stable + diverse tiers (pick top N stable skills)
  return all.filter(s => s.status === "stable").slice(0, limit);
}

export async function searchSkills(query: string): Promise<SkillMeta[]> {
  if (!query.trim()) return getAllSkills();
  const q = query.toLowerCase();
  const all = await getAllSkills();
  return all.filter(s =>
    s.displayName.toLowerCase().includes(q) ||
    s.description.toLowerCase().includes(q) ||
    s.domain.toLowerCase().includes(q) ||
    s.tags.some(t => t.toLowerCase().includes(q))
  );
}
