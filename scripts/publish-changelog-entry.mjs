/**
 * scripts/publish-changelog-entry.mjs
 *
 * Publishes a draft changelog entry (Brief 11 / G3 environment-guarded).
 *
 * Usage:
 *   node scripts/publish-changelog-entry.mjs --target=temp [--id=<id>]
 *   node scripts/publish-changelog-entry.mjs --target=temp --apply [--id=<id>]
 *   CONFIRM_PROD=yes node scripts/publish-changelog-entry.mjs --target=prod --apply [--id=<id>]
 */

import pg from '../platform/node_modules/pg/lib/index.js';
import { guardDatabaseScript } from './lib/target.mjs';

const { Client } = pg;

const args = process.argv.slice(2);
const isApply = args.includes('--apply');
const idArg = args.find(a => a.startsWith('--id='))?.split('=')[1];
const titleArg = args.find(a => a.startsWith('--title='))?.split('=')[1];
const userTitleArg = args.find(a => a.startsWith('--userTitle='))?.split('=')[1];
const userSummaryArg = args.find(a => a.startsWith('--userSummary='))?.split('=')[1];

const { target, dbUrl, isDryRun } = guardDatabaseScript({
  isWrite: true,
  args,
});

async function main() {
  console.log('='.repeat(70));
  console.log(`[publish-changelog-entry] Mode: ${isApply ? 'APPLY (live)' : 'DRY-RUN (default)'}`);
  console.log(`[publish-changelog-entry] Target: ${target}`);
  console.log('='.repeat(70));

  const client = new Client({ connectionString: dbUrl });
  await client.connect();

  try {
    // 1. Locate entry
    let query = 'SELECT * FROM "ChangelogEntry" WHERE ';
    const params = [];
    if (idArg) {
      query += 'id = $1';
      params.push(idArg);
    } else if (titleArg) {
      query += 'title = $1';
      params.push(titleArg);
    } else {
      // Find draft entries
      query += "status = 'DRAFT'";
    }

    const beforeRes = await client.query(query, params);
    if (beforeRes.rows.length === 0) {
      throw new Error('No matching changelog entry found to publish.');
    }
    if (beforeRes.rows.length > 1) {
      throw new Error(`Multiple matching entries found (${beforeRes.rows.length}). Please specify --id=<id>.`);
    }

    const before = beforeRes.rows[0];
    console.log('\n--- BEFORE SNAPSHOT ---');
    console.log({
      id: before.id,
      title: before.title,
      userTitle: before.userTitle,
      userSummary: before.userSummary,
      status: before.status,
      visibility: before.visibility,
      firstPublishedAt: before.firstPublishedAt,
    });

    const targetUserTitle = userTitleArg || before.userTitle;
    const targetUserSummary = userSummaryArg || before.userSummary;

    if (!targetUserTitle || !targetUserSummary) {
      throw new Error('Cannot publish without userTitle and userSummary. Provide them via --userTitle and --userSummary.');
    }

    if (!isApply) {
      console.log('\n[DRY RUN] Would update row:');
      console.log({
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        firstPublishedAt: 'NOW()',
        userTitle: targetUserTitle,
        userSummary: targetUserSummary,
      });
      console.log('\nPass --apply to execute this change.');
      return;
    }

    // 2. Perform atomic update in a transaction
    await client.query('BEGIN');
    const updateQuery = `
      UPDATE "ChangelogEntry"
      SET
        status = 'PUBLISHED',
        visibility = 'PUBLIC',
        "firstPublishedAt" = COALESCE("firstPublishedAt", NOW()),
        "userTitle" = $1,
        "userSummary" = $2,
        "updatedAt" = NOW()
      WHERE id = $3
      RETURNING *;
    `;
    const updateRes = await client.query(updateQuery, [targetUserTitle, targetUserSummary, before.id]);
    if (updateRes.rowCount !== 1) {
      await client.query('ROLLBACK');
      throw new Error(`Expected exactly 1 row updated, got ${updateRes.rowCount}. Aborting.`);
    }

    await client.query('COMMIT');
    const after = updateRes.rows[0];

    console.log('\n--- AFTER SNAPSHOT ---');
    console.log({
      id: after.id,
      title: after.title,
      userTitle: after.userTitle,
      userSummary: after.userSummary,
      status: after.status,
      visibility: after.visibility,
      firstPublishedAt: after.firstPublishedAt,
    });
    console.log('\n[SUCCESS] Entry published successfully.');
  } catch (err) {
    console.error('\n[ERROR]', err.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();
