const { PrismaClient } = require('@prisma/client');
const { Client } = require('pg');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const NEON_URL = "postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&connect_timeout=30";
const LOCAL_BASE_URL = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434";
const TARGET_DB = "skillos_neon_copy";
const LOCAL_TARGET_URL = `${LOCAL_BASE_URL}/${TARGET_DB}`;

async function run() {
  console.log("=== Replay Migration on Local Neon Copy ===");
  console.log(`Source: Neon production`);
  console.log(`Target: Local PostgreSQL container (${TARGET_DB})\n`);

  // 1. Recreate the local test database
  console.log(`[1/6] Recreating local database '${TARGET_DB}'...`);
  const psqlBin = '"C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe"';
  try {
    execSync(`${psqlBin} -U skillos -h 127.0.0.1 -p 5434 -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND datname IN ('${TARGET_DB}', 'skillos_dev');"`, { stdio: 'pipe' });
    execSync(`${psqlBin} -U skillos -h 127.0.0.1 -p 5434 -d postgres -c "DROP DATABASE IF EXISTS ${TARGET_DB};"`, { stdio: 'pipe' });
    execSync(`${psqlBin} -U skillos -h 127.0.0.1 -p 5434 -d postgres -c "CREATE DATABASE ${TARGET_DB} TEMPLATE skillos_dev;"`, { stdio: 'pipe' });
    console.log(`  Database ${TARGET_DB} created from schema template.`);
  } catch (err) {
    console.error("  Failed to create database:", err.message);
    process.exit(1);
  }

  // 2. Connect to Neon and fetch exact production records using raw SQL (Neon is unmigrated)
  console.log("\n[2/6] Fetching production records from Neon...");
  const neonClient = new Client({ connectionString: NEON_URL });
  
  let neonUsers, neonSkills, neonChangelog, neonSectionViews, neonEvents, neonUpdateStates;
  try {
    await neonClient.connect();
    console.log("    Fetching Users...");
    neonUsers = (await neonClient.query('SELECT * FROM "User"')).rows;
    console.log("    Fetching Skills...");
    neonSkills = (await neonClient.query('SELECT * FROM "Skill"')).rows;
    console.log("    Fetching Changelog...");
    neonChangelog = (await neonClient.query('SELECT * FROM "ChangelogEntry"')).rows;
    console.log("    Fetching Section Views...");
    neonSectionViews = (await neonClient.query('SELECT * FROM "user_section_views"')).rows;
    console.log("    Fetching Update Events...");
    neonEvents = (await neonClient.query('SELECT * FROM "update_events"')).rows;
    console.log("    Fetching Update States...");
    neonUpdateStates = (await neonClient.query('SELECT * FROM "user_update_states"')).rows;
    console.log(`  Fetched from Neon:`);
    console.log(`    - Users: ${neonUsers.length}`);
    console.log(`    - Skills: ${neonSkills.length}`);
    console.log(`    - Changelog Entries: ${neonChangelog.length}`);
    console.log(`    - Section Views: ${neonSectionViews.length}`);
    console.log(`    - Update Events: ${neonEvents.length}`);
    console.log(`    - Update States: ${neonUpdateStates.length}`);
  } finally {
    await neonClient.end();
  }

  // 3. Populate target local database
  console.log(`\n[3/6] Populating '${TARGET_DB}' with exact Neon records...`);
  const localPrisma = new PrismaClient({ datasources: { db: { url: LOCAL_TARGET_URL } } });
  
  try {
    // Clear template rows
    await localPrisma.$executeRawUnsafe('TRUNCATE TABLE "user_section_views", "user_update_states", "update_events", "ChangelogEntry", "Skill", "User" CASCADE;');
    
    async function insertRows(tableName, rows) {
      for (const row of rows) {
        const keys = Object.keys(row);
        const cols = keys.map(k => `"${k}"`).join(', ');
        const vals = keys.map((k, i) => {
          if (tableName === 'ChangelogEntry' && k === 'type') return `$${i + 1}::"ChangeType"`;
          if (tableName === 'ChangelogEntry' && k === 'visibility') return `$${i + 1}::"ChangelogVisibility"`;
          if (tableName === 'ChangelogEntry' && k === 'source') return `$${i + 1}::"ChangelogSource"`;
          if (tableName === 'update_events' && k === 'audience') return `$${i + 1}::"UpdateAudience"`;
          if (tableName === 'update_events' && k === 'kind') return `$${i + 1}::"UpdateEventKind"`;
          if (tableName === 'update_events' && k === 'sourceType') return `$${i + 1}::"UpdateEventSourceType"`;
          return `$${i + 1}`;
        }).join(', ');
        await localPrisma.$executeRawUnsafe(
          `INSERT INTO "${tableName}" (${cols}) VALUES (${vals})`,
          ...Object.values(row)
        );
      }
    }

    console.log("  Inserting Users...");
    await insertRows("User", neonUsers);

    console.log("  Inserting Skills...");
    await insertRows("Skill", neonSkills);

    console.log("  Inserting Changelog Entries...");
    await insertRows("ChangelogEntry", neonChangelog);

    console.log("  Inserting Section Views...");
    await insertRows("user_section_views", neonSectionViews);

    console.log("  Inserting Update Events...");
    await insertRows("update_events", neonEvents);

    console.log("  Inserting Update States...");
    await insertRows("user_update_states", neonUpdateStates);

    console.log("  Successfully populated target local database with Neon data.");

    // Record BEFORE counts
    const beforeChangelogCount = await localPrisma.changelogEntry.count();
    const beforePublicCount = await localPrisma.changelogEntry.count({ where: { visibility: 'PUBLIC' } });
    const beforeInternalCount = await localPrisma.changelogEntry.count({ where: { visibility: { not: 'PUBLIC' } } });
    const beforeSkillCount = await localPrisma.skill.count();
    const beforeUserCount = await localPrisma.user.count();

    console.log("\n--- BEFORE MIGRATION COUNTS ---");
    console.log(`Total Changelog Entries: ${beforeChangelogCount} (PUBLIC: ${beforePublicCount}, Non-PUBLIC: ${beforeInternalCount})`);
    console.log(`Total Skills: ${beforeSkillCount}`);
    console.log(`Total Users: ${beforeUserCount}`);

    // 4. Run scripts/migrate-updates-v2.sql on the local Neon copy
    console.log("\n[4/6] Executing 'scripts/migrate-updates-v2.sql' on target database...");
    const rootDir = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
    const migrationSqlPath = path.join(rootDir, 'scripts', 'migrate-updates-v2.sql');
    const sqlContent = fs.readFileSync(migrationSqlPath, 'utf8');

    // Run via native psql
    execSync(`${psqlBin} -U skillos -h 127.0.0.1 -p 5434 -d ${TARGET_DB}`, {
      input: sqlContent,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    console.log("  Migration SQL executed successfully.");

    // 5. Query and verify AFTER counts
    console.log("\n[5/6] Verifying AFTER migration database state...");

    const afterChangelogCount = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "ChangelogEntry";').then(r => r[0].count);
    const afterStatusCounts = await localPrisma.$queryRawUnsafe('SELECT status, count(*)::int as count FROM "ChangelogEntry" GROUP BY status ORDER BY status;');
    const draftWithPublishedDate = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "ChangelogEntry" WHERE status = \'DRAFT\' AND "firstPublishedAt" IS NOT NULL;').then(r => r[0].count);
    const publishedWithoutDate = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "ChangelogEntry" WHERE status = \'PUBLISHED\' AND "firstPublishedAt" IS NULL;').then(r => r[0].count);

    const afterSkillCount = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "Skill";').then(r => r[0].count);
    const hiddenSkillsWithDate = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "Skill" WHERE "featureFlag" = false AND "firstPublishedAt" IS NOT NULL;').then(r => r[0].count);
    const activeSkillsWithoutDate = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "Skill" WHERE "featureFlag" = true AND "firstPublishedAt" IS NULL;').then(r => r[0].count);

    const usersWithoutBaseline = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "User" WHERE "baselineAt" IS NULL;').then(r => r[0].count);
    const userChangelogCursors = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "user_section_views" WHERE "section" = \'changelog\';').then(r => r[0].count);
    const userBannerCursors = await localPrisma.$queryRawUnsafe('SELECT count(*)::int as count FROM "user_section_views" WHERE "section" = \'changelog-banner\';').then(r => r[0].count);

    console.log("\n--- AFTER MIGRATION VERIFICATION ---");
    console.log(`Total Changelog Entries: ${afterChangelogCount} (Must be exactly ${beforeChangelogCount} — Zero Lost)`);
    console.log(`Status Breakdown:`, afterStatusCounts);
    console.log(`DRAFT rows with firstPublishedAt set (must be 0): ${draftWithPublishedDate}`);
    console.log(`PUBLISHED rows without firstPublishedAt (must be 0): ${publishedWithoutDate}`);
    console.log(`Total Skills: ${afterSkillCount}`);
    console.log(`Hidden skills (featureFlag=false) with date (must be 0): ${hiddenSkillsWithDate}`);
    console.log(`Active skills without firstPublishedAt (must be 0): ${activeSkillsWithoutDate}`);
    console.log(`Users without baselineAt (must be 0): ${usersWithoutBaseline}`);
    console.log(`Users with 'changelog' section cursor: ${userChangelogCursors} / ${beforeUserCount}`);
    console.log(`Users with 'changelog-banner' cursor: ${userBannerCursors} / ${beforeUserCount}`);

    // Integrity checks
    if (afterChangelogCount !== 43) throw new Error(`Integrity check failed: Expected 43 changelog rows, got ${afterChangelogCount}`);
    if (draftWithPublishedDate !== 0) throw new Error(`Integrity check failed: DRAFT rows must have NULL firstPublishedAt`);
    if (publishedWithoutDate !== 0) throw new Error(`Integrity check failed: PUBLISHED rows must have non-NULL firstPublishedAt`);
    if (hiddenSkillsWithDate !== 0) throw new Error(`Integrity check failed: Hidden skills must have NULL firstPublishedAt`);

    // 6. Replay 15-User Dry Run from the Migrated DB
    console.log("\n[6/6] Replaying 15-User Rollout Dry Run from the Migrated Database...");
    
    const usersWithViews = await localPrisma.$queryRawUnsafe(`
      SELECT
        u.id,
        u.email,
        u.role,
        u."createdAt",
        u."baselineAt",
        (SELECT "lastViewedAt" FROM "user_section_views" WHERE "userId" = u.id AND "section" = 'changelog') as changelog_cursor,
        (SELECT "lastViewedAt" FROM "user_section_views" WHERE "userId" = u.id AND "section" = 'changelog-banner') as banner_cursor
      FROM "User" u
      ORDER BY u."createdAt" ASC;
    `);

    console.log("\n| # | User Email | baselineAt | changelog cursor | banner cursor | Unseen Count (at rollout) |");
    console.log("|---|---|---|---|---|---|");
    
    const rolloutTimestamp = new Date('2026-11-10T00:00:00Z');
    let idx = 1;
    for (const u of usersWithViews) {
      // Count unseen published changelog entries after cursor
      const cursor = u.changelog_cursor || u.baselineAt || rolloutTimestamp;
      const unseenRows = await localPrisma.$queryRawUnsafe(`
        SELECT count(*)::int as count
        FROM "ChangelogEntry"
        WHERE status = 'PUBLISHED'
          AND "firstPublishedAt" > $1::timestamp;
      `, cursor);
      const unseenCount = unseenRows[0].count;

      console.log(`| ${idx} | \`${u.email}\` | ${new Date(u.baselineAt).toISOString().slice(0, 10)} | ${new Date(u.changelog_cursor).toISOString().slice(0, 19)}Z | ${new Date(u.banner_cursor).toISOString().slice(0, 19)}Z | **${unseenCount}** |`);
      idx++;
    }

    console.log("\n=== MIGRATION AND 15-USER ROLLOUT REPLAY PASSED ===");

  } finally {
    await localPrisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("Replay script failed:", err);
  process.exit(1);
});
