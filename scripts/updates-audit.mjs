/**
 * Brief 8 — Phase 0 Audit Script
 *
 * Queries the local DB for the counts and shapes needed to understand the
 * "NEW" badge system.  Run via evidence-run so the output is hashed and saved:
 *
 *   node scripts/evidence-run.mjs updates-audit -- node scripts/updates-audit.mjs
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('=== BRIEF 8 — Phase 0 DB Audit ===\n');

  // ── 1. ChangelogEntry counts ─────────────────────────────────────────────
  const [changelogTotal, changelogPublic, changelogInternal, changelogAutoSync] =
    await Promise.all([
      prisma.changelogEntry.count(),
      prisma.changelogEntry.count({ where: { visibility: 'PUBLIC' } }),
      prisma.changelogEntry.count({ where: { visibility: 'INTERNAL' } }),
      prisma.changelogEntry.count({ where: { source: 'AUTO_SYNC' } }),
    ]);

  const latestEntry = await prisma.changelogEntry.findFirst({
    where: { visibility: 'PUBLIC' },
    orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }],
    select: { id: true, version: true, title: true, releaseDate: true, createdAt: true, source: true, commitHash: true },
  });

  const autoSyncPublic = await prisma.changelogEntry.count({
    where: { visibility: 'PUBLIC', source: 'AUTO_SYNC' },
  });

  console.log('── ChangelogEntry ──────────────────────────────');
  console.log(`  Total rows      : ${changelogTotal}`);
  console.log(`  PUBLIC          : ${changelogPublic}`);
  console.log(`  INTERNAL        : ${changelogInternal}`);
  console.log(`  AUTO_SYNC total : ${changelogAutoSync}`);
  console.log(`  AUTO_SYNC+PUBLIC: ${autoSyncPublic}  ← directly causes banner text`);
  if (latestEntry) {
    console.log(`  Latest PUBLIC   : v${latestEntry.version} "${latestEntry.title}"`);
    console.log(`    releaseDate   : ${latestEntry.releaseDate?.toISOString()}`);
    console.log(`    createdAt     : ${latestEntry.createdAt?.toISOString()}`);
    console.log(`    source        : ${latestEntry.source}`);
    console.log(`    commitHash    : ${latestEntry.commitHash ?? 'null'}`);
  } else {
    console.log('  Latest PUBLIC   : NONE');
  }

  // ── 2. UpdateEvent counts ────────────────────────────────────────────────
  const now = new Date();
  const [eventTotal, eventUser, eventAdmin, eventOwner, eventActive] =
    await Promise.all([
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
  console.log(`  Total rows   : ${eventTotal}`);
  console.log(`  audience=USER: ${eventUser}`);
  console.log(`  audience=ADMIN: ${eventAdmin}`);
  console.log(`  audience=OWNER: ${eventOwner}`);
  console.log(`  Active (not expired, published): ${eventActive}`);
  console.log('  By section+audience:');
  for (const row of eventsBySection) {
    console.log(`    ${row.section.padEnd(20)} | ${row.audience.padEnd(6)} | ${row._count._all}`);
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
    console.log(`    ${row.section.padEnd(20)} | ${row._count._all} users have a cursor`);
  }

  // ── 4. UserUpdateState ───────────────────────────────────────────────────
  const stateTotal = await prisma.userUpdateState.count();
  const stateRead = await prisma.userUpdateState.count({ where: { readAt: { not: null } } });
  console.log('\n── UserUpdateState ─────────────────────────────');
  console.log(`  Total rows   : ${stateTotal}`);
  console.log(`  readAt != null: ${stateRead}`);

  // ── 5. Skills — createdAt range ──────────────────────────────────────────
  const skillAgg = await prisma.skill.aggregate({
    _count: { _all: true },
    _min: { createdAt: true },
    _max: { createdAt: true },
  });
  console.log('\n── Skill (DB rows) ─────────────────────────────');
  console.log(`  Total        : ${skillAgg._count._all}`);
  console.log(`  Oldest createdAt: ${skillAgg._min.createdAt?.toISOString() ?? 'N/A'}`);
  console.log(`  Newest createdAt: ${skillAgg._max.createdAt?.toISOString() ?? 'N/A'}`);

  // ── 6. User.baselineAt availability ─────────────────────────────────────
  // The column may not exist yet.  Catch schema error gracefully.
  try {
    const userCount = await prisma.user.count();
    const baselineSet = await prisma.user.count({ where: { baselineAt: { not: null } } });
    console.log('\n── User.baselineAt ─────────────────────────────');
    console.log(`  Total users  : ${userCount}`);
    console.log(`  baselineAt set: ${baselineSet}`);
  } catch {
    console.log('\n── User.baselineAt : COLUMN DOES NOT EXIST YET (schema change needed)');
  }

  // ── 7. ChangelogEntry.firstPublishedAt availability ─────────────────────
  try {
    // @ts-expect-error field may not exist
    const fpCount = await prisma.changelogEntry.count({ where: { firstPublishedAt: { not: null } } });
    console.log('\n── ChangelogEntry.firstPublishedAt ─────────────');
    console.log(`  Rows with value: ${fpCount}`);
  } catch {
    console.log('\n── ChangelogEntry.firstPublishedAt : COLUMN DOES NOT EXIST YET');
  }

  // ── 8. Auto-publish behaviour summary ────────────────────────────────────
  console.log('\n── Auto-publish verdict ────────────────────────');
  if (autoSyncPublic > 0) {
    console.log('  ⚠️  AUTO_SYNC creates PUBLIC entries directly — no draft step.');
    console.log('  Every git push through the admin panel immediately adds a public banner.');
    console.log('  This is the source of jargon banners (e.g. "v7.0: Agent Kill-Switch …").');
  } else {
    console.log('  AUTO_SYNC entries are either 0 or all INTERNAL — no immediate banner risk.');
  }

  console.log('\n=== Audit complete ===');
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => prisma.$disconnect());

