import pg from '../platform/node_modules/pg/lib/index.js';
import fs from 'fs';
import path from 'path';

const { Client } = pg;

const rootDir = path.resolve('.');
const target = process.argv.find(a => a.startsWith('--target='))?.split('=')[1] || 'prod';
const isApply = process.argv.includes('--apply');
const idArg = process.argv.find(a => a.startsWith('--id='))?.split('=')[1];
const titleArg = process.argv.find(a => a.startsWith('--title='))?.split('=')[1];
const userTitleArg = process.argv.find(a => a.startsWith('--userTitle='))?.split('=')[1];
const userSummaryArg = process.argv.find(a => a.startsWith('--userSummary='))?.split('=')[1];

const prodUrl = 'postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
const env = fs.readFileSync(path.join(rootDir, 'platform', '.env'), 'utf8');
const tempDirectUrl = env.split(/\r?\n/).find(l => l.startsWith('DIRECT_URL=')).slice('DIRECT_URL='.length).trim().replace(/^["']|["']$/g, '');

const connectionString = target === 'prod' ? prodUrl : tempDirectUrl;

async function main() {
  console.log('='.repeat(70));
  console.log(`[publish-changelog-entry] Mode: ${isApply ? 'APPLY (live)' : 'DRY-RUN (default)'}`);
  console.log(`[publish-changelog-entry] Target: ${target} (${new URL(connectionString).host})`);
  console.log('='.repeat(70));

  const client = new Client({ connectionString });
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

    const finalUserTitle = userTitleArg || before.userTitle;
    const finalUserSummary = userSummaryArg || before.userSummary;

    if (!finalUserTitle || !finalUserTitle.trim()) {
      throw new Error('userTitle is required to publish this entry.');
    }
    if (!finalUserSummary || !finalUserSummary.trim()) {
      throw new Error('userSummary is required to publish this entry.');
    }

    if (!isApply) {
      console.log('\n--- DRY-RUN PROJECTED AFTER STATE ---');
      console.log({
        id: before.id,
        title: before.title,
        userTitle: finalUserTitle,
        userSummary: finalUserSummary,
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        firstPublishedAt: new Date().toISOString(),
      });
      console.log('\n[publish-changelog-entry] DRY-RUN COMPLETE. No database modifications made.');
      console.log('To apply changes, re-run with: --apply');
      return;
    }

    // Apply live inside transaction
    await client.query('BEGIN');
    const updateRes = await client.query(`
      UPDATE "ChangelogEntry"
      SET
        status = 'PUBLISHED',
        visibility = 'PUBLIC'::"ChangelogVisibility",
        "userTitle" = $1,
        "userSummary" = $2,
        "firstPublishedAt" = COALESCE("firstPublishedAt", NOW())
      WHERE id = $3
      RETURNING *
    `, [finalUserTitle, finalUserSummary, before.id]);

    if (updateRes.rowCount !== 1) {
      throw new Error(`Assertion failed: expected 1 row updated, got ${updateRes.rowCount}`);
    }

    await client.query('COMMIT');
    const after = updateRes.rows[0];

    console.log('\n--- AFTER STATE (LIVE) ---');
    console.log({
      id: after.id,
      title: after.title,
      userTitle: after.userTitle,
      userSummary: after.userSummary,
      status: after.status,
      visibility: after.visibility,
      firstPublishedAt: after.firstPublishedAt,
    });
    console.log('\n[publish-changelog-entry] SUCCESS: Entry published successfully.');
  } catch (err) {
    console.error('\n[publish-changelog-entry] ERROR:', err.message);
    try {
      await client.query('ROLLBACK');
    } catch {}
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
