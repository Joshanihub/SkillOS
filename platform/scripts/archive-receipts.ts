/**
 * Headless Receipt Retention & Cold Ledger Archival Worker
 *
 * Runs on cron or background task to archive evidence receipts older than
 * the retention threshold into append-only compressed Merkle chunks.
 *
 * Usage:
 *   npx tsx scripts/archive-receipts.ts [--days 90] [--batch 1000] [--dry-run]
 */

import { archiveExpiredReceipts } from "../src/lib/agent-passport/cold-ledger";

async function main() {
  const args = process.argv.slice(2);
  let retentionDays = 90;
  let batchSize = 1000;
  let dryRun = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--days" && args[i + 1]) {
      retentionDays = parseInt(args[++i], 10);
    } else if (args[i] === "--batch" && args[i + 1]) {
      batchSize = parseInt(args[++i], 10);
    } else if (args[i] === "--dry-run") {
      dryRun = true;
    }
  }

  console.log(`[archive-worker] Starting cold ledger retention sweep...`);
  console.log(`[archive-worker] Config: retentionDays=${retentionDays}, batchSize=${batchSize}, dryRun=${dryRun}`);

  try {
    const result = await archiveExpiredReceipts({ retentionDays, batchSize, dryRun });
    if (result.recordCount === 0) {
      console.log(`[archive-worker] No expired receipts found older than ${retentionDays} days.`);
    } else {
      console.log(`[archive-worker] Successfully archived chunk: ${result.chunkId}`);
      console.log(`[archive-worker] Records: ${result.recordCount}`);
      console.log(`[archive-worker] Merkle Root: ${result.merkleRoot}`);
      console.log(`[archive-worker] Storage URI: ${result.storageUri}`);
      console.log(`[archive-worker] Compressed Size: ${result.compressedByteSize} bytes (uncompressed: ${result.byteSize} bytes)`);
      console.log(`[archive-worker] Pruned from hot database: ${result.prunedCount} records.`);
    }
    process.exit(0);
  } catch (err: any) {
    console.error(`[archive-worker] Error during archival sweep:`, err);
    process.exit(1);
  }
}

main();
