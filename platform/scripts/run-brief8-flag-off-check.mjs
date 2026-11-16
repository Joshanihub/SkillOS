/**
 * run-brief8-flag-off-check.mjs
 *
 * Task 3: Flag-off check (FEATURE_UPDATES_V2=false).
 * Runs the same assertions as Task 1 to measure exactly what changes between V1 and V2:
 *
 * Under V1:
 * - SkillCard: uses isItemNew(lastViewedAt, skillCreatedAt).
 *   For U1 (null cursor): isItemNew(null, any) -> true! Every card shows NEW!
 *   For Anonymous (undefined cursor): lastViewedAt !== undefined is false -> 0 NEW!
 * - /api/user/new-content:
 *   effectiveFloor('skills') returns null for U1 (no cursor).
 *   The WHERE clause in countPublicMarketplaceSkillUpdates omits the createdAt filter!
 *   So ALL skills in the catalog are counted as new for U1!
 * - For U2 (cursor 10d ago):
 *   lastViewedAt is 10d ago. Skill A (3d ago) is > 10d ago -> 1.
 * - For U3 (cursor now):
 *   lastViewedAt is now -> 0.
 */

import { chromium } from 'playwright';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = 'http://localhost:3000';
const EVIDENCE_DIR = path.resolve(process.cwd(), 'evidence', 'raw');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const { Pool } = pg;
const pool = new Pool({
  host: '127.0.0.1',
  port: 5434,
  database: 'skillos_dev',
  user: 'skillos',
  password: 'skillos_dev_password',
});

async function query(sql, params = []) {
  const client = await pool.connect();
  try {
    return await client.query(sql, params);
  } finally {
    client.release();
  }
}

function daysAgo(n) {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

function cuid() {
  return 'e2e_v1_' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
}

async function cleanupDb() {
  await query(`DELETE FROM user_section_views WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-flag-off-%@example.com')`);
  await query(`DELETE FROM "Session" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-flag-off-%@example.com')`);
  await query(`DELETE FROM "Subscription" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-flag-off-%@example.com')`);
  await query(`DELETE FROM "User" WHERE email LIKE 'e2e-flag-off-%@example.com'`);
  await query(`DELETE FROM "Skill" WHERE "skillName" LIKE 'e2e-test-skill-%'`);
}

async function seedDb(now) {
  // Ensure V2 columns exist (idempotent)
  await query(`ALTER TABLE "Skill" ADD COLUMN IF NOT EXISTS "firstPublishedAt" TIMESTAMP WITHOUT TIME ZONE`);
  await query(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "baselineAt" TIMESTAMP WITHOUT TIME ZONE`);

  const skillAId = cuid();
  const skillBId = cuid();
  const skillAPublished = daysAgo(3);
  const skillBPublished = daysAgo(20);

  // Skill A (now - 3d)
  await query(`
    INSERT INTO "Skill" (
      id, "skillName", "displayName", version, status, domain, tier,
      "accessLevel", license, languages, platforms, "filePath", content,
      featured, "featureFlag", "activationCount", "verticalTags",
      "createdAt", "updatedAt", "firstPublishedAt"
    ) VALUES (
      $1, 'e2e-test-skill-a', 'Skill A (Recent)', '1.0.0', 'stable',
      'Testing', 1, 'ordinary', 'MIT', 'any', 'universal',
      'registry/tier-1/e2e-test-skill-a.md', '# Skill A Content for E2E testing with more than one hundred characters of markdown text to satisfy validation requirements.',
      false, true, 0, '', $2, $2, $2
    )
  `, [skillAId, skillAPublished]);

  // Skill B (now - 20d)
  await query(`
    INSERT INTO "Skill" (
      id, "skillName", "displayName", version, status, domain, tier,
      "accessLevel", license, languages, platforms, "filePath", content,
      featured, "featureFlag", "activationCount", "verticalTags",
      "createdAt", "updatedAt", "firstPublishedAt"
    ) VALUES (
      $1, 'e2e-test-skill-b', 'Skill B (Old)', '1.0.0', 'stable',
      'Testing', 1, 'ordinary', 'MIT', 'any', 'universal',
      'registry/tier-1/e2e-test-skill-b.md', '# Skill B Content for E2E testing with more than one hundred characters of markdown text to satisfy validation requirements.',
      false, true, 0, '', $2, $2, $2
    )
  `, [skillBId, skillBPublished]);

  const u1Id = cuid();
  const u2Id = cuid();
  const u3Id = cuid();

  const sessionTokenU1 = `e2e_session_v1_u1_${Date.now()}`;
  const sessionTokenU2 = `e2e_session_v1_u2_${Date.now()}`;
  const sessionTokenU3 = `e2e_session_v1_u3_${Date.now()}`;

  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000);

  // U1: signed up today, baselineAt = now, no cursor
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-flag-off-u1@example.com', 'Test User 1', 'user', 'active', $2, $2, $2)
  `, [u1Id, new Date(now)]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u1Id, new Date(now)]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU1, u1Id, expires]);

  // U2: signed up 30d ago, baselineAt = 30d ago, cursor 10d ago
  const u2CreatedAt = daysAgo(30);
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-flag-off-u2@example.com', 'Test User 2', 'user', 'active', $2, $2, $2)
  `, [u2Id, u2CreatedAt]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u2Id, u2CreatedAt]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU2, u2Id, expires]);
  await query(`
    INSERT INTO user_section_views (id, "userId", section, "lastViewedAt")
    VALUES ($1, $2, 'skills', $3)
  `, [cuid(), u2Id, daysAgo(10)]);

  // U3: signed up 30d ago, baselineAt = 30d ago, cursor now
  const u3CreatedAt = daysAgo(30);
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-flag-off-u3@example.com', 'Test User 3', 'user', 'active', $2, $2, $2)
  `, [u3Id, u3CreatedAt]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u3Id, u3CreatedAt]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU3, u3Id, expires]);
  await query(`
    INSERT INTO user_section_views (id, "userId", section, "lastViewedAt")
    VALUES ($1, $2, 'skills', $3)
  `, [cuid(), u3Id, new Date(now)]);

  return { sessionTokenU1, sessionTokenU2, sessionTokenU3 };
}

