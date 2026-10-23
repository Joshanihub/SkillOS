#!/usr/bin/env tsx
/**
 * scripts/sync-registry.ts
 *
 * Synchronizes all skills from the file-based registry to the PostgreSQL database.
 * This ensures the Skill table matches the canonical markdown files.
 * Also validates skill manifests (v2) if present.
 *
 * Usage:
 *   npx tsx scripts/sync-registry.ts
 *
 * What it does:
 *   1. Loads all skills from registry markdown files
 *   2. Validates skill manifests (if .manifest.yaml exists)
 *   3. Upserts each skill into the Skill table (creates or updates)
 *   4. Reports statistics on skills processed
 */

import { getAllSkills } from "../src/lib/skill-reader";
import { prisma } from "../src/lib/prisma";
import { loadSkillManifest } from "../src/lib/agent-passport/skill-manifest";
import { existsSync } from "fs";
import { join, dirname } from "path";

async function main() {
  console.log("🔄 Starting registry sync...\n");

  // Load all skills from filesystem
  console.log("📖 Reading skills from registry...");
  const skills = await getAllSkills();
  console.log(`   Found ${skills.length} skills in registry\n`);

  if (skills.length === 0) {
    throw new Error("No skills found. Refusing to report an empty registry sync as successful.");
  }

  // Validate every manifest before writing any catalog rows.
  let manifestsValidated = 0;
  let manifestErrors = 0;
  for (const skill of skills) {
    const skillDirectory = dirname(skill.filePath);
    const manifestPath = join(skillDirectory, `${skill.skillName}-v${skill.version}.manifest.yaml`);
    if (!existsSync(manifestPath)) continue;

    const manifestResult = await loadSkillManifest(manifestPath);
    if (manifestResult.success) {
      manifestsValidated++;
    } else {
      manifestErrors++;
      console.error(`   Invalid manifest for ${skill.skillName}: ${manifestResult.error}`);
    }
  }

  if (manifestErrors > 0) {
    throw new Error(`${manifestErrors} registry skill manifest(s) failed validation; no database rows were written.`);
  }

  const skillNames = skills.map((skill) => skill.skillName);
  const existingRows = await prisma.skill.findMany({
    where: { skillName: { in: skillNames } },
    select: { skillName: true },
  });
  const existingNames = new Set(existingRows.map((skill) => skill.skillName));
  const created = skills.filter((skill) => !existingNames.has(skill.skillName)).length;
  const updated = skills.length - created;

  const upserts = skills.map((skill) => {
    const catalogData = {
      displayName: skill.displayName,
      version: skill.version,
      status: skill.status,
      domain: skill.domain,
      subdomain: skill.subdomain,
      tier: skill.tier,
      accessLevel: skill.accessLevel,
      license: skill.license,
      languages: skill.languages?.join(",") || "any",
      platforms: skill.platforms.join(",") || "universal",
      filePath: skill.filePath,
      content: skill.content,
      verticalTags: [skill.vertical, ...skill.tags].filter(Boolean).join(","),
    };

    return prisma.skill.upsert({
      where: { skillName: skill.skillName },
      update: catalogData,
      create: {
        skillName: skill.skillName,
        ...catalogData,
        activationCount: 0,
        featured: false,
        featureFlag: true,
      },
    });
  });

  console.log("💾 Applying an atomic catalog sync...");
  await prisma.$transaction(upserts);

  const persistedCount = await prisma.skill.count({ where: { skillName: { in: skillNames } } });
  if (persistedCount !== skills.length) {
    throw new Error(`Post-sync verification found ${persistedCount}/${skills.length} packaged skill rows.`);
  }

  console.log(`\n✅ Sync complete.`);
  console.log(`   Created: ${created}`);
  console.log(`   Updated: ${updated}`);
  console.log("   Errors:  0");
  console.log(`   Manifests validated: ${manifestsValidated}`);
  console.log(`   Manifest errors: 0`);
  console.log(`   Verified skill rows: ${persistedCount}\n`);
}

main()
  .catch((error) => {
    console.error("❌ Sync failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
