/**
 * scripts/migrate-memory-tags.ts
 *
 * BQ-12: Migration to convert MemoryRecord.tags from JSON-string text to native PostgreSQL text[].
 *
 * Preserves all existing tags by parsing JSON arrays into native PostgreSQL text arrays.
 * Safe to run idempotently: checks column data_type before executing migration.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("\n[BQ-12] Checking MemoryRecord.tags column type...");

  const cols = await prisma.$queryRawUnsafe<any[]>(
    "SELECT column_name, data_type, udt_name FROM information_schema.columns WHERE table_name = 'MemoryRecord' AND column_name = 'tags'"
  );

  if (cols.length === 0) {
    console.error("Could not find column MemoryRecord.tags");
    process.exit(1);
  }

  const col = cols[0];
  console.log("Current column:", col);

  if (col.data_type === "ARRAY" || col.udt_name === "_text") {
    console.log("MemoryRecord.tags is already a PostgreSQL native array (_text). No column migration needed.");
  } else {
    console.log("Migrating MemoryRecord.tags from text to text[]...");

    // Step 1: Add temporary text[] column
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "MemoryRecord" ADD COLUMN IF NOT EXISTS "tags_array" text[] DEFAULT ARRAY[]::text[]'
    );

    // Step 2: Backfill from existing JSON/comma-separated text tags
    await prisma.$executeRawUnsafe(`
      UPDATE "MemoryRecord"
      SET "tags_array" = (
        CASE 
          WHEN "tags" IS NULL OR "tags" = '' OR "tags" = '[]' THEN ARRAY[]::text[]
          WHEN "tags" LIKE '[%' THEN (
            SELECT COALESCE(array_agg(elem), ARRAY[]::text[]) 
            FROM json_array_elements_text("tags"::json) AS elem
          )
          ELSE string_to_array("tags", ',')
        END
      )
    `);

    // Step 3: Drop old text column
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "MemoryRecord" DROP COLUMN "tags"'
    );

    // Step 4: Rename tags_array to tags
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "MemoryRecord" RENAME COLUMN "tags_array" TO "tags"'
    );

    console.log("Column migration complete!");
  }

  // Verify updated column and records
  const updatedCols = await prisma.$queryRawUnsafe<any[]>(
    "SELECT column_name, data_type, udt_name FROM information_schema.columns WHERE table_name = 'MemoryRecord' AND column_name = 'tags'"
  );
  console.log("Updated column info:", updatedCols);

  const sample = await prisma.$queryRawUnsafe<any[]>(
    'SELECT id, tags FROM "MemoryRecord" LIMIT 5'
  );
  console.log("Sample records with native array tags:", sample);
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
