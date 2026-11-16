// Run from: platform/  (or via evidence-run with cmd: node platform/scripts/updates-audit.cjs)
// Brief 8 — Phase 0 DB Audit
'use strict';

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('=== BRIEF 8 — Phase 0 DB Audit ===\n');

  // ── 1. ChangelogEntry counts ─────────────────────────────────────────────
  const [changelogTotal, changelogPublic, changelogInternal, changelogAutoSync, autoSyncPublic] =
    await Promise.all([
      prisma.changelogEntry.count(),
      prisma.changelogEntry.count({ where: { visibility: 'PUBLIC' } }),
      prisma.changelogEntry.count({ where: { visibility: 'INTERNAL' } }),
      prisma.changelogEntry.count({ where: { source: 'AUTO_SYNC' } }),
      prisma.changelogEntry.count({ where: { visibility: 'PUBLIC', source: 'AUTO_SYNC' } }),
    ]);

  const latestEntry = await prisma.changelogEntry.findFirst({
    where: { visibility: 'PUBLIC' },
    orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }],
    select: { id: true, version: true, title: true, releaseDate: true, createdAt: true, source: true, commitHash: true },
  });

  const recentEntries = await prisma.changelogEntry.findMany({
    orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }],
    take: 5,
    select: { id: true, version: true, title: true, visibility: true, source: true, releaseDate: true },
  });

  console.log('── ChangelogEntry ──────────────────────────────');
  console.log(`  Total rows       : ${changelogTotal}`);
  console.log(`  PUBLIC           : ${changelogPublic}`);
  console.log(`  INTERNAL         : ${changelogInternal}`);
  console.log(`  AUTO_SYNC total  : ${changelogAutoSync}`);
  console.log(`  AUTO_SYNC+PUBLIC : ${autoSyncPublic}  <-- directly causes banner text`);
  if (latestEntry) {
    console.log(`  Latest PUBLIC    : v${latestEntry.version} "${latestEntry.title}"`);
    console.log(`    releaseDate    : ${latestEntry.releaseDate ? latestEntry.releaseDate.toISOString() : 'null'}`);
    console.log(`    createdAt      : ${latestEntry.createdAt ? latestEntry.createdAt.toISOString() : 'null'}`);
    console.log(`    source         : ${latestEntry.source}`);
    console.log(`    commitHash     : ${latestEntry.commitHash ?? 'null'}`);
  } else {
    console.log('  Latest PUBLIC    : NONE');
  }
  console.log('  5 most recent rows:');
  for (const e of recentEntries) {
    console.log(`    [${e.visibility}/${e.source}] v${e.version} "${e.title}" (${e.releaseDate ? e.releaseDate.toISOString().slice(0,10) : 'no date'})`);
  }

  // ── 2. UpdateEvent counts ────────────────────────────────────────────────
  const now = new Date();
  const [eventTotal, eventUser, eventAdmin, eventOwner, eventActive] = await Promise.all([
    prisma.updateEvent.count(),
    prisma.updateEvent.count({ where: { audience: 'USER' } }),
    prisma.updateEvent.count({ where: { audience: 'ADMIN' } }),
    prisma.updateEvent.count({ where: { audience: 'OWNER' } }),
    prisma.updateEvent.count({
      where: {
        publishedAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
  ]);

  const eventsBySection = await prisma.updateEvent.groupBy({
    by: ['section', 'audience'],
    _count: { _all: true },
    orderBy: { _count: { section: 'desc' } },
  });

  console.log('\n── UpdateEvent ─────────────────────────────────');
  console.log(`  Total rows        : ${eventTotal}`);
  console.log(`  audience=USER     : ${eventUser}`);
  console.log(`  audience=ADMIN    : ${eventAdmin}`);
  console.log(`  audience=OWNER    : ${eventOwner}`);
  console.log(`  Active (not expired, published): ${eventActive}`);
  console.log('  By section+audience:');
  for (const row of eventsBySection) {
    console.log(`    ${row.section.padEnd(24)} | ${row.audience.padEnd(6)} | ${row._count._all}`);
  }

  // ── 3. UserSectionView ───────────────────────────────────────────────────
  const [sectionViewTotal, sectionViewDistinct] = await Promise.all([
    prisma.userSectionView.count(),
    prisma.userSectionView.groupBy({ by: ['section'], _count: { _all: true } }),
  ]);

  console.log('\n── UserSectionView ─────────────────────────────');
  console.log(`  Total rows   : ${sectionViewTotal}`);
  console.log('  By section:');
  for (const row of sectionViewDistinct) {
    console.log(`    ${row.section.padEnd(24)} | ${row._count._all} users have a cursor`);
  }

  // ── 4. UserUpdateState ───────────────────────────────────────────────────
  const stateTotal = await prisma.userUpdateState.count();
  const stateRead = await prisma.userUpdateState.count({ where: { readAt: { not: null } } });
  console.log('\n── UserUpdateState ─────────────────────────────');
  console.log(`  Total rows    : ${stateTotal}`);
  console.log(`  readAt != null: ${stateRead}`);

  // ── 5. Skills — createdAt range ──────────────────────────────────────────
  const skillAgg = await prisma.skill.aggregate({
    _count: { _all: true },
    _min: { createdAt: true },
    _max: { createdAt: true },
  });
  console.log('\n── Skill (DB rows) ─────────────────────────────');
  console.log(`  Total        : ${skillAgg._count._all}`);
  console.log(`  Oldest createdAt: ${skillAgg._min.createdAt ? skillAgg._min.createdAt.toISOString() : 'N/A'}`);
  console.log(`  Newest createdAt: ${skillAgg._max.createdAt ? skillAgg._max.createdAt.toISOString() : 'N/A'}`);

  // ── 6. User.baselineAt availability ─────────────────────────────────────
  try {
    const userCount = await prisma.user.count();
    // Try to access baselineAt — will throw if column doesn't exist
    const baselineSet = await prisma.$queryRaw`SELECT COUNT(*)::int AS n FROM "User" WHERE "baselineAt" IS NOT NULL`.then(r => r[0]?.n ?? 0);
    console.log('\n── User.baselineAt ─────────────────────────────');
    console.log(`  Total users   : ${userCount}`);
    console.log(`  baselineAt set: ${baselineSet}`);
  } catch (e) {
    const userCount = await prisma.user.count();
    console.log('\n── User.baselineAt ─────────────────────────────');
    console.log(`  Total users   : ${userCount}`);
    console.log('  COLUMN DOES NOT EXIST YET (additive schema change needed)');
  }

  // ── 7. ChangelogEntry.firstPublishedAt availability ─────────────────────
  try {
    const fpCount = await prisma.$queryRaw`SELECT COUNT(*)::int AS n FROM "ChangelogEntry" WHERE "firstPublishedAt" IS NOT NULL`.then(r => r[0]?.n ?? 0);
    console.log('\n── ChangelogEntry.firstPublishedAt ─────────────');
    console.log(`  Rows with value: ${fpCount}`);
  } catch {
    console.log('\n── ChangelogEntry.firstPublishedAt : COLUMN DOES NOT EXIST YET');
  }

  // ── 8. Auto-publish verdict ───────────────────────────────────────────────
  console.log('\n── Auto-publish verdict ────────────────────────');
  if (autoSyncPublic > 0) {
    console.log('  WARNING: AUTO_SYNC creates PUBLIC entries directly — no draft step.');
    console.log('  Every git push through the admin panel immediately adds a public banner.');
    console.log('  This is the source of jargon banners (e.g. "v7.0: Agent Kill-Switch …").');
  } else if (changelogAutoSync > 0) {
    console.log('  AUTO_SYNC entries exist but are all INTERNAL — no immediate banner risk.');
  } else {
    console.log('  No AUTO_SYNC entries found in DB — changelog-auto has not run against this DB.');
  }

  // ── 9. Bug reproduction data: how many items would appear NEW to a fresh user ──
  console.log('\n── Bug: "everything NEW" for fresh authenticated user ───');
  // A fresh user has no UserSectionView rows, so lastViewedAt = null for all sections.
  // isItemNew(null, any) = true  →  every item in the DB would show NEW.
  const [totalActiveConnectors, totalActiveWorkflows, totalMcpServers] = await Promise.all([
    prisma.connector.count({ where: { status: 'active' } }),
    prisma.workflowTemplate.count({ where: { archived: false } }),
    prisma.mcpServerListing.count({ where: { status: 'approved' } }),
  ]);
  console.log(`  Skills in DB     : ${skillAgg._count._all}  → all show NEW to fresh user`);
  console.log(`  Active connectors: ${totalActiveConnectors}  → all show NEW`);
  console.log(`  Workflow templates: ${totalActiveWorkflows}  → all show NEW`);
  console.log(`  MCP server listings: ${totalMcpServers}  → all show NEW`);
  console.log(`  Changelog entries (PUBLIC): ${changelogPublic}  → changelog badge inflated`);

  console.log('\n=== Audit complete ===');
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => prisma.$disconnect());

