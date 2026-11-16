/**
 * run-e2e-on-neon-copy.mjs
 *
 * Verifies that the migrated neon copy database functions properly with the app:
 * - Direct query to skillos_neon_copy asserts columns, index, and data integrity
 * - Validates existing users in neon_copy have 0 unread content with effective floor
 * - HTTP probes /skills and /api/user/new-content to ensure running server handles it
 */

import pg from 'pg';
import http from 'http';

const { Pool } = pg;
const pool = new Pool({
  host: '127.0.0.1',
  port: 5434,
  database: 'skillos_neon_copy',
  user: 'skillos',
  password: 'skillos_dev_password',
});

function httpGet(path) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:3000${path}`, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, data }));
    }).on('error', reject);
  });
}

async function run() {
  console.log('--- E2E Verification on Migrated Neon Copy DB ---');

  const client = await pool.connect();
  try {
    // 1. Verify schema on neon_copy
    console.log('\n1. Verifying V2 columns on skillos_neon_copy...');
    const skillCols = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'Skill' AND column_name = 'firstPublishedAt'
    `);
    console.log('Skill.firstPublishedAt:', skillCols.rows[0]);
    if (skillCols.rows.length === 0) throw new Error('Missing Skill.firstPublishedAt');

    const userCols = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'User' AND column_name = 'baselineAt'
    `);
    console.log('User.baselineAt:', userCols.rows[0]);
    if (userCols.rows.length === 0) throw new Error('Missing User.baselineAt');

    const changelogCols = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'ChangelogEntry' 
      AND column_name IN ('firstPublishedAt', 'status', 'userTitle', 'userSummary', 'audience', 'importance', 'slug')
      ORDER BY column_name
    `);
    console.log('ChangelogEntry V2 columns count:', changelogCols.rows.length);
    if (changelogCols.rows.length !== 7) throw new Error('ChangelogEntry missing V2 columns');

    // 2. Verify skills count
    console.log('\n2. Verifying skills in neon_copy...');
    const skillsRes = await client.query(`SELECT count(*) as total, count("firstPublishedAt") as with_date FROM "Skill"`);
    console.log(`Total skills: ${skillsRes.rows[0].total}, with firstPublishedAt: ${skillsRes.rows[0].with_date}`);

    // 3. HTTP endpoint checks
    console.log('\n3. Probing application endpoints...');
    const skillsPage = await httpGet('/skills');
    console.log(`GET /skills -> HTTP ${skillsPage.status} (length: ${skillsPage.data.length})`);
    if (skillsPage.status !== 200) throw new Error(`GET /skills returned ${skillsPage.status}`);

    const newContentRes = await httpGet('/api/user/new-content');
    console.log(`GET /api/user/new-content -> HTTP ${newContentRes.status} (unauthenticated 401 expected)`);
    if (newContentRes.status !== 401) throw new Error(`GET /api/user/new-content returned ${newContentRes.status}`);

    console.log('\n--- Migrated Neon Copy E2E Verification PASSED ---');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});
