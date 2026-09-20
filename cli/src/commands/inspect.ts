import chalk from "chalk";
import fs from "fs";
import path from "path";

export interface InspectOptions {
  json?: boolean;
  remote?: string;
}

const DEFAULT_REGISTRY_URL = process.env.SKILLOS_REGISTRY_URL || "https://founderskillos.xyz";

const SDS_COMPONENT_HEADERS = [
  { key: "identity", label: "Professional Identity", pattern: /^##\s+Component\s+2|^##\s+.*Identity/im },
  { key: "knowledge_taxonomy", label: "Knowledge Taxonomy", pattern: /^##\s+Component\s+3|^##\s+.*Knowledge\s+Taxonomy/im },
  { key: "capability_boundaries", label: "Capability Boundaries", pattern: /^##\s+Component\s+4|^##\s+.*Capability\s+Bound/im },
  { key: "decision_engine", label: "Decision Engine", pattern: /^##\s+Component\s+5|^##\s+.*Decision\s+Engine/im },
  { key: "constraint_matrix", label: "Constraint Matrix", pattern: /^##\s+Component\s+6|^##\s+.*Constraint\s+Matrix/im },
  { key: "failure_mode_library", label: "Failure Mode Library", pattern: /^##\s+Component\s+7|^##\s+.*Failure\s+Mode/im },
  { key: "quality_gates", label: "Quality Gates", pattern: /^##\s+Component\s+8|^##\s+.*Quality\s+Gate/im },
  { key: "output_templates", label: "Output Templates", pattern: /^##\s+Component\s+9|^##\s+.*Output\s+Template/im },
  { key: "ethical_constraints", label: "Ethical Constraints", pattern: /^##\s+Component\s+10|^##\s+.*Ethical\s+Constraint/im },
  { key: "safety_layer", label: "Safety Layer", pattern: /^##\s+Component\s+11|^##\s+.*Safety\s+Layer/im },
  { key: "collaboration_contract", label: "Collaboration Contract", pattern: /^##\s+Component\s+12|^##\s+.*Collaboration\s+Contract/im },
  { key: "validation_record", label: "Validation Record", pattern: /^##\s+Component\s+13|^##\s+.*Validation\s+Record/im },
];

const TIER_NAMES: Record<number, string> = {
  0: "Foundation",
  1: "Domain",
  2: "Technology",
  3: "Pattern",
  4: "Orchestration",
};

function findLocalSkillFile(slug: string): string | null {
  const dirs = [
    path.resolve(process.cwd(), "registry"),
    path.resolve(process.cwd(), "../registry"),
    path.resolve(__dirname, "../../registry"),
    path.resolve(__dirname, "../../../registry"),
  ];

  const tiers = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4", "archive"];
  const normalizedSlug = slug.toLowerCase().replace(/_/g, "-");

  for (const base of dirs) {
    if (!fs.existsSync(base)) continue;
    for (const t of tiers) {
      const tierDir = path.join(base, t);
      if (!fs.existsSync(tierDir)) continue;

      const files = fs.readdirSync(tierDir);
      for (const f of files) {
        if (!f.endsWith(".md")) continue;
        const baseName = f.replace(/\.md$/, "").toLowerCase();
        const baseNorm = baseName.replace(/_/g, "-");

        if (
          baseNorm === normalizedSlug ||
          baseNorm.startsWith(`${normalizedSlug}-v`) ||
          baseNorm.startsWith(normalizedSlug)
        ) {
          return path.join(tierDir, f);
        }

        // Check frontmatter skill_name
        try {
          const content = fs.readFileSync(path.join(tierDir, f), "utf-8");
          const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
          if (fmMatch) {
            for (const line of fmMatch[1].split("\n")) {
              if (line.startsWith("skill_name:")) {
                const sn = line.slice("skill_name:".length).trim().replace(/^['"]|['"]$/g, "").toLowerCase();
                if (sn === slug.toLowerCase() || sn.replace(/_/g, "-") === normalizedSlug) {
                  return path.join(tierDir, f);
                }
              }
            }
          }
        } catch {
          // ignore
        }
      }
    }
  }
  return null;
}

export async function inspectSkillCommand(slug: string, opts: InspectOptions): Promise<void> {
  const registryUrl = opts.remote || DEFAULT_REGISTRY_URL;
  let rawContent: string | null = null;
  let metadata: Record<string, any> = {};

  // 1. Try remote API
  try {
    const res = await fetch(`${registryUrl}/api/skills/${slug}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      metadata = data.metadata || data;
      rawContent = data.content || data.body || "";
    }
  } catch {
    // Silent network fallback
  }

  // 2. Fallback to local filesystem
  if (!rawContent) {
    const filePath = findLocalSkillFile(slug);
    if (filePath) {
      rawContent = fs.readFileSync(filePath, "utf-8");
      const fmMatch = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (fmMatch) {
        for (const line of fmMatch[1].split("\n")) {
          const colon = line.indexOf(":");
          if (colon === -1) continue;
          const k = line.slice(0, colon).trim();
          const v = line.slice(colon + 1).trim().replace(/^['"]|['"]$/g, "");
          if (k && !k.startsWith("#")) {
            metadata[k] = v;
          }
        }
      }
    }
  }

  if (!rawContent && Object.keys(metadata).length === 0) {
    console.error(chalk.red(`Error: Skill "${slug}" not found in registry or local files.`));
    process.exit(1);
  }

  // Analyze SDS components
  const detectedComponents: string[] = ["Component 1 — Metadata & Frontmatter"];
  for (const c of SDS_COMPONENT_HEADERS) {
    if (c.pattern.test(rawContent || "")) {
      detectedComponents.push(c.label);
    }
  }

  const tierNum = parseInt(metadata.tier ?? "0", 10);
  const tierName = TIER_NAMES[tierNum] || "Unknown";

  const result = {
    slug,
    name: metadata.name || metadata.skill_name || slug,
    tier: tierNum,
    tierName,
    vertical: metadata.vertical || metadata.domain || "General",
    status: metadata.status || "stable",
    version: metadata.version || "1.0.0",
    author: metadata.author || "Community",
    description: metadata.description || "",
    componentsCount: detectedComponents.length,
    componentsTotal: 13,
    components: detectedComponents,
  };

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(chalk.bold.cyan(`\nSkill Manifest: ${result.slug}\n`));
  console.log(`  ${chalk.bold("Name:")}        ${result.name}`);
  console.log(`  ${chalk.bold("Slug:")}        ${chalk.cyan(result.slug)}`);
  console.log(`  ${chalk.bold("Tier:")}        ${result.tier} (${tierName})`);
  console.log(`  ${chalk.bold("Vertical:")}    ${result.vertical}`);
  console.log(`  ${chalk.bold("Status:")}      ${chalk.green(result.status)}`);
  console.log(`  ${chalk.bold("Version:")}     ${result.version}`);
  console.log(`  ${chalk.bold("Author:")}      ${result.author}`);
  console.log(`  ${chalk.bold("SDS:")}         ${chalk.bold.green(`${result.componentsCount}/13`)} components present\n`);

  if (result.description) {
    console.log(`  ${chalk.bold("Description:")}`);
    console.log(chalk.gray(`  ${result.description}\n`));
  }

  console.log(chalk.bold("Components Verified:"));
  for (const c of detectedComponents) {
    console.log(`  ${chalk.green("✓")} ${c}`);
  }
  console.log("");
}
