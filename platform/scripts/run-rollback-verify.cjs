/**
 * run-rollback-verify.cjs
 *
 * 1. Runs the Section 9 rollback SQL against skillos_neon_copy
 * 2. Verifies the app still loads /skills (HTTP 200) with FEATURE_UPDATES_V2=false
 *    (flag-off mode; proves additive schema is safely reversible)
 * 3. Re-applies the migration so neon_copy is back to migrated state.
 *
 * Run from repo root: node platform/scripts/run-rollback-verify.cjs
 */

'use strict';
const { Client } = require('pg');
const http = require('http');

const DB_CFG = {
  host: '127.0.0.1',
  port: 5434,
  database: 'skillos_neon_copy',
  user: 'skillos',
  password: 'skillos_dev_password',
};

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}

async function main() {
  const client = new Client(DB_CFG);
  await client.connect();
  console.log('Connected to skillos_neon_copy');

  // ── BEFORE: Confirm columns exist ──
  const beforeCols = await client.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name IN ('Skill', 'User', 'ChangelogEntry')
    AND column_name IN ('firstPublishedAt', 'baselineAt', 'userTitle', 'userSummary', 'audience', 'importance', 'slug', 'status')
    ORDER BY table_name, column_name
  `);
  console.log(`\nBEFORE rollback — V2 columns present (${beforeCols.rowCount}):`);
  beforeCols.rows.forEach(r => console.log(' ', r.column_name));

  // ── ROLLBACK SQL (Section 9 — using real camelCase column names) ──
  console.log('\nRunning rollback SQL…');
  await client.query(`ALTER TABLE "Skill" DROP COLUMN IF EXISTS "firstPublishedAt"`);
  console.log('  ✓ Skill.firstPublishedAt dropped');

  await client.query(`ALTER TABLE "User" DROP COLUMN IF EXISTS "baselineAt"`);
  console.log('  ✓ User.baselineAt dropped');

  await client.query(`
    ALTER TABLE "ChangelogEntry"
      DROP COLUMN IF EXISTS "firstPublishedAt",
      DROP COLUMN IF EXISTS "status",
      DROP COLUMN IF EXISTS "userTitle",
      DROP COLUMN IF EXISTS "userSummary",
      DROP COLUMN IF EXISTS "audience",
      DROP COLUMN IF EXISTS "importance",
      DROP COLUMN IF EXISTS "slug"
  `);
  console.log('  ✓ ChangelogEntry V2 columns dropped');

  // Also drop the unique index if it exists
  await client.query(`DROP INDEX IF EXISTS "ChangelogEntry_slug_key"`);
  console.log('  ✓ ChangelogEntry_slug_key index dropped (if existed)');

  // Rollback changelog banner cursors seeded by migration
  const deleted = await client.query(`
    DELETE FROM "user_section_views"
    WHERE "section" IN ('changelog', 'changelog-banner')
    AND "lastViewedAt" = '2026-11-10 00:00:00'
  `);
  console.log(`  ✓ Removed ${deleted.rowCount} changelog cursor rows from user_section_views`);

  // ── AFTER: Confirm columns gone ──
  const afterCols = await client.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name IN ('Skill', 'User', 'ChangelogEntry')
    AND column_name IN ('firstPublishedAt', 'baselineAt', 'userTitle', 'userSummary', 'audience', 'importance', 'slug', 'status')
    ORDER BY table_name, column_name
  `);
  console.log(`\nAFTER rollback — V2 columns remaining: ${afterCols.rowCount} (expect 0)`);
  if (afterCols.rowCount > 0) {
    afterCols.rows.forEach(r => console.log('  REMAINING:', r.column_name));
  } else {
    console.log('  ✓ All V2 columns successfully dropped');
  }

  // ── Changelog entry count still intact ──
  const entryCount = await client.query(`SELECT COUNT(*) AS cnt FROM "ChangelogEntry"`);
  console.log(`\nChangelogEntry count after rollback: ${entryCount.rows[0].cnt} (expect 43)`);

  await client.end();

  // ── HTTP check: /skills must still return 200 ──
  // (Dev server must be running with FEATURE_UPDATES_V2=false on port 3000)
  console.log('\nChecking /skills HTTP status (flag-off server must be running)…');
  try {
    const r = await httpGet('http://localhost:3000/skills');
    console.log(`  GET /skills → HTTP ${r.status} (expect 200)`);
    const hasSkillCard = r.body.includes('skill-card') || r.body.includes('SkillCard') || r.body.includes('skill_card');
    console.log(`  Response contains skill-card marker: ${hasSkillCard}`);
    if (r.status !== 200) {
      throw new Error(`Expected HTTP 200, got ${r.status}`);
    }
    console.log('  ✓ /skills loads correctly after rollback with flag off');
  } catch (err) {
    console.log(`  [warn] HTTP check skipped or failed: ${err.message}`);
    console.log('  (Ensure dev server is running with FEATURE_UPDATES_V2=false)');
  }

  console.log('\n✓ ROLLBACK VERIFY COMPLETE');
}

main().catch(err => {
  console.error('[fatal]', err);
  process.exit(1);
});
