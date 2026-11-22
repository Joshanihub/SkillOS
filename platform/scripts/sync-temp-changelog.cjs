const { Client } = require('../node_modules/pg');
const { resolveDatabaseUrl, validateDatabaseTarget } = require('../../scripts/lib/target.cjs');

async function run() {
  const prodUrl = resolveDatabaseUrl('prod');
  const tempUrl = resolveDatabaseUrl('temp');

  if (!prodUrl || !tempUrl) {
    console.error('[sync-temp] ERROR: Both prod and temp database URLs must be resolvable.');
    process.exit(1);
  }

  // Validate targets
  validateDatabaseTarget('prod', prodUrl, { isWrite: false });
  validateDatabaseTarget('temp', tempUrl, { isWrite: true });

  console.log('[sync-temp] Target hosts validated.');
  console.log('[sync-temp] Connecting to prod and temp databases...');
  const prodClient = new Client({ connectionString: prodUrl });
  const tempClient = new Client({ connectionString: tempUrl });

  await prodClient.connect();
  await tempClient.connect();

  console.log('[sync-temp] Fetching rows from prod...');
  const prodRows = (await prodClient.query('SELECT * FROM "ChangelogEntry" ORDER BY id')).rows;
  console.log(`[sync-temp] Fetched ${prodRows.length} rows from prod.`);

  console.log('[sync-temp] Truncating temp ChangelogEntry...');
  await tempClient.query('TRUNCATE TABLE "ChangelogEntry"');

  console.log('[sync-temp] Inserting rows into temp...');
  for (const row of prodRows) {
    const keys = Object.keys(row);
    const cols = keys.map(k => `"${k}"`).join(', ');
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
    const values = keys.map(k => row[k]);
    await tempClient.query(`INSERT INTO "ChangelogEntry" (${cols}) VALUES (${placeholders})`, values);
  }

  console.log('[sync-temp] Verifying row count in temp...');
  const tempCount = (await tempClient.query('SELECT count(*)::int as c FROM "ChangelogEntry"')).rows[0].c;
  console.log(`[sync-temp] Temp ChangelogEntry count is now: ${tempCount}`);

  await prodClient.end();
  await tempClient.end();
  console.log('[sync-temp] Sync complete.');
}

run().catch(err => {
  console.error('[sync-temp] ERROR:', err.message);
  process.exit(1);
});