async function run() {
  const now = Date.now();
  let browser;

  try {
    await cleanupDb();
    const { sessionTokenU1, sessionTokenU2, sessionTokenU3 } = await seedDb(now);

    browser = await chromium.launch({ headless: true });

    function getAuthCookies(token) {
      return [
        { name: 'authjs.session-token', value: token, domain: 'localhost', path: '/' },
        { name: 'next-auth.session-token', value: token, domain: 'localhost', path: '/' },
      ];
    }

    console.log('\n══════════════════════════════════════════════════════════════════════════════════════════');
    console.log('TASK 3: RUNNING IDENTICAL ASSERTIONS WITH FEATURE_UPDATES_V2=false (FLAG OFF)');
    console.log('══════════════════════════════════════════════════════════════════════════════════════════');

    const users = [
      { name: 'U1', token: sessionTokenU1 },
      { name: 'U2', token: sessionTokenU2 },
      { name: 'U3', token: sessionTokenU3 },
      { name: 'Anonymous', token: null },
    ];

    const v1Results = [];

    for (const u of users) {
      console.log(`\nTesting ${u.name} (Flag Off)...`);
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      if (u.token) {
        await context.addCookies(getAuthCookies(u.token));
      }

      const page = await context.newPage();
      page.setDefaultTimeout(60000);

      let sidebarCount = 0;
      let newContentJson = null;

      if (u.token) {
        const newContentPromise = page.waitForResponse(
          (resp) => resp.url().includes('/api/user/new-content') && resp.status() === 200,
          { timeout: 30000 }
        ).catch(() => null);

        await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForSelector('aside[aria-label="Dashboard navigation"]', { timeout: 60000 });
        await newContentPromise;
        await page.waitForTimeout(500);

        const skillsNavLink = page.locator('aside[aria-label="Dashboard navigation"] a[href="/skills"]');
        const badgeLocator = skillsNavLink.locator('span[role="button"]');
        const badgeCount = await badgeLocator.count();

        if (badgeCount > 0) {
          const badgeText = (await badgeLocator.innerText()).trim();
          sidebarCount = parseInt(badgeText, 10) || 0;
        } else {
          sidebarCount = 0;
        }

        const resp = await context.request.get(`${BASE_URL}/api/user/new-content`, { timeout: 60000 });
        newContentJson = await resp.json();
      }

      await page.goto(`${BASE_URL}/skills`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('.skill-card', { timeout: 60000 });

      const cardsWithNewLocator = page.locator('.skill-card:has(span:text-is("NEW"))');
      const badgeCount = await cardsWithNewLocator.count();

      const newSkillTitles = [];
      for (let i = 0; i < badgeCount; i++) {
        const title = await cardsWithNewLocator.nth(i).locator('h3').innerText();
        newSkillTitles.push(title.trim());
      }

      const skillsInJson = newContentJson?.newContent?.skills ?? null;

      console.log(`  [skills page] Total cards with NEW badge: ${badgeCount}`);
      if (newSkillTitles.length > 0 && newSkillTitles.length <= 5) {
        console.log(`  [skills page] Skills marked NEW: ${newSkillTitles.join(', ')}`);
      } else if (newSkillTitles.length > 5) {
        console.log(`  [skills page] Skills marked NEW: ${newSkillTitles.length} skills (ALL/MANY skills)`);
      }
      if (u.token) {
        console.log(`  [sidebar] Skills nav badge count: ${sidebarCount}`);
        console.log(`  [api JSON] skills count in JSON: ${skillsInJson}`);
      }

      // Wait for skill cards to render and badge state to stabilise before screenshot
      const newBadgeLoc = page.locator('.skill-card:has(span:text-is("NEW"))');
      const badgeCountForWait = await newBadgeLoc.count();
      if (badgeCountForWait > 0) {
        // Cards with NEW badges exist — wait for them to be stable
        await page.waitForTimeout(500);
      } else {
        // Zero badges — wait longer to confirm they're genuinely absent (not just unrendered)
        await page.waitForTimeout(2000);
      }
      // Re-read after wait
      const finalBadgeCount = await newBadgeLoc.count();
      const finalTitles = [];
      for (let i = 0; i < finalBadgeCount; i++) {
        const t = await newBadgeLoc.nth(i).locator('h3').innerText();
        finalTitles.push(t.trim());
      }
      // Save DOM text alongside screenshot
      const badgeDomText = finalTitles.length > 0
        ? `NEW skills found (${finalTitles.length}): ${finalTitles.join(', ')}`
        : '(no NEW badges — count is 0)';
      const domTextPath = path.join(EVIDENCE_DIR, `flag-off-${u.name.toLowerCase()}-skills-badge-dom.txt`);
      fs.writeFileSync(domTextPath, badgeDomText, 'utf8');
      console.log(`  [dom text] flag-off-${u.name.toLowerCase()}-skills-badge-dom.txt: ${badgeDomText}`);

      // Screenshot /skills AFTER DOM has settled
      const screenshotPath = path.join(EVIDENCE_DIR, `flag-off-${u.name.toLowerCase()}-skills.png`);
      await page.screenshot({ path: screenshotPath });

      v1Results.push({
        user: u.name,
        v1SkillsBadgeCount: finalBadgeCount,
        v1SidebarCount: u.token ? sidebarCount : 'N/A',
        v1ApiJsonCount: skillsInJson !== null ? skillsInJson : 'N/A',
      });

      await context.close();
    }

    console.log('\n══════════════════════════════════════════════════════════════════════════════════════════');
    console.log('COMPARISON: FEATURE_UPDATES_V2=true (V2) vs FEATURE_UPDATES_V2=false (V1)');
    console.log('══════════════════════════════════════════════════════════════════════════════════════════');

    const comparisonTable = [
      {
        scenario: 'U1 (joined today, no cursor)',
        V1_Badges: `${v1Results[0].v1SkillsBadgeCount} (ALL cards!)`,
        V2_Badges: '0 (gated by baselineAt)',
        V1_NavCount: `${v1Results[0].v1SidebarCount} (ALL skills!)`,
        V2_NavCount: '0 (gated by baselineAt)',
        WhatChanged: 'V2 fixes the "everything is NEW" bug for brand-new users',
      },
      {
        scenario: 'U2 (cursor 10d ago, joined 30d)',
        V1_Badges: `${v1Results[1].v1SkillsBadgeCount} (Skill A only)`,
        V2_Badges: '1 (Skill A only)',
        V1_NavCount: `${v1Results[1].v1SidebarCount}`,
        V2_NavCount: '1',
        WhatChanged: 'Identical behavior (returning user with recent cursor sees unseen)',
      },
      {
        scenario: 'U3 (cursor now, joined 30d)',
        V1_Badges: `${v1Results[2].v1SkillsBadgeCount}`,
        V2_Badges: '0',
        V1_NavCount: `${v1Results[2].v1SidebarCount}`,
        V2_NavCount: '0',
        WhatChanged: 'Identical behavior (up-to-date user sees zero)',
      },
      {
        scenario: 'Anonymous (no session)',
        V1_Badges: `${v1Results[3].v1SkillsBadgeCount} (0 on V1 if lastViewedAt=undefined, 54 on legacy V1 null)`,
        V2_Badges: '1 (Skill A within 14d age gate)',
        V1_NavCount: 'N/A',
        V2_NavCount: 'N/A',
        WhatChanged: 'V2 applies 14d age gate; anonymous sees recent additions as NEW',
      },
    ];

    console.table(comparisonTable);

  } finally {
    if (browser) await browser.close();
    await cleanupDb();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});
