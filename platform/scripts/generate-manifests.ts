#!/usr/bin/env tsx
/**
 * scripts/generate-manifests.ts
 *
 * Generate manifest templates for skills that don't have one
 *
 * Usage:
 *   npx tsx scripts/generate-manifests.ts [--overwrite]
 */

import { getAllSkills } from "../src/lib/skill-reader";
import { createManifestTemplate } from "../src/lib/agent-passport/skill-manifest";
import { existsSync, writeFileSync } from "fs";
import { join, dirname } from "path";

async function main() {
  const args = process.argv.slice(2);
  const overwrite = args.includes('--overwrite');

  console.log("📋 Generating manifest templates...\n");

  if (overwrite) {
    console.log("⚠️  Overwrite mode enabled - existing manifests will be replaced\n");
  }

  // Load all skills
  const skills = await getAllSkills();
  console.log(`   Found ${skills.length} skills\n`);

  let generated = 0;
  let skipped = 0;
  let errors = 0;

  for (const skill of skills) {
    try {
      const skillDir = dirname(skill.filePath);
      const manifestPath = join(skillDir, `${skill.skillName}-v${skill.version}.manifest.yaml`);

      // Check if manifest already exists
      if (existsSync(manifestPath) && !overwrite) {
        console.log(`   ⊘ Skipped (exists): ${skill.skillName}`);
        skipped++;
        continue;
      }

      // Generate template
      const template = createManifestTemplate(
        skill.skillName,
        skill.version,
        skill.displayName
      );

      // Write to file
      writeFileSync(manifestPath, template, 'utf-8');
      
      console.log(`   ✓ Generated: ${skill.skillName}`);
      generated++;

    } catch (error) {
      console.error(`   ✗ Error generating manifest for ${skill.skillName}:`, error);
      errors++;
    }
  }

  console.log(`\n✅ Manifest generation complete!`);
  console.log(`   Generated: ${generated}`);
  console.log(`   Skipped:   ${skipped}`);
  console.log(`   Errors:    ${errors}\n`);
  
  console.log("📝 Next steps:");
  console.log("   1. Review generated manifests in registry/ directories");
  console.log("   2. Customize allowed/prohibited actions for each skill");
  console.log("   3. Run 'npx tsx scripts/sync-registry.ts' to validate\n");
}

main()
  .catch((error) => {
    console.error("❌ Generation failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    process.exit(0);
  });
