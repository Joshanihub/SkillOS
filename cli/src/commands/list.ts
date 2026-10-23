import chalk from "chalk";
import fs from "fs";
import path from "path";

// Dynamic import for ESM module
async function getOra() {
  const ora = await import("ora");
  return ora.default;
}

export interface ListOptions {
  tier?: string;
  vertical?: string;
  json?: boolean;
  remote?: string;
}

export interface SkillListItem {
  slug: string;
  name: string;
  tier: number;
  vertical: string;
  status?: string;
}

const MIN_SKILL_TIER = 0;
const MAX_SKILL_TIER = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstNonEmptyString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }

  return null;
}

/** Normalize both the platform API fields and the CLI's historical field aliases. */
export function normalizeSkillListResponse(payload: unknown): SkillListItem[] {
  const records = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.skills)
      ? payload.skills
      : null;

  if (!records) {
    throw new Error("Registry returned an unsupported skill list response.");
  }

  return records.map((record, index) => {
    if (!isRecord(record)) {
      throw new Error(`Registry skill at index ${index} is invalid.`);
    }

    const slug = firstNonEmptyString(record.slug, record.skillName);
    const name = firstNonEmptyString(record.name, record.displayName, slug);
    const vertical = firstNonEmptyString(record.vertical, record.domain) ?? "Cross-vertical";
    const tier = record.tier;

    if (!slug || !name) {
      throw new Error(`Registry skill at index ${index} is missing its name or slug.`);
    }

    if (
      typeof tier !== "number"
      || !Number.isInteger(tier)
      || tier < MIN_SKILL_TIER
      || tier > MAX_SKILL_TIER
    ) {
      throw new Error(`Registry skill at index ${index} has an invalid tier.`);
    }

    const status = firstNonEmptyString(record.status);
    return status
      ? { slug, name, tier, vertical, status }
      : { slug, name, tier, vertical };
  });
}

const DEFAULT_REGISTRY_URL = process.env.SKILLOS_REGISTRY_URL || "https://founderskillos.xyz";

function findLocalRegistryDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "registry"),
    path.resolve(process.cwd(), "../registry"),
    path.resolve(__dirname, "../../registry"),
    path.resolve(__dirname, "../../../registry"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.existsSync(path.join(c, "tier-1"))) {
      return c;
    }
  }
  return null;
}

function loadLocalSkills(registryDir: string): SkillListItem[] {
  const items: SkillListItem[] = [];
  const tiers = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

  for (const t of tiers) {
    const tierDir = path.join(registryDir, t);
    if (!fs.existsSync(tierDir)) continue;

    const files = fs.readdirSync(tierDir);
    for (const f of files) {
      if (!f.endsWith(".md")) continue;
      try {
        const content = fs.readFileSync(path.join(tierDir, f), "utf-8");
        const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        if (!fmMatch) continue;

        const lines = fmMatch[1].split("\n");
        let slug = f.replace(/\.md$/, "");
        let name = slug;
        let tier = parseInt(t.replace("tier-", ""), 10);
        let vertical = "General";
        let status = "active";

        for (const line of lines) {
          const colon = line.indexOf(":");
          if (colon === -1) continue;
          const k = line.slice(0, colon).trim();
          const v = line.slice(colon + 1).trim().replace(/^['"]|['"]$/g, "");
          if (k === "skill_name") slug = v;
          if (k === "name") name = v;
          if (k === "vertical") vertical = v;
          if (k === "tier") tier = parseInt(v, 10);
          if (k === "status") status = v;
        }

        items.push({ slug, name, tier, vertical, status });
      } catch {
        // Skip unreadable files
      }
    }
  }

  return items;
}

export async function listSkillsCommand(opts: ListOptions): Promise<void> {
  const ora = await getOra();
  const registryUrl = opts.remote || DEFAULT_REGISTRY_URL;
  let skills: SkillListItem[] = [];

  const spinner = ora("Fetching skills from registry...").start();

  let remoteResponse: Response | null = null;
  try {
    remoteResponse = await fetch(`${registryUrl}/api/skills`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // A transport failure can use the packaged local registry fallback.
  }

  if (remoteResponse?.ok) {
    try {
      const payload: unknown = await remoteResponse.json();
      skills = normalizeSkillListResponse(payload);
    } catch {
      spinner.fail("Registry returned an invalid skill list");
      console.error(chalk.red("\n❌ The registry response could not be read."));
      console.error(chalk.gray("Update the CLI or retry after the registry is available.\n"));
      process.exit(1);
    }
    spinner.succeed(`Loaded ${skills.length} skills from ${registryUrl}`);
  } else {
    // Fallback to local registry directory if available
    const localDir = findLocalRegistryDir();
    if (localDir) {
      skills = loadLocalSkills(localDir);
      spinner.succeed(`Loaded ${skills.length} skills from local registry`);
    } else {
      spinner.fail("Could not fetch skills from remote or local registry");
      console.error(chalk.red("\n❌ Unable to load skills"));
      console.error(chalk.gray("Make sure you're connected to the internet or have a local registry\n"));
      process.exit(1);
    }
  }

  // Filter
  if (opts.tier !== undefined) {
    const targetTier = parseInt(opts.tier, 10);
    skills = skills.filter((s) => s.tier === targetTier);
  }

  if (opts.vertical) {
    const targetVert = opts.vertical.toLowerCase();
    skills = skills.filter((s) => s.vertical?.toLowerCase().includes(targetVert));
  }

  // JSON output
  if (opts.json) {
    console.log(JSON.stringify(skills, null, 2));
    return;
  }

  if (skills.length === 0) {
    console.log(chalk.yellow("\n⚠️  No skills found matching filter criteria."));
    console.log(chalk.gray("Try removing filters or check your spelling\n"));
    return;
  }

  console.log();

  for (const s of skills) {
    const slugStr = chalk.cyan((s.slug || s.name).padEnd(26));
    const tierStr = chalk.magenta(`tier:${s.tier}`.padEnd(8));
    const vertStr = chalk.gray(s.vertical || "Cross-vertical");
    console.log(`  ${slugStr} ${tierStr} ${vertStr}`);
  }

  console.log(chalk.bold.green(`\n✓ ${skills.length} skills available`));
  console.log(chalk.gray(`\nTip: Run ${chalk.cyan(`skillos inspect <skill-name>`)} for details\n`));
}
