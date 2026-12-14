/**
 * lib/skill-reader.ts
 *
 * Reads packaged registry skills and verified human-approved database contributions.
 * Uses the shared YAML frontmatter parser for reliable metadata parsing.
 * Called server-side only (Node.js fs).
 *
 * Registry location: ../../registry/ (relative to platform root)
 * Packaged skills use committed .md files and an integrity manifest. Database-only
 * skills are executable only when their bytes match a linked, approved contribution.
 */

import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import { createHash } from "node:crypto";
import { parseMarkdownFrontmatter } from "./markdown-frontmatter";
import { prisma } from "./prisma";
import { batchGetSkillActivationCounts } from "./telemetry/activation-stream";
// Lazy import breaks the module-initialization cycle:
//   skill-reader (this file) → embedded-catalog-replica → skill-reader
// By deferring to an async import at call-site we eliminate the static edge.
async function getLocalReplica() {
  const m = await import("./local-replica/embedded-catalog-replica");
  return m.localReplica;
}

// Re-export from shared leaf so existing importers require no changes.
export type { AccessLevel, SkillStatus, TemperatureMode, SkillMeta } from "./types/skill-meta";
import type { AccessLevel, SkillStatus, TemperatureMode, SkillMeta } from "./types/skill-meta";
import { loadSkillManifest, type SkillManifest } from "./agent-passport/skill-manifest";

export interface SkillArtifact {
  skill: SkillMeta;
  sha256: string;
  sourceDigest?: string;
  /** Full raw file content including YAML frontmatter — used by SDS validator */
  rawContent: string;
  /** Companion Skill Manifest v2 machine-readable policy contract */
  manifest?: SkillManifest;
  /** SHA-256 digest of the companion manifest file */
  manifestSha256?: string;
}

