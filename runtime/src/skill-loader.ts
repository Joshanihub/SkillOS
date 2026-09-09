/**
 * SkillOS MCP Runtime — Skill Registry Loader
 *
 * Dynamically reads all .md files from registry/tier-N/ and registry/archive/
 * Parses YAML frontmatter for metadata.
 * Detects which of the 13 SDS components are present.
 * Does NOT import the full YAML library — uses regex on the frontmatter block
 * to avoid heavy dependencies and keep the server lean.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { ParsedSkill, SkillMetadata, SkillRegistry } from "./types.js";

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTIVE_TIERS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

// Maps heading patterns to SDS component keys
const SDS_COMPONENT_HEADERS: Record<keyof ParsedSkill["components"], RegExp> = {
  identity:               /^##\s+Component\s+2|^##\s+.*Identity/im,
  knowledge_taxonomy:     /^##\s+Component\s+3|^##\s+.*Knowledge\s+Taxonomy/im,
  capability_boundaries:  /^##\s+Component\s+4|^##\s+.*Capability\s+Bound/im,
  decision_engine:        /^##\s+Component\s+5|^##\s+.*Decision\s+Engine/im,
  constraint_matrix:      /^##\s+Component\s+6|^##\s+.*Constraint\s+Matrix/im,
  failure_mode_library:   /^##\s+Component\s+7|^##\s+.*Failure\s+Mode/im,
  quality_gates:          /^##\s+Component\s+8|^##\s+.*Quality\s+Gate/im,
  output_templates:       /^##\s+Component\s+9|^##\s+.*Output\s+Template/im,
  ethical_constraints:    /^##\s+Component\s+10|^##\s+.*Ethical\s+Constraint/im,
  safety_layer:           /^##\s+Component\s+11|^##\s+.*Safety\s+Layer/im,
  collaboration_contract: /^##\s+Component\s+12|^##\s+.*Collaboration\s+Contract/im,
  validation_record:      /^##\s+Component\s+13|^##\s+.*Validation\s+Record/im,
};

// ─── YAML Frontmatter Parser ──────────────────────────────────────────────────

function parseFrontmatter(content: string): { metadata: Partial<SkillMetadata>; body: string } {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { metadata: {}, body: content };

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

  return { metadata: metadata as Partial<SkillMetadata>, body };
}

// ─── SDS Component Detector ───────────────────────────────────────────────────

function detectComponents(content: string): ParsedSkill["components"] {
  const result = {} as ParsedSkill["components"];
  for (const [key, pattern] of Object.entries(SDS_COMPONENT_HEADERS)) {
    result[key as keyof ParsedSkill["components"]] = pattern.test(content);
  }
  return result;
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
    process.stderr.write(`[SkillOS] Warning: Could not read ${filePath}\n`);
    return null;
  }

  const { metadata: rawMeta } = parseFrontmatter(content);

  const metadata: SkillMetadata = {
    skill_name: rawMeta.skill_name || fileName.replace(/\.md$/, "").replace(/-v\d+\.\d+\.\d+$/, "").replace(/-/g, "_"),
    display_name: rawMeta.display_name || rawMeta.skill_name || fileName,
    version: rawMeta.version || "1.0.0",
    status: (rawMeta.status as SkillMetadata["status"]) || "stable",
    domain: rawMeta.domain || "general",
    subdomain: rawMeta.subdomain || "",
    tier: (rawMeta.tier ?? 1) as 0 | 1 | 2 | 3 | 4,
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
  const components = detectComponents(content);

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

  // Load active skills
  for (const tier of ACTIVE_TIERS) {
    const tierPath = path.join(registryRoot, tier);
    try {
      const files = await fs.readdir(tierPath);
      for (const file of files) {
        const skill = await parseSkillFile(path.join(tierPath, file), false);
        if (skill) registry.set(skill.metadata.skill_name, skill);
      }
    } catch {
      // Tier directory may not exist yet — skip silently
    }
  }

  // Load archived skills (keyed as "skill_name@version" to avoid collision)
  const archiveBase = path.join(registryRoot, "archive");
  for (const tier of ACTIVE_TIERS) {
    const tierPath = path.join(archiveBase, tier);
    try {
      const files = await fs.readdir(tierPath);
      for (const file of files) {
        if (!file.endsWith(".md") || file === "README.md") continue;
        const skill = await parseSkillFile(path.join(tierPath, file), true);
        if (skill) {
          const archiveKey = `${skill.metadata.skill_name}@${skill.metadata.version}`;
          registry.set(archiveKey, skill);
        }
      }
    } catch {
      // Archive tier may be empty — skip silently
    }
  }

  process.stderr.write(`[SkillOS] Registry loaded: ${[...registry.keys()].filter(k => !k.includes("@")).length} active skills\n`);
  return registry;
}
