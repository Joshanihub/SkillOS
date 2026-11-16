const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

async function main() {
  const rootDir = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
  const url = "postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&connect_timeout=30";
  const p = new PrismaClient({ datasources: { db: { url } } });
  
  console.log("Connecting to Neon (allowing up to 30s for wake-up)...");
  try {
    const users = await p.user.findMany({
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
        sectionViews: { select: { section: true, lastViewedAt: true } },
        updateStates: { select: { eventId: true, seenAt: true, readAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    console.log(`Fetched ${users.length} users from Neon.`);
    
    // Load public changelog entries
    const changelogPath = path.join(rootDir, 'evidence', 'raw', 'changelog-41-public-entries.json');
    const changelogEntries = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
    const rolloutTimestamp = new Date('2026-11-10T00:00:00Z');
    const now = new Date('2026-11-10T22:00:00Z');
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 3600 * 1000);

    const report = [];
    for (const u of users) {
      const changelogView = u.sectionViews.find(v => v.section === 'changelog');
      const readAts = u.updateStates.map(s => s.readAt).filter(Boolean).map(d => new Date(d).getTime());
      const maxReadAt = readAts.length > 0 ? new Date(Math.max(...readAts)) : null;

      let backfillSource = 'user_created_at';
      let effectiveChangelogCursor = u.createdAt;

      if (changelogView && changelogView.lastViewedAt) {
        effectiveChangelogCursor = changelogView.lastViewedAt;
        backfillSource = 'existing_section_view';
      } else if (maxReadAt) {
        effectiveChangelogCursor = maxReadAt;
        backfillSource = 'user_update_state_read_at';
      } else if (u.createdAt < rolloutTimestamp) {
        effectiveChangelogCursor = rolloutTimestamp;
        backfillSource = 'rollout_timestamp_cap';
      }

      const unseenEntries = changelogEntries.filter(e => {
        const pubDate = new Date(e.releaseDate || e.createdAt);
        return pubDate > effectiveChangelogCursor && pubDate >= ninetyDaysAgo;
      });

      report.push({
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

    console.table(report);
    const outPath = path.join(rootDir, 'evidence', 'raw', 'user-rollout-dry-run-15-users.json');
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(`Saved 15-user dry run report to ${outPath}`);
  } catch(e) {
    console.error("Neon connection error:", e.message);
  } finally {
    await p.$disconnect();
  }
}

main();
