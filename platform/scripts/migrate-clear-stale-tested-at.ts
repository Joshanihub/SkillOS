/**
 * scripts/migrate-clear-stale-tested-at.ts
 *
 * RQ-03: One-time migration to null out stale testedAt timestamps on
 * postgresql/supabase/neon/planetscale UserConnector records.
 *
 * Background:
 *   Before the BUG-02 fix (2026-09-09), the connector test route set testedAt
 *   on DB connectors after a URI format check — not a live TCP probe. Every
 *   record created before that fix has a false "tested" timestamp.
 *
 * Safety:
 *   - Only touches UserConnector rows where connector.slug is a DB type
 *   - Only touches rows where revokedAt IS NULL (active connections)
 *   - Does not delete any records
 *   - Dry-run mode (default): prints what would be changed, touches nothing
 *   - Add --execute flag to apply the changes
 *
 * Usage:
 *   npx tsx scripts/migrate-clear-stale-tested-at.ts          # dry run
 *   npx tsx scripts/migrate-clear-stale-tested-at.ts --execute # apply
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const DRY_RUN = !process.argv.includes("--execute");
const DB_CONNECTOR_SLUGS = ["postgresql", "supabase", "neon", "planetscale"];

async function main() {
  console.log(`\n[RQ-03] Stale testedAt migration — ${DRY_RUN ? "DRY RUN" : "EXECUTE"}`);
  console.log(`Targeting connector slugs: ${DB_CONNECTOR_SLUGS.join(", ")}\n`);

  // Find all affected connectors
  const connectors = await prisma.connector.findMany({
    where: { slug: { in: DB_CONNECTOR_SLUGS } },
    select: { id: true, slug: true },
  });

  if (connectors.length === 0) {
    console.log("No DB connector catalog entries found. Nothing to do.");
    return;
  }

  const connectorIds = connectors.map((c) => c.id);

  // Count affected rows
  const affected = await prisma.userConnector.findMany({
    where: {
      connectorId: { in: connectorIds },
      revokedAt: null,
      testedAt: { not: null },
    },
    select: {
      id: true,
      userId: true,
      testedAt: true,
      connector: { select: { slug: true } },
    },
  });

  console.log(`Found ${affected.length} stale testedAt record(s):\n`);
  for (const row of affected) {
    console.log(
      `  UserConnector id=${row.id} slug=${row.connector.slug} ` +
      `userId=${row.userId} testedAt=${row.testedAt?.toISOString()}`
    );
  }

  if (affected.length === 0) {
    console.log("No stale records found. Production data is clean.");
    return;
  }

  if (DRY_RUN) {
    console.log(`\n[DRY RUN] ${affected.length} record(s) would have testedAt set to NULL.`);
    console.log("Re-run with --execute to apply.\n");
    return;
  }

  // Apply the migration
  const result = await prisma.userConnector.updateMany({
    where: {
      id: { in: affected.map((r) => r.id) },
    },
    data: { testedAt: null },
  });

  console.log(`\n✅ Cleared testedAt on ${result.count} record(s).`);
  console.log("Users will need to re-test their DB connectors to get an accurate status.\n");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error("[RQ-03] Migration failed:", err);
    await prisma.$disconnect();
    process.exit(1);
  });
