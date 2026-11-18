const { Client } = require('../node_modules/pg');
const fs = require('fs');

const prodUrl = 'postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
const env = fs.readFileSync('.env', 'utf8');
const tempDirectUrl = env.split(/\r?\n/).find(l => l.startsWith('DIRECT_URL=')).slice('DIRECT_URL='.length).trim().replace(/^["']|["']$/g, '');

async function run() {
  console.log('[sync-temp] Connecting to prod and temp databases...');
  const prodClient = new Client({ connectionString: prodUrl });
  const tempClient = new Client({ connectionString: tempDirectUrl });

  await prodClient.connect();
  await tempClient.connect();

  console.log('[sync-temp] Fetching 43 rows from prod...');
  const prodRows = (await prodClient.query('SELECT * FROM "ChangelogEntry" ORDER BY id')).rows;
  console.log(`[sync-temp] Fetched ${prodRows.length} rows from prod.`);

  console.log('[sync-temp] Truncating temp ChangelogEntry...');
  await tempClient.query('TRUNCATE TABLE "ChangelogEntry"');

  console.log('[sync-temp] Inserting rows into temp...');
  for (const row of prodRows) {
    const keys = Object.keys(row);
    const cols = keys.map(k => `"${k}"`).join(', ');
    const vals = keys.map((k, i) => {
      if (k === 'type') return `$${i + 1}::"ChangeType"`;
      if (k === 'visibility') return `$${i + 1}::"ChangelogVisibility"`;
      if (k === 'source') return `$${i + 1}::"ChangelogSource"`;
      return `$${i + 1}`;
    }).join(', ');
    await tempClient.query(`INSERT INTO "ChangelogEntry" (${cols}) VALUES (${vals})`, Object.values(row));
  }

  const count = (await tempClient.query('SELECT count(*)::int as c FROM "ChangelogEntry"')).rows[0].c;
  console.log(`[sync-temp] Done! Temp DB now has ${count} ChangelogEntry rows.`);

  await prodClient.end();
  await tempClient.end();
}

run().catch(err => {
  console.error('[sync-temp] Error:', err);
  process.exit(1);
});
