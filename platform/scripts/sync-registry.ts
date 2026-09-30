#!/usr/bin/env tsx
/**
 * scripts/sync-registry.ts
 *
 * Synchronizes all skills from the file-based registry to the PostgreSQL database.
 * This ensures the Skill table matches the canonical markdown files.
 *
 * Usage:
 *   npx tsx scripts/sync-registry.ts
 *
 * What it does:
 *   1. Loads all skills from registry markdown files
 *   2. Upserts each skill into the Skill table (creates or updates)
 *   3. Reports statistics on skills processed
 */

import { getAllSkills } from "../src/lib/skill-reader";
import { prisma } from "../src/lib/prisma";

async function main() {
  console.log("🔄 Starting registry sync...\n");

  // Load all skills from filesystem
  console.log("📖 Reading skills from registry...");
  const skills = await getAllSkills();
  console.log(`   Found ${skills.length} skills in registry\n`);

  if (skills.length === 0) {
    console.log("⚠️  No skills found. Check registry path.\n");
    return;
  }

  // Sync each skill to database
  let created = 0;
  let updated = 0;
  let errors = 0;

  console.log("💾 Syncing to database...");

  for (const skill of skills) {
    try {
      // Check if skill exists
      const existing = await prisma.skill.findUnique({
        where: { skillName: skill.skillName },
        select: { id: true, activationCount: true },
      });

      if (existing) {
        // Update existing skill, preserve activationCount
        await prisma.skill.update({
          where: { skillName: skill.skillName },
          data: {
            displayName: skill.displayName,
            version: skill.version,
            status: skill.status,
            domain: skill.domain,
            subdomain: skill.subdomain,
            tier: skill.tier,
            accessLevel: skill.accessLevel,
            license: skill.license,
            languages: skill.platforms.join(","), // Store platforms in languages field
            platforms: "universal",
            filePath: skill.filePath,
            content: skill.content,
            verticalTags: skill.vertical || "",
            // Preserve activationCount, featured, featureFlag from existing record
            updatedAt: new Date(),
          },
        });
        updated++;
        console.log(`   ✓ Updated: ${skill.skillName}`);
      } else {
        // Create new skill
        await prisma.skill.create({
          data: {
            skillName: skill.skillName,
            displayName: skill.displayName,
            version: skill.version,
            status: skill.status,
            domain: skill.domain,
            subdomain: skill.subdomain,
            tier: skill.tier,
            accessLevel: skill.accessLevel,
            license: skill.license,
            languages: skill.platforms.join(","),
            platforms: "universal",
            filePath: skill.filePath,
            content: skill.content,
            verticalTags: skill.vertical || "",
            activationCount: 0,
            featured: false,
            featureFlag: true,
          },
        });
        created++;
        console.log(`   + Created: ${skill.skillName}`);
      }
    } catch (error) {
      errors++;
      console.error(`   ✗ Error syncing ${skill.skillName}:`, error);
    }
  }

  console.log(`\n✅ Sync complete!`);
  console.log(`   Created: ${created}`);
  console.log(`   Updated: ${updated}`);
  console.log(`   Errors:  ${errors}`);
  console.log(`   Total:   ${skills.length}\n`);
}

main()
  .catch((error) => {
    console.error("❌ Sync failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
