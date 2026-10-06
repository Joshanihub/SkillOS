/**
 * scripts/auto-changelog.ts
 *
 * Runs automated changelog generation from recent git commits into Prisma.
 * Usage:
 *   npx tsx scripts/auto-changelog.ts
 *   npx tsx scripts/auto-changelog.ts --dry-run
 *   npx tsx scripts/auto-changelog.ts --max 30 --version 1.4.1
 */

import { syncChangelogFromGit } from "../src/lib/changelog-auto";
import { prisma } from "../src/lib/prisma";

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");

  let maxCommits = 25;
  const maxIdx = args.indexOf("--max");
  if (maxIdx !== -1 && args[maxIdx + 1]) {
    maxCommits = parseInt(args[maxIdx + 1], 10) || 25;
  }

  let releaseVersion: string | undefined;
  const verIdx = args.indexOf("--version");
  if (verIdx !== -1 && args[verIdx + 1]) {
    releaseVersion = args[verIdx + 1];
  }

  console.log(`[auto-changelog] Scanning recent commits (max: ${maxCommits}, dryRun: ${dryRun})...`);

  try {
    const result = await syncChangelogFromGit({
      maxCommits,
      releaseVersion,
      dryRun,
    });

    console.log(`[auto-changelog] Found ${result.totalFound} commits total.`);
    console.log(`[auto-changelog] Skipped ${result.skippedCount} (already recorded in changelog).`);
    console.log(`[auto-changelog] ${dryRun ? "Discovered (dry-run):" : "Successfully created:"} ${result.newEntriesCount} entries.`);

    for (const entry of result.entries) {
      console.log(`  - [${entry.type}] ${entry.title} (${entry.commitHash?.slice(0, 7) || "no-hash"})`);
    }

    if (dryRun && result.newEntriesCount > 0) {
      console.log(`\nRun without --dry-run to commit these entries to the database.`);
    }
  } catch (err) {
    console.error("[auto-changelog] Error:", err);
    process.exit(1);
  } finally {
    if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) {
      try {
        await prisma.$disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
  }
}

main();
