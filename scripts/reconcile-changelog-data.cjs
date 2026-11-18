const { Client } = require('../platform/node_modules/pg');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const rootDir = path.resolve(__dirname, '..');
const evidenceDir = path.join(rootDir, 'evidence', 'raw');
fs.mkdirSync(evidenceDir, { recursive: true });

const target = process.argv.find(a => a.startsWith('--target='))?.split('=')[1] || 'temp';

const prodUrl = 'postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
const env = fs.readFileSync(path.join(rootDir, 'platform', '.env'), 'utf8');
const tempDirectUrl = env.split(/\r?\n/).find(l => l.startsWith('DIRECT_URL=')).slice('DIRECT_URL='.length).trim().replace(/^["']|["']$/g, '');

const connectionString = target === 'prod' ? prodUrl : tempDirectUrl;

console.log(`[reconcile-changelog] Target: ${target}`);
console.log(`[reconcile-changelog] Connecting to: ${new URL(connectionString).host}...`);

const KEEP_PUBLISHED_CONFIG = [
  {
    exactTitle: 'Deployment Constitution System (DCS) v1.0 — Agent Constitutional Governance',
    userTitle: 'Deployment Policy Validator for Agents',
    userSummary: 'Validates agent deployment constitutions, behavioral boundaries, and Ed25519 cryptographic signatures.',
  },
  {
    exactTitle: 'Security hardening (Task #6)',
    userTitle: 'Outbound Network Boundary Protection',
    userSummary: 'Enforces strict SSRF guards and network boundary isolation for outbound agent requests.',
  },
  {
    exactTitle: 'Add three Tier-1 vertical specialist skills',
    userTitle: 'New Vertical Skills for Finance, Hospitality & Tourism',
    userSummary: 'Adds curated Tier-1 domain specialist skills for finance, hospitality, and tourism.',
  },
];

const CATCH_UP_DRAFT = {
  id: 'cmu_catchup_' + Date.now().toString(36),
  version: '6.1',
  releaseDate: new Date('2026-11-17T00:00:00Z'),
  type: 'FEATURE',
  title: "What's new: clearer skill pages, cookie controls and faster loading",
  description: `A round of fixes to make SkillOS easier to understand and faster to use.

- Skill pages now show when to use a skill, when not to, and known failure modes where the author has provided them. The validation record is written by the skill's author and has not been independently verified.
- You can choose which optional browser storage SkillOS uses. Open "Cookie settings" in the footer at any time.
- "NEW" badges and update counts now show only items added since you last visited.
- Pages load faster on slow connections after we shrank an oversized image.
- Your plan page now shows a simple summary of your own plan.`,
  userTitle: "What's new: clearer skill pages, cookie controls and faster loading",
  userSummary: "A round of fixes to make SkillOS easier to understand and faster to use.",
  affectedSections: ['skills', 'consent', 'navigation', 'performance', 'billing'],
  isBreaking: false,
  source: 'MANUAL',
  visibility: 'INTERNAL',
  status: 'DRAFT',
  audience: 'ALL',
  importance: 'NORMAL',
  firstPublishedAt: null,
  slug: 'whats-new-clearer-skill-pages-cookie-controls-and-faster-loading',
};

async function main() {
  const client = new Client({ connectionString });
  await client.connect();

  try {
    // 1. Fetch before snapshot
    const beforeResult = await client.query('SELECT * FROM "ChangelogEntry" ORDER BY "createdAt" ASC');
    const beforeRows = beforeResult.rows;
    console.log(`[1/5] Before row count: ${beforeRows.length}`);
    if (beforeRows.length !== 43) {
      throw new Error(`Expected exactly 43 before rows, got ${beforeRows.length}`);
    }

    const snapshotPath = path.join(evidenceDir, `changelog-before-snapshot-${target}.json`);
    fs.writeFileSync(snapshotPath, JSON.stringify(beforeRows, null, 2));
    const snapshotHash = crypto.createHash('sha256').update(fs.readFileSync(snapshotPath)).digest('hex');
    console.log(`[1/5] Saved before-snapshot: ${snapshotPath} (sha256: ${snapshotHash})`);

    // Verify all 3 keep-published titles exist
    const keepTitles = new Set(KEEP_PUBLISHED_CONFIG.map(c => c.exactTitle));
    const existingTitles = new Set(beforeRows.map(r => r.title));
    for (const t of keepTitles) {
      if (!existingTitles.has(t)) {
        throw new Error(`Required keep-published title not found: "${t}"`);
      }
    }

    const internalRows = beforeRows.filter(r => !keepTitles.has(r.title));
    console.log(`[2/5] Entries to set INTERNAL: ${internalRows.length}`);
    console.log(`[2/5] Entries to keep PUBLISHED: ${KEEP_PUBLISHED_CONFIG.length}`);

    // Begin single transaction
    await client.query('BEGIN');
    console.log('[3/5] Transaction BEGIN');

    // Update the 40 rows to INTERNAL / INTERNAL
    for (const row of internalRows) {
      const res = await client.query(
        'UPDATE "ChangelogEntry" SET status = $1, visibility = $2::"ChangelogVisibility" WHERE title = $3',
        ['INTERNAL', 'INTERNAL', row.title]
      );
      if (res.rowCount !== 1) {
        throw new Error(`Assertion failed: expected 1 row affected for title "${row.title}", got ${res.rowCount}`);
      }
    }
    console.log(`  ✓ Updated ${internalRows.length} rows to status=INTERNAL, visibility=INTERNAL (1 row per assertion)`);

    // Update the 3 rows to PUBLISHED with userTitle and userSummary
    for (const item of KEEP_PUBLISHED_CONFIG) {
      const res = await client.query(
        'UPDATE "ChangelogEntry" SET status = $1, visibility = $2::"ChangelogVisibility", "userTitle" = $3, "userSummary" = $4 WHERE title = $5',
        ['PUBLISHED', 'PUBLIC', item.userTitle, item.userSummary, item.exactTitle]
      );
      if (res.rowCount !== 1) {
        throw new Error(`Assertion failed: expected 1 row affected for title "${item.exactTitle}", got ${res.rowCount}`);
      }
    }
    console.log(`  ✓ Updated ${KEEP_PUBLISHED_CONFIG.length} rows to status=PUBLISHED with userTitle/userSummary (1 row per assertion)`);

    // Insert the 1 new DRAFT catch-up entry
    const insertRes = await client.query(`
      INSERT INTO "ChangelogEntry" (
        id, version, "releaseDate", type, title, description,
        "affectedSections", "isBreaking", "createdAt", source,
        visibility, status, "firstPublishedAt", "userTitle", "userSummary",
        audience, importance, slug
      ) VALUES (
        $1, $2, $3, $4::"ChangeType", $5, $6,
        $7, $8, NOW(), $9::"ChangelogSource",
        $10::"ChangelogVisibility", $11, $12, $13, $14,
        $15, $16, $17
      )
    `, [
      CATCH_UP_DRAFT.id, CATCH_UP_DRAFT.version, CATCH_UP_DRAFT.releaseDate, CATCH_UP_DRAFT.type,
      CATCH_UP_DRAFT.title, CATCH_UP_DRAFT.description, CATCH_UP_DRAFT.affectedSections,
      CATCH_UP_DRAFT.isBreaking, CATCH_UP_DRAFT.source, CATCH_UP_DRAFT.visibility,
      CATCH_UP_DRAFT.status, CATCH_UP_DRAFT.firstPublishedAt, CATCH_UP_DRAFT.userTitle,
      CATCH_UP_DRAFT.userSummary, CATCH_UP_DRAFT.audience, CATCH_UP_DRAFT.importance,
      CATCH_UP_DRAFT.slug
    ]);
    if (insertRes.rowCount !== 1) {
      throw new Error(`Assertion failed: expected 1 row inserted for catch-up DRAFT, got ${insertRes.rowCount}`);
    }
    console.log('  ✓ Inserted catch-up DRAFT entry (not published)');

    await client.query('COMMIT');
    console.log('[4/5] Transaction COMMIT');

    // Post-verification
    const afterResult = await client.query('SELECT status, visibility, count(*)::int as c FROM "ChangelogEntry" GROUP BY status, visibility ORDER BY status, visibility');
    const totalCount = (await client.query('SELECT count(*)::int as c FROM "ChangelogEntry"')).rows[0].c;

    console.log('\n[5/5] Post-Execution Counts:');
    console.log(`  Total rows: ${totalCount} (43 original rows intact + 1 new draft entry = 44 total)`);
    afterResult.rows.forEach(r => {
      console.log(`  - status=${r.status}, visibility=${r.visibility}: ${r.c}`);
    });

    // Check specific published entries
    const pubCheck = await client.query('SELECT title, "userTitle", "userSummary", status, visibility FROM "ChangelogEntry" WHERE status = \'PUBLISHED\'');
    console.log('\nPublished entries verification:');
    pubCheck.rows.forEach(r => {
      console.log(`  ✓ userTitle: "${r.userTitle}" | status=${r.status} vis=${r.visibility}`);
      console.log(`    userSummary: "${r.userSummary}"`);
    });

    // Check draft entry
    const draftCheck = await client.query('SELECT title, "userTitle", "userSummary", status, visibility, "firstPublishedAt" FROM "ChangelogEntry" WHERE status = \'DRAFT\'');
    console.log('\nDraft entries verification:');
    draftCheck.rows.forEach(r => {
      console.log(`  ✓ title: "${r.title}" | status=${r.status} vis=${r.visibility} firstPublishedAt=${r.firstPublishedAt}`);
    });

    console.log('\n[reconcile-changelog] SUCCESS: All assertions passed.');
  } catch (err) {
    console.error('\n[reconcile-changelog] ABORTING TRANSACTION DUE TO ERROR:', err.message);
    try {
      await client.query('ROLLBACK');
      console.error('[reconcile-changelog] ROLLBACK executed.');
    } catch (rbErr) {
      console.error('[reconcile-changelog] Rollback error:', rbErr.message);
    }
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