interface SkillIntegrityManifest {
  schemaVersion: 1;
  algorithm: "sha256-normalized-utf8-lf";
  files: Record<string, string>;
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

/** Parse an exact Markdown artifact into SkillMeta without performing I/O. */
function parseSkillMarkdown(raw: string, filePath: string): SkillMeta | null {
  try {
    const { data, content } = parseMarkdownFrontmatter(raw);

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

    const rawLanguages = data.languages;
    const languages: string[] = rawLanguages
      ? (Array.isArray(rawLanguages)
        ? rawLanguages.map(String)
        : typeof rawLanguages === "string"
          ? rawLanguages.split(",").map((language: string) => language.trim()).filter(Boolean)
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
      languages,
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

/** Read and parse a single packaged .md file into SkillMeta. */
async function parseSkillFile(filePath: string): Promise<SkillMeta | null> {
  try {
    return parseSkillMarkdown(await fs.readFile(filePath, "utf-8"), filePath);
  } catch (err) {
    console.warn(`[skill-reader] Failed to read ${filePath}:`, err instanceof Error ? err.name : "unknown error");
    return null;
  }
}

// In-process cache: avoids repeated disk reads on every server render
let _cache: SkillMeta[] | null = null;
let _cacheTs = 0;
let integrityManifestCache: { root: string; manifest: SkillIntegrityManifest } | null = null;
const CACHE_TTL_MS = process.env.NODE_ENV === "production" ? 300_000 : 30_000;

function isSkillIntegrityManifest(value: unknown): value is SkillIntegrityManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<SkillIntegrityManifest>;
  if (candidate.schemaVersion !== 1 || candidate.algorithm !== "sha256-normalized-utf8-lf" ||
      !candidate.files || typeof candidate.files !== "object" || Array.isArray(candidate.files)) return false;
  return Object.entries(candidate.files).every(([file, hash]) =>
    // Allow both active tier paths (tier-X/name.md) and archived paths
    // (archive/tier-X/name.md) tracked for tamper-evidence provenance.
    /^(?:archive\/)?tier-[0-4]\/.+\.md$/.test(file) && typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash),
  );
}

/** Testable integrity primitive: the checked-in manifest covers source bytes after LF normalization. */
export function verifySkillSourceIntegrity(
  relativePath: string,
  rawContent: string,
  manifest: SkillIntegrityManifest,
): boolean {
  const expectedHash = manifest.files[relativePath.replace(/\\/g, "/")];
  if (!expectedHash) return false;
  const normalizedSource = rawContent.replace(/\r\n?/g, "\n");
  const actualHash = createHash("sha256").update(normalizedSource, "utf8").digest("hex");
  return actualHash === expectedHash;
}

export interface VerifiedDatabaseSkillSource {
  skillName: string;
  displayName: string;
  version: string;
  tier: number;
  domain: string;
  filePath: string;
  databaseContent: string;
  approvedContent: string | null;
  approvedArtifactSha256: string | null;
}

export function isPackagedRegistryPath(filePath: string): boolean {
  return /(?:^|[\\/])registry[\\/]tier-[0-4][\\/]/.test(filePath);
}

/**
 * Verify a DB-only skill against the exact human-approved contribution bytes.
 * A digest alone is insufficient: the persisted Skill.content must equal the
 * reviewed contribution, and frontmatter identity must match the Skill row.
 */
export function createVerifiedDatabaseSkillArtifact(source: VerifiedDatabaseSkillSource): SkillArtifact | null {
  if (
    !source.approvedContent
    || !source.approvedArtifactSha256
    || source.databaseContent !== source.approvedContent
    || source.databaseContent.length < 100
    || source.filePath.replace(/\\/g, "/") !== `mcp-submissions/${source.skillName}/SKILL.md`
  ) return null;

  const actualSourceHash = createHash("sha256").update(source.approvedContent, "utf8").digest("hex");
  if (actualSourceHash !== source.approvedArtifactSha256) return null;

  const skill = parseSkillMarkdown(source.approvedContent, source.filePath);
  if (
    !skill
    || skill.skillName !== source.skillName
    || skill.displayName !== source.displayName
    || skill.version !== source.version
    || skill.tier !== source.tier
    || skill.domain !== source.domain
  ) return null;

  return {
    skill,
    sha256: createHash("sha256").update(skill.content, "utf8").digest("hex"),
    sourceDigest: source.approvedArtifactSha256 ?? undefined,
    rawContent: source.approvedContent,
  };
}

async function loadSkillIntegrityManifest(registryRoot: string): Promise<SkillIntegrityManifest> {
  if (integrityManifestCache?.root === registryRoot) return integrityManifestCache.manifest;
  const manifestPath = path.join(registryRoot, "skill-integrity-manifest.json");
  const parsed: unknown = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  if (!isSkillIntegrityManifest(parsed)) {
    throw new Error("The registry integrity manifest has an unsupported or invalid schema.");
  }
  integrityManifestCache = { root: registryRoot, manifest: parsed };
  return parsed;
}

/** Load all skills from registry. Sorted tier ASC, name ASC. */
export async function getAllSkills(): Promise<SkillMeta[]> {
  const now = Date.now();
  if (_cache && now - _cacheTs < CACHE_TTL_MS) return _cache;

  // FS-26: Local-First Replica Fast Path
  // Serve packaged/filesystem-backed skills from the pre-compiled bundle replica.
  // This eliminates the high-frequency Neon catalog query that exhausted the
  // Oct 17 Singapore bandwidth cap (5.51 GB transferred for 47 MB stored).
  // The replica uses SWR caching + single-flight coalescing + 60s circuit breaker
  // so even if Neon is unreachable the catalog remains available from local bundles.
  const replicaSkills = await (await getLocalReplica()).getSkills();
  const skills: SkillMeta[] = [...replicaSkills];

  // The database is still needed for DB-only community contributions that have
  // verified provenance (contribution receipt + approved artifact SHA-256).
  // Filesystem-backed catalog skills are fully served by the replica above.
  if (process.env.DATABASE_URL) {
    try {
      const dbSkills = await prisma.skill.findMany({
      where: { status: { not: "deprecated" } },
      select: {
        id: true, skillName: true, displayName: true, version: true, status: true, domain: true,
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

    // Apply database governance metadata and activation counts to replica-served skills.
    // Also respect the featureFlag: if an admin has hidden a skill via the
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

    const filesystemNames = new Set(skills.flatMap((skill) => [
      skill.skillName,
      skill.skillName.replace(/-/g, "_"),
      skill.skillName.replace(/_/g, "-").toLowerCase(),
      skill.slug,
    ]));
    // Only DB-only contributed skills that are NOT in the replica
    const dbOnlyCandidates = dbSkills.filter((skill) =>
      !filesystemNames.has(skill.skillName)
      && !isPackagedRegistryPath(skill.filePath)
      && skill.featureFlag !== false,
    );
    const candidateDigests = [...new Set(dbOnlyCandidates.map((skill) =>
      createHash("sha256").update(skill.content, "utf8").digest("hex"),
    ))];
    const reviewedSourcesBySkillId = new Map<string, Array<{ sourceContent: string | null; artifactSha256: string | null }>>();
    if (dbOnlyCandidates.length > 0 && candidateDigests.length > 0) {
      const reviewedSources = await prisma.contribution.findMany({
        where: {
          skillId: { in: dbOnlyCandidates.map((skill) => skill.id) },
          status: "approved",
          reviewedBy: { not: null },
          artifactSha256: { in: candidateDigests },
        },
        orderBy: { updatedAt: "desc" },
        select: { skillId: true, sourceContent: true, artifactSha256: true },
      });
      for (const contribution of reviewedSources) {
        if (!contribution.skillId) continue;
        const sourceList = reviewedSourcesBySkillId.get(contribution.skillId) ?? [];
        sourceList.push({ sourceContent: contribution.sourceContent, artifactSha256: contribution.artifactSha256 });
        reviewedSourcesBySkillId.set(contribution.skillId, sourceList);
      }
    }

    // Add only DB-only skills whose exact bytes have a linked, reviewed receipt.
    for (const databaseSkill of dbOnlyCandidates) {
      if (databaseSkill.featureFlag === false) continue;
      const sourceDigest = createHash("sha256").update(databaseSkill.content, "utf8").digest("hex");
      const approvedSource = reviewedSourcesBySkillId.get(databaseSkill.id)?.find((candidate) =>
        candidate.artifactSha256 === sourceDigest && candidate.sourceContent === databaseSkill.content,
      );
      const verifiedArtifact = createVerifiedDatabaseSkillArtifact({
        skillName: databaseSkill.skillName,
        displayName: databaseSkill.displayName,
        version: databaseSkill.version,
        tier: databaseSkill.tier,
        domain: databaseSkill.domain,
        filePath: databaseSkill.filePath,
        databaseContent: databaseSkill.content,
        approvedContent: approvedSource?.sourceContent ?? null,
        approvedArtifactSha256: approvedSource?.artifactSha256 ?? null,
      });
      if (!verifiedArtifact) continue;

      const accessLevel = VALID_ACCESS.includes(databaseSkill.accessLevel as AccessLevel)
        ? (databaseSkill.accessLevel as AccessLevel)
        : "ordinary";
      const status = VALID_STATUS.includes(databaseSkill.status as SkillStatus)
        ? (databaseSkill.status as SkillStatus)
        : "experimental";

      verifiedArtifact.skill.status = status;
      verifiedArtifact.skill.accessLevel = accessLevel;
      verifiedArtifact.skill.subdomain = databaseSkill.subdomain;
      verifiedArtifact.skill.license = databaseSkill.license;
      verifiedArtifact.skill.tags = databaseSkill.verticalTags.split(",").map((tag) => tag.trim()).filter(Boolean);
      verifiedArtifact.skill.platforms = databaseSkill.platforms.split(",").map((platform) => platform.trim()).filter(Boolean);
      verifiedArtifact.skill.activationCount = databaseSkill.activationCount;
      skills.push(verifiedArtifact.skill);
    }
  } catch {
    // The registry stays available from source files when the database is down.
  }
  }

  skills.sort((a, b) => a.tier - b.tier || a.displayName.localeCompare(b.displayName));

  // FS-26: Hydrate activationCount from the local replica's cached aggregation.
  // localReplica.getActivationCounts() wraps prisma.skillActivation.groupBy() with a
  // 5-minute in-process TTL + single-flight coalescing + 60s circuit breaker.
  // This eliminates the raw groupBy round-trip on every cold getAllSkills() call
  // (was the #2 source of Neon Singapore bandwidth after the catalog findMany fix).
  try {
    const countMap = await (await getLocalReplica()).getActivationCounts();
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

  // Hydrate real-time numbers from the Redis Materialized Counters
  // (no Neon fallback here — activation-stream already uses redis-first with local delta buffer)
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
  if (!metadata || !isPackagedRegistryPath(metadata.filePath)) return null;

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

  // Check for companion Skill Manifest v2 policy contract
  const manifestFile = registryFile.replace(/\.md$/, ".manifest.yaml");
  let companionManifest: SkillManifest | undefined;
  let manifestSha256: string | undefined;
  try {
    const manifestResult = await loadSkillManifest(manifestFile);
    if (manifestResult.success) {
      companionManifest = manifestResult.manifest;
      const manifestBytes = await fs.readFile(manifestFile, "utf-8");
      manifestSha256 = createHash("sha256").update(manifestBytes, "utf8").digest("hex");
    }
  } catch {
    // Non-fatal if manifest is absent
  }

  return {
    skill,
    sha256,
    rawContent,
    manifest: companionManifest,
    manifestSha256,
  };
}

/** Load the canonical activation artifact and match its raw source to the committed integrity manifest. */
export async function loadVerifiedSkillArtifact(skillName: string): Promise<SkillArtifact | null> {
  const artifact = await loadSkillArtifact(skillName);
  if (artifact) {
    const registryRoot = resolveRegistryRoot();
    try {
      const manifest = await loadSkillIntegrityManifest(registryRoot);
      const filename = artifact.skill.filePath.replace(/\\/g, "/").split("/").pop();
      if (!filename) return null;
      const relativePath = `tier-${artifact.skill.tier}/${filename}`;
      const normalizedPath = relativePath.replace(/\\/g, "/");
      const verified = verifySkillSourceIntegrity(normalizedPath, artifact.rawContent, manifest);
      if (!verified) return null;
      artifact.sourceDigest = manifest.files[normalizedPath];
      return artifact;
    } catch (error) {
      console.error("[skill-reader] registry source integrity verification failed:", error instanceof Error ? error.message : "manifest unavailable");
      return null;
    }
  }

  return loadVerifiedDatabaseSkillArtifact(skillName);
}

async function loadVerifiedDatabaseSkillArtifact(skillName: string): Promise<SkillArtifact | null> {
  const normalized = skillName.replace(/-/g, "_");
  const hyphenated = skillName.replace(/_/g, "-");
  try {
    const databaseSkill = await prisma.skill.findFirst({
      where: {
        skillName: { in: [...new Set([skillName, normalized, hyphenated])] },
        featureFlag: true,
        status: { not: "deprecated" },
      },
      select: {
        id: true,
        skillName: true,
        displayName: true,
        version: true,
        tier: true,
        domain: true,
        subdomain: true,
        status: true,
        accessLevel: true,
        license: true,
        filePath: true,
        content: true,
        verticalTags: true,
        platforms: true,
        activationCount: true,
      },
    });
    if (!databaseSkill || isPackagedRegistryPath(databaseSkill.filePath)) return null;

    const sourceDigest = createHash("sha256").update(databaseSkill.content, "utf8").digest("hex");
    const approvedContribution = await prisma.contribution.findFirst({
      where: {
        skillId: databaseSkill.id,
        status: "approved",
        reviewedBy: { not: null },
        artifactSha256: sourceDigest,
      },
      orderBy: { updatedAt: "desc" },
      select: { sourceContent: true, artifactSha256: true },
    });

    const verifiedArtifact = createVerifiedDatabaseSkillArtifact({
      skillName: databaseSkill.skillName,
      displayName: databaseSkill.displayName,
      version: databaseSkill.version,
      tier: databaseSkill.tier,
      domain: databaseSkill.domain,
      filePath: databaseSkill.filePath,
      databaseContent: databaseSkill.content,
      approvedContent: approvedContribution?.sourceContent ?? null,
      approvedArtifactSha256: approvedContribution?.artifactSha256 ?? null,
    });
    if (!verifiedArtifact) return null;

    if (VALID_STATUS.includes(databaseSkill.status as SkillStatus)) {
      verifiedArtifact.skill.status = databaseSkill.status as SkillStatus;
    }
    if (VALID_ACCESS.includes(databaseSkill.accessLevel as AccessLevel)) {
      verifiedArtifact.skill.accessLevel = databaseSkill.accessLevel as AccessLevel;
    }
    verifiedArtifact.skill.subdomain = databaseSkill.subdomain;
    verifiedArtifact.skill.license = databaseSkill.license;
    verifiedArtifact.skill.tags = databaseSkill.verticalTags.split(",").map((tag) => tag.trim()).filter(Boolean);
    verifiedArtifact.skill.platforms = databaseSkill.platforms.split(",").map((platform) => platform.trim()).filter(Boolean);
    verifiedArtifact.skill.activationCount = databaseSkill.activationCount;
    return verifiedArtifact;
  } catch (error) {
    console.error("[skill-reader] database skill artifact verification failed:", error instanceof Error ? error.name : "unknown error");
    return null;
  }
}

/** Invalidate the in-memory cache (useful after registry edits in admin) */
export function invalidateSkillCache(): void {
  _cache = null;
  _cacheTs = 0;
  integrityManifestCache = null;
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
