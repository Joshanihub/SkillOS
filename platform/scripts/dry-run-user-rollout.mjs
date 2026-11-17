import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';

const prisma = new PrismaClient({
  datasources: { db: { url: 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev' } },
});

async function main() {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      sectionViews: {
        select: { section: true, lastViewedAt: true },
      },
      updateStates: {
        select: { eventId: true, seenAt: true, readAt: true, updatedAt: true },
      },
      sessions: {
        select: { sessionToken: true, expires: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`Found ${users.length} users in local database.`);

  // Load public changelog entries
  const changelogEntries = JSON.parse(fs.readFileSync('evidence/raw/changelog-41-public-entries.json', 'utf8'));

  // Calculate rollout baseline per user:
  // Best signal:
  // 1. Existing changelog UserSectionView.lastViewedAt
  // 2. Max UserUpdateState.readAt
  // 3. Rollout timestamp cap (so users don't see 41 historical entries)
  const rolloutTimestamp = new Date('2026-11-10T00:00:00Z');

  const userRolloutReport = [];

  for (const u of users) {
    const changelogView = u.sectionViews.find(v => v.section === 'changelog');
    
    // Find max readAt from update states
    const readAts = u.updateStates
      .map(s => s.readAt)
      .filter(Boolean)
      .map(d => new Date(d).getTime());
    const maxReadAt = readAts.length > 0 ? new Date(Math.max(...readAts)) : null;

    // Determine backfilled changelog cursor
    let backfillSource = 'user_created_at';
    let effectiveChangelogCursor = u.createdAt;

    if (changelogView && changelogView.lastViewedAt) {
      effectiveChangelogCursor = changelogView.lastViewedAt;
      backfillSource = 'existing_section_view';
    } else if (maxReadAt) {
      effectiveChangelogCursor = maxReadAt;
      backfillSource = 'user_update_state_read_at';
    } else if (u.createdAt < rolloutTimestamp) {
      // User existed before rollout: set cursor to rollout timestamp so they don't get blasted with old history
      effectiveChangelogCursor = rolloutTimestamp;
      backfillSource = 'rollout_timestamp_cap';
    }

    // Determine unseen changelog entries for this user:
    // firstPublishedAt > effectiveChangelogCursor AND within 90 days of now
    const now = new Date('2026-11-10T22:00:00Z');
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 3600 * 1000);

    const unseenEntries = changelogEntries.filter(e => {
      const pubDate = new Date(e.releaseDate || e.createdAt);
      return pubDate > effectiveChangelogCursor && pubDate >= ninetyDaysAgo;
    });

    userRolloutReport.push({
      userId: u.id,
      email: u.email ? u.email.replace(/(.{2})(.*)(@.*)/, '$1***$3') : 'no-email',
      role: u.role,
      userCreatedAt: u.createdAt.toISOString().slice(0, 10),
      cursorBackfillSource: backfillSource,
      backfilledCursor: effectiveChangelogCursor.toISOString().slice(0, 10),
      unseenChangelogCount: unseenEntries.length,
      bannerNotice: unseenEntries.length > 0 ? `v${unseenEntries[0].version}: ${unseenEntries[0].title.slice(0, 28)}...` : 'NONE (Banner Hidden)',
      navBadgeChangelog: unseenEntries.length > 0 ? (unseenEntries.length > 9 ? '9+' : String(unseenEntries.length)) : '0',
    });
  }

  console.table(userRolloutReport);

  const outPath = 'evidence/raw/user-rollout-dry-run.json';
  fs.writeFileSync(outPath, JSON.stringify(userRolloutReport, null, 2), 'utf8');
  console.log(`Saved dry-run report to ${outPath}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
