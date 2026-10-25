/**
 * SkillOS Labs Inc MCP Runtime — Skill Registry Loader
 *
 * Dynamically reads all .md files from registry/tier-N/ and registry/archive/
 * Parses YAML frontmatter for metadata.
 * Detects the required SDS metadata plus 12 body section headings.
 * Does NOT import the full YAML library — uses regex on the frontmatter block
 * to avoid heavy dependencies and keep the server lean.
 */

import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { ParsedSkill, SkillMetadata, SkillRegistry } from "./types.js";
import { SDS_COMPONENT_HEADERS, type BodyComponentKey } from "./sds-spec-generated.js";

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTIVE_TIERS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];
const VALID_ACCESS_LEVELS = ["ordinary", "premium", "enterprise_only"] as const;

// ─── YAML Frontmatter Parser ──────────────────────────────────────────────────

type RawSkillMetadata = Partial<SkillMetadata> & { vertical?: unknown; vertical_tags?: unknown };

function parseFrontmatter(content: string): { metadata: RawSkillMetadata; body: string; hasFrontmatter: boolean } {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { metadata: {}, body: content, hasFrontmatter: false };

  const yamlBlock = match[1];
  const body = content.slice(match[0].length);
  const metadata: Record<string, unknown> = {};

  for (const line of yamlBlock.split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim();
    const rawValue = line.slice(colonIdx + 1).trim();

    if (!key || key.startsWith("#")) continue;

    // Arrays: [a, b, c] or []
    if (rawValue.startsWith("[") && rawValue.endsWith("]")) {
      const inner = rawValue.slice(1, -1).trim();
      metadata[key] = inner
        ? inner.split(",").map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
        : [];
    }
    // Numbers
    else if (/^\d+(\.\d+)?$/.test(rawValue)) {
      metadata[key] = parseFloat(rawValue);
    }
    // Booleans
    else if (rawValue === "true" || rawValue === "false") {
      metadata[key] = rawValue === "true";
    }
    // Strings (strip optional quotes)
    else {
      metadata[key] = rawValue.replace(/^['"]|['"]$/g, "");
    }
  }

  return { metadata: metadata as RawSkillMetadata, body, hasFrontmatter: true };
}

export function resolveSkillAccessLevel(rawAccessLevel: unknown, tier: number): SkillMetadata["access_level"] {
  if (rawAccessLevel === undefined || rawAccessLevel === null || rawAccessLevel === "") {
    return tier <= 3 ? "ordinary" : "enterprise_only";
  }
  return typeof rawAccessLevel === "string" &&
    VALID_ACCESS_LEVELS.includes(rawAccessLevel as typeof VALID_ACCESS_LEVELS[number])
    ? rawAccessLevel as SkillMetadata["access_level"]
    : "invalid";
}

function hasRequiredMetadataFields(metadata: RawSkillMetadata, hasFrontmatter: boolean): boolean {
  const hasDomain = (typeof metadata.domain === "string" && metadata.domain.trim().length > 0) ||
    (typeof metadata.vertical === "string" && metadata.vertical.trim().length > 0) ||
    (Array.isArray(metadata.vertical_tags) && metadata.vertical_tags.some((tag) => typeof tag === "string" && tag.trim().length > 0));
  return hasFrontmatter &&
    typeof metadata.skill_name === "string" && metadata.skill_name.trim().length > 0 &&
    typeof metadata.version === "string" && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(metadata.version.trim()) &&
    typeof metadata.tier === "number" && Number.isInteger(metadata.tier) && metadata.tier >= 0 && metadata.tier <= 4 &&
    hasDomain;
}

export function hasValidSkillMetadata(content: string): boolean {
  const { metadata, hasFrontmatter } = parseFrontmatter(content);
  return hasRequiredMetadataFields(metadata, hasFrontmatter);
}

// ─── SDS Component Detector ───────────────────────────────────────────────────

export function detectComponents(content: string, metadataPresent = hasValidSkillMetadata(content)): ParsedSkill["components"] {
  const result = { metadata: metadataPresent } as ParsedSkill["components"];
  for (const [key, pattern] of Object.entries(SDS_COMPONENT_HEADERS)) {
    result[key as keyof ParsedSkill["components"]] = pattern.test(content);
  }
  return result;
}

export function extractSDSSection(content: string, component: BodyComponentKey): string {
  return extractSection(content, SDS_COMPONENT_HEADERS[component]);
}

export function verifySkillSourceIntegrity(relativePath: string, content: string, manifest: Record<string, string>): boolean {
  const expectedHash = manifest[relativePath.replace(/\\/g, "/")];
  if (!expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash)) return false;
  const normalizedContent = content.replace(/\r\n?/g, "\n");
  const actualHash = createHash("sha256").update(normalizedContent, "utf8").digest("hex");
  return actualHash === expectedHash;
}

// ─── Section Extractor ────────────────────────────────────────────────────────

function extractSection(content: string, pattern: RegExp): string {
  const match = content.match(pattern);
  if (!match || match.index === undefined) return "";

  const start = match.index;
  // Find the next ## heading after this one
  const rest = content.slice(start + match[0].length);
  const nextHeading = rest.search(/^## /m);

  if (nextHeading === -1) return content.slice(start);
  return content.slice(start, start + match[0].length + nextHeading);
}

// ─── Single File Parser ───────────────────────────────────────────────────────

async function parseSkillFile(
  filePath: string,
  isArchived: boolean
): Promise<ParsedSkill | null> {
  const fileName = path.basename(filePath);
  if (!fileName.endsWith(".md") || fileName === "README.md") return null;

  let content: string;
  try {
    content = await fs.readFile(filePath, "utf-8");
  } catch {
    process.stderr.write(`[SkillOS Labs Inc] Warning: Could not read ${filePath}\n`);
    return null;
  }

  const { metadata: rawMeta, hasFrontmatter } = parseFrontmatter(content);
  const tierValue = rawMeta.tier ?? 1;
  const tier = typeof tierValue === "number" && Number.isInteger(tierValue) && tierValue >= 0 && tierValue <= 4
    ? tierValue as 0 | 1 | 2 | 3 | 4
    : 1;
  const metadataPresent = hasRequiredMetadataFields(rawMeta, hasFrontmatter);

  const metadata: SkillMetadata = {
    skill_name: rawMeta.skill_name || fileName.replace(/\.md$/, "").replace(/-v\d+\.\d+\.\d+$/, "").replace(/-/g, "_"),
    display_name: rawMeta.display_name || rawMeta.skill_name || fileName,
    version: rawMeta.version || "1.0.0",
    status: (rawMeta.status as SkillMetadata["status"]) || "stable",
    domain: rawMeta.domain || "general",
    subdomain: rawMeta.subdomain || "",
    tier,
    access_level: resolveSkillAccessLevel(rawMeta.access_level, tier),
    license: rawMeta.license || "MIT",
    created: rawMeta.created || "",
    last_reviewed: rawMeta.last_reviewed || "",
    languages: Array.isArray(rawMeta.languages) ? rawMeta.languages : [],
    platforms: Array.isArray(rawMeta.platforms) ? rawMeta.platforms : [],
    temperature_mode: (rawMeta.temperature_mode as SkillMetadata["temperature_mode"]) || "balanced",
    confidence_threshold: typeof rawMeta.confidence_threshold === "number" ? rawMeta.confidence_threshold : 0.8,
    dependencies: Array.isArray(rawMeta.dependencies) ? rawMeta.dependencies : [],
    compatible_with: Array.isArray(rawMeta.compatible_with) ? rawMeta.compatible_with : [],
    maintainer: rawMeta.maintainer || "",
    contributors: Array.isArray(rawMeta.contributors) ? rawMeta.contributors : [],
  };
  const components = detectComponents(content, metadataPresent);

  return {
    metadata,
    raw_content: content,
    file_path: filePath,
    is_archived: isArchived,
    components,
    collaboration_contract_raw: extractSection(content, SDS_COMPONENT_HEADERS.collaboration_contract),
    validation_record_raw: extractSection(content, SDS_COMPONENT_HEADERS.validation_record),
  };
}

// ─── Public: Load Full Registry ───────────────────────────────────────────────

export async function loadRegistry(registryRoot: string): Promise<SkillRegistry> {
  const registry: SkillRegistry = new Map();
  const manifestPath = path.join(registryRoot, "skill-integrity-manifest.json");
  let manifest: { schemaVersion?: unknown; algorithm?: unknown; files?: unknown };
  try {
    manifest = JSON.parse(await fs.readFile(manifestPath, "utf8")) as typeof manifest;
  } catch {
    throw new Error("Skill registry integrity manifest is missing or unreadable; refusing to load bundled skills.");
  }
  if (manifest.schemaVersion !== 1 || manifest.algorithm !== "sha256-normalized-utf8-lf" ||
      !manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files)) {
    throw new Error("Skill registry integrity manifest has an unsupported schema; refusing to load bundled skills.");
  }
  const integrityEntries = manifest.files as Record<string, string>;
  const expectedSourcePaths = Object.keys(integrityEntries);
  const supportedSourcePath = /^(?:tier-[0-4]|archive\/tier-[0-4])\/.+\.md$/;
  const unsupportedSourcePaths = expectedSourcePaths.filter((relativePath) => !supportedSourcePath.test(relativePath));
  if (unsupportedSourcePaths.length > 0) {
    throw new Error("Skill registry integrity manifest contains unsupported source paths; refusing to load bundled skills.");
  }
  const loadedSourcePaths = new Set<string>();

  // Load active skills
  for (const tier of ACTIVE_TIERS) {
    const tierPath = path.join(registryRoot, tier);
    let files: string[];
    try {
      files = await fs.readdir(tierPath);
    } catch {
      continue; // Tier directory may not exist yet.
    }
    for (const file of files) {
      if (!file.endsWith(".md") || file === "README.md") continue;
      const filePath = path.join(tierPath, file);
      const relativePath = path.relative(registryRoot, filePath).replace(/\\/g, "/");
      const source = await fs.readFile(filePath, "utf8");
      if (!verifySkillSourceIntegrity(relativePath, source, integrityEntries)) {
        throw new Error("Skill registry source integrity check failed for " + relativePath + "; refusing to load this skill.");
      }
      loadedSourcePaths.add(relativePath);
      const skill = await parseSkillFile(filePath, false);
      if (skill) registry.set(skill.metadata.skill_name, skill);
    }
  }

  // Load archived skills (keyed as "skill_name@version" to avoid collision)
  const archiveBase = path.join(registryRoot, "archive");
  for (const tier of ACTIVE_TIERS) {
    const tierPath = path.join(archiveBase, tier);
    let files: string[];
    try {
      files = await fs.readdir(tierPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    for (const file of files) {
      if (!file.endsWith(".md") || file === "README.md") continue;
      const filePath = path.join(tierPath, file);
      const relativePath = path.relative(registryRoot, filePath).split(path.sep).join("/");
      const source = await fs.readFile(filePath, "utf8");
      if (!verifySkillSourceIntegrity(relativePath, source, integrityEntries)) {
        throw new Error("Skill registry archive integrity check failed for " + relativePath + "; refusing to load this archived skill.");
      }
      loadedSourcePaths.add(relativePath);
      const skill = await parseSkillFile(filePath, true);
      if (skill) {
        const archiveKey = `${skill.metadata.skill_name}@${skill.metadata.version}`;
        registry.set(archiveKey, skill);
      }
    }
  }

  const missingSourcePaths = expectedSourcePaths.filter((relativePath) => !loadedSourcePaths.has(relativePath));
  if (missingSourcePaths.length > 0) {
    throw new Error("Skill registry integrity manifest lists missing source files; refusing to load bundled skills.");
  }

  process.stderr.write(`[SkillOS Labs Inc] Registry loaded: ${[...registry.keys()].filter(k => !k.includes("@")).length} active skills\n`);
  return registry;
}
