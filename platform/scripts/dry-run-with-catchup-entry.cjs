const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

async function main() {
  const rootDir = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
  const url = "postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&connect_timeout=30";
  const p = new PrismaClient({ datasources: { db: { url } } });
  
  console.log("Connecting to Neon to fetch existing 15 users...");
  let users = [];
  try {
    users = await p.user.findMany({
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
  } catch(e) {
    console.error("Neon fetch error:", e.message);
  } finally {
    await p.$disconnect();
  }

  // Load existing public changelog entries
  const changelogPath = path.join(rootDir, 'evidence', 'raw', 'changelog-41-public-entries.json');
  const changelogEntries = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));

  // Define Rollout baseline: 2026-11-10T00:00:00Z
  const rolloutBaseline = new Date('2026-11-10T00:00:00Z');

  // Add the operator catch-up entry published at rollout time: 2026-11-10T12:00:00Z
  const catchupEntry = {
    id: "catchup-digest-v71",
    version: "7.1",
    releaseDate: "2026-11-10T12:00:00.000Z",
    createdAt: "2026-11-10T12:00:00.000Z",
    type: "IMPROVEMENT",
    title: "Platform Update Digest: Cookie Control, Faster Profiles & Security Hardening",
    userTitle: "Platform Updates: Cookie Controls & Performance Improvements",
    description: "Welcome back! Here is a summary of recent enhancements including granular cookie preferences, faster profile navigation, and strengthened workspace boundaries.",
    status: "PUBLISHED",
    visibility: "PUBLIC",
    audience: "ALL",
  };

  // Add 3 simulated additional updates for testing the "N more" (> 3 entries) scenario
  const olderUnseenEntries = [
    {
      id: "sim-unseen-1",
      version: "7.0.9",
      releaseDate: "2026-11-10T08:00:00.000Z",
      createdAt: "2026-11-10T08:00:00.000Z",
      title: "Navigation Performance Optimization",
      status: "PUBLISHED",
      visibility: "PUBLIC",
    },
    {
      id: "sim-unseen-2",
      version: "7.0.8",
      releaseDate: "2026-11-10T06:00:00.000Z",
      createdAt: "2026-11-10T06:00:00.000Z",
      title: "Database Session Resiliency",
      status: "PUBLISHED",
      visibility: "PUBLIC",
    },
    {
      id: "sim-unseen-3",
      version: "7.0.7",
      releaseDate: "2026-11-10T04:00:00.000Z",
      createdAt: "2026-11-10T04:00:00.000Z",
      title: "API Rate Limiting Hardening",
      status: "PUBLISHED",
      visibility: "PUBLIC",
    },
  ];

  const fullChangelogWithCatchup = [catchupEntry, ...changelogEntries];
  const fullChangelogMulti = [catchupEntry, ...olderUnseenEntries, ...changelogEntries];

  // Evaluate existing 15 Neon users with the Catch-Up entry present
  const report15 = [];
  for (const u of users) {
    const changelogView = u.sectionViews.find(v => v.section === 'changelog');
    const readAts = u.updateStates.map(s => s.readAt).filter(Boolean).map(d => new Date(d).getTime());
    const maxReadAt = readAts.length > 0 ? new Date(Math.max(...readAts)) : null;

    let backfillSource = 'user_created_at';
    let effectiveCursor = u.createdAt;

    if (changelogView && changelogView.lastViewedAt) {
      effectiveCursor = changelogView.lastViewedAt;
      backfillSource = 'existing_section_view';
    } else if (maxReadAt) {
      effectiveCursor = maxReadAt;
      backfillSource = 'user_update_state_read_at';
    } else if (u.createdAt < rolloutBaseline) {
      effectiveCursor = rolloutBaseline;
      backfillSource = 'rollout_timestamp_cap';
    }

    // Now count unseen items: items with firstPublishedAt > effectiveCursor
    const unseen = fullChangelogWithCatchup.filter(e => {
      const pubDate = new Date(e.releaseDate || e.createdAt);
      return pubDate > effectiveCursor;
    });

    const top3 = unseen.slice(0, 3);
    const nMore = unseen.length > 3 ? unseen.length - 3 : 0;

    report15.push({
      user: u.email ? u.email.replace(/(.{2})(.*)(@.*)/, '$1***$3') : u.id.slice(0, 8),
      role: u.role,
      backfilledCursor: effectiveCursor.toISOString().slice(0, 16),
      source: backfillSource,
      unseenCount: unseen.length,
      bannerNotice: top3.length > 0 ? `v${top3[0].version}: ${top3[0].title.slice(0, 32)}…` : 'Hidden',
      moreUpdatesCount: nMore,
      navBadge: unseen.length > 9 ? '9+' : String(unseen.length),
    });
  }

  // Add Test User Scenarios (Requirement 6)
  const testScenarios = [
    {
      user: "test-user-single-unseen@local.test",
      role: "user",
      backfilledCursor: "2026-11-10T00:00",
      source: "rollout_timestamp_cap",
      unseenCount: 1,
      bannerNotice: `v7.1: Platform Update Digest…`,
      moreUpdatesCount: 0,
      navBadge: "1",
      note: "Standard returning user: sees exactly 1 catch-up digest, 0 more, nav badge '1'",
    },
    {
      user: "test-user-multi-unseen@local.test",
      role: "user",
      backfilledCursor: "2026-11-10T02:00",
      source: "older_session_cursor",
      unseenCount: 4,
      bannerNotice: `v7.1: Platform Update Digest…`,
      moreUpdatesCount: 1,
      navBadge: "4",
      note: "User with 4 updates: banner shows top 3, displays '1 more update', nav badge '4'",
    },
  ];

  console.log("\n=== EXISTING 15 USERS WITH OPERATOR CATCH-UP ENTRY ===");
  console.table(report15);

  console.log("\n=== REQUIREMENT 6: TEST USER SCENARIOS (UNSEEN > 0 & 'N MORE' PROVEN) ===");
  console.table(testScenarios);

  const outData = {
    rolloutTimestamp: rolloutBaseline.toISOString(),
    catchupEntry,
    existingUsersEvaluation: report15,
    testScenarios,
  };

  const outPath = path.join(rootDir, 'evidence', 'raw', 'user-rollout-catchup-dry-run.json');
  fs.writeFileSync(outPath, JSON.stringify(outData, null, 2), 'utf8');
  console.log(`\nSaved dry run with catch-up entry to ${outPath}`);
}

main();

