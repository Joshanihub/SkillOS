/**
 * prisma/seed.ts
 *
 * Reads all skills from ../registry/*.md and upserts them into the DB.
 * The registry .md files are the source of truth — this keeps the DB
 * metadata in sync for search, ratings, and contribution tracking.
 *
 * Run: npm run db:seed   (or: npx tsx prisma/seed.ts)
 */

import { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";
import matter from "gray-matter";

const prisma = new PrismaClient();

const REGISTRY_ROOT = path.resolve(__dirname, "..", "..", "registry");
const TIER_DIRS     = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

interface SkillFrontmatter {
  skill_name?:       string;
  display_name?:     string;
  version?:          string;
  status?:           string;
  domain?:           string;
  subdomain?:        string;
  tier?:             number | string;
  access_level?:     string;
  temperature_mode?: string;
  vertical?:         string;
  tags?:             string | string[];
}

function parseTags(raw: string | string[] | undefined): string {
  if (!raw) return "";
  if (Array.isArray(raw)) return raw.join(",");
  return raw;
}

async function seedSkills() {
  const results = { upserted: 0, skipped: 0, errors: 0 };

  for (const tierDir of TIER_DIRS) {
    const dirPath = path.join(REGISTRY_ROOT, tierDir);
    if (!fs.existsSync(dirPath)) continue;

    const files = fs.readdirSync(dirPath).filter(
      f => f.endsWith(".md") && f !== "README.md"
    );

    for (const file of files) {
      const filePath = path.join(dirPath, file);
      try {
        const raw = fs.readFileSync(filePath, "utf-8");
        const { data, content } = matter(raw) as { data: SkillFrontmatter; content: string };

        if (!data.skill_name) {
          console.warn(`  ⚠ Skipping ${file} — no skill_name in frontmatter`);
          results.skipped++;
          continue;
        }

        const tier = parseInt(String(data.tier ?? "0"), 10);

        // Extract first paragraph as description
        const bodyLines = content.split(/\r?\n/);
        const descLines: string[] = [];
        for (const line of bodyLines) {
          const t = line.trim();
          if (!t || t.startsWith("#") || t.startsWith("---") || t.startsWith("```")) {
            if (descLines.length > 0) break;
            continue;
          }
          descLines.push(t);
        }
        const description = descLines.join(" ").slice(0, 500) || "No description.";

        await prisma.skill.upsert({
          where:  { skillName: data.skill_name },
          create: {
            skillName:    data.skill_name,
            displayName:  data.display_name ?? data.skill_name.replace(/_/g, " "),
            version:      String(data.version ?? "1.0.0"),
            status:       data.status ?? "experimental",
            domain:       data.domain ?? "General",
            subdomain:    data.subdomain ?? null,
            tier,
            accessLevel:  data.access_level ?? (tier <= 3 ? "ordinary" : "enterprise_only"),
            license:      "MIT",
            languages:    "any",
            platforms:    "universal",
            filePath:     path.relative(process.cwd(), filePath).replace(/\\/g, "/"),
            content:      description,
            featureFlag:  data.status !== "deprecated",
            verticalTags: parseTags(data.tags),
          },
          update: {
            displayName:  data.display_name ?? data.skill_name.replace(/_/g, " "),
            version:      String(data.version ?? "1.0.0"),
            status:       data.status ?? "experimental",
            domain:       data.domain ?? "General",
            tier,
            accessLevel:  data.access_level ?? (tier <= 3 ? "ordinary" : "enterprise_only"),
            content:      description,
            verticalTags: parseTags(data.tags),
            featureFlag:  data.status !== "deprecated",
          },
        });

        console.log(`  ✓ ${tierDir}/${file} → ${data.skill_name}`);
        results.upserted++;
      } catch (err) {
        console.error(`  ✗ Error seeding ${file}:`, err);
        results.errors++;
      }
    }
  }

  // Seed default rate limit policies
  const POLICIES = [
    { plan: "free",       skillAccessLevel: "ordinary",        dailyQuota: 50,  pooled: false },
    { plan: "free",       skillAccessLevel: "premium",         dailyQuota: 0,   pooled: false },
    { plan: "free",       skillAccessLevel: "enterprise_only", dailyQuota: 0,   pooled: false },
    { plan: "pro",        skillAccessLevel: "ordinary",        dailyQuota: -1,  pooled: false },
    { plan: "pro",        skillAccessLevel: "premium",         dailyQuota: 100, pooled: false },
    { plan: "pro",        skillAccessLevel: "enterprise_only", dailyQuota: 0,   pooled: false },
    { plan: "team",       skillAccessLevel: "ordinary",        dailyQuota: -1,  pooled: true  },
    { plan: "team",       skillAccessLevel: "premium",         dailyQuota: -1,  pooled: true  },
    { plan: "team",       skillAccessLevel: "enterprise_only", dailyQuota: 0,   pooled: true  },
    { plan: "enterprise", skillAccessLevel: "ordinary",        dailyQuota: -1,  pooled: true  },
    { plan: "enterprise", skillAccessLevel: "premium",         dailyQuota: -1,  pooled: true  },
    { plan: "enterprise", skillAccessLevel: "enterprise_only", dailyQuota: -1,  pooled: true  },
  ];

  for (const policy of POLICIES) {
    await prisma.rateLimitPolicy.upsert({
      where:  { plan_skillAccessLevel: { plan: policy.plan, skillAccessLevel: policy.skillAccessLevel } },
      create: policy,
      update: { dailyQuota: policy.dailyQuota, pooled: policy.pooled },
    });
  }
  console.log(`\n  ✓ Seeded ${POLICIES.length} rate limit policies`);

  return results;
}

async function main() {
  console.log("\n🌱 SkillOS Database Seed\n");
  console.log(`Registry: ${REGISTRY_ROOT}`);
  console.log("─────────────────────────");

  const results = await seedSkills();

  console.log("\n─────────────────────────");
  console.log(`✅ Done: ${results.upserted} upserted, ${results.skipped} skipped, ${results.errors} errors\n`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
