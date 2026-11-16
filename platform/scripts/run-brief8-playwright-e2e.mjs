/**
 * run-brief8-playwright-e2e.mjs  (v2 — retake with DOM text assertions)
 *
 * Full Playwright E2E for Brief 8 Phase 2 (Tasks 1 & 2):
 * 1. Positive-path: Skill A (now-3d), Skill B (now-20d); U1/U2/U3/Anonymous
 * 2. Dwell/cursor advancement (U2)
 *
 * FIX vs prior run:
 * - For sidebar screenshots: wait until badge DOM matches expectation, THEN screenshot.
 *   Save badge innerText to v2-{user}-sidebar-badge.txt alongside PNG.
 * - For skills screenshots: when expectedSkillsBadgeCount > 0, wait for the
 *   .skill-card:has(span:text-is("NEW")) locator to exist. THEN screenshot.
 *   Save skill names to v2-{user}-skills-badge-dom.txt alongside PNG.
 *
 * Requires FEATURE_UPDATES_V2=true on the dev server.
 */

import { chromium } from 'playwright';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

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
  return 'e2e_' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
}

function sha256(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function saveText(relName, text) {
  const p = path.join(EVIDENCE_DIR, relName);
  fs.writeFileSync(p, text, 'utf8');
  const hash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  console.log(`  [saved] ${relName}  sha256=${hash}`);
  return { path: p, hash };
}

async function cleanupDb() {
  console.log('[cleanup] Removing test data from local DB…');
  await query(`DELETE FROM user_section_views WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-test-%@example.com')`);
  await query(`DELETE FROM "Session" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-test-%@example.com')`);
  await query(`DELETE FROM "Subscription" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-test-%@example.com')`);
  await query(`DELETE FROM "User" WHERE email LIKE 'e2e-test-%@example.com'`);
  await query(`DELETE FROM "Skill" WHERE "skillName" LIKE 'e2e-test-skill-%'`);
  console.log('[cleanup] ✓ Done');
}

async function seedDb(now) {
  console.log('[seed] Seeding Skill A, Skill B, U1, U2, U3 into local DB…');

  // Ensure V2 columns exist (idempotent)
  await query(`ALTER TABLE "Skill" ADD COLUMN IF NOT EXISTS "firstPublishedAt" TIMESTAMP WITHOUT TIME ZONE`);
  await query(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "baselineAt" TIMESTAMP WITHOUT TIME ZONE`);

  const skillAId = cuid();
  const skillBId = cuid();
  const skillAPublished = daysAgo(3);
  const skillBPublished = daysAgo(20);

  // Skill A (now - 3d) — should appear as NEW for users with cursor before 3d ago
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

  // Skill B (now - 20d) — older than 14d age gate so NOT shown as NEW to anonymous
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

  const sessionTokenU1 = `e2e_session_u1_${Date.now()}`;
  const sessionTokenU2 = `e2e_session_u2_${Date.now()}`;
  const sessionTokenU3 = `e2e_session_u3_${Date.now()}`;

  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000);

  // U1: signed up today, baselineAt = now → should see 0 NEW (baseline suppresses everything)
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-test-u1@example.com', 'Test User 1', 'user', 'active', $2, $2, $2)
  `, [u1Id, new Date(now)]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u1Id, new Date(now)]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU1, u1Id, expires]);

  // U2: signed up 30d ago, baselineAt = 30d ago, skills cursor = 10d ago → sees Skill A (3d) as NEW
  const u2CreatedAt = daysAgo(30);
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-test-u2@example.com', 'Test User 2', 'user', 'active', $2, $2, $2)
  `, [u2Id, u2CreatedAt]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u2Id, u2CreatedAt]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU2, u2Id, expires]);
  await query(`
    INSERT INTO user_section_views (id, "userId", section, "lastViewedAt")
    VALUES ($1, $2, 'skills', $3)
  `, [cuid(), u2Id, daysAgo(10)]);

  // U3: signed up 30d ago, baselineAt = 30d ago, skills cursor = now → 0 NEW
  const u3CreatedAt = daysAgo(30);
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-test-u3@example.com', 'Test User 3', 'user', 'active', $2, $2, $2)
  `, [u3Id, u3CreatedAt]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u3Id, u3CreatedAt]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU3, u3Id, expires]);
  await query(`
    INSERT INTO user_section_views (id, "userId", section, "lastViewedAt")
    VALUES ($1, $2, 'skills', $3)
  `, [cuid(), u3Id, new Date(now)]);

  console.log('[seed] ✓ Seeded: Skill A (3d), Skill B (20d), U1 (today), U2 (cursor 10d), U3 (cursor now)');
  return { u1Id, u2Id, u3Id, sessionTokenU1, sessionTokenU2, sessionTokenU3 };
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

    console.log('\n══════════════════════════════════════════════════════════════════');
    console.log('PART 1: SKILL CARD BADGES + DASHBOARD SIDEBAR COUNTS');
    console.log('══════════════════════════════════════════════════════════════════');

    const users = [
      { name: 'U1', token: sessionTokenU1, expectedSkillsBadgeCount: 0, expectedNewSkillNames: [], expectedSidebarCount: 0 },
      { name: 'U2', token: sessionTokenU2, expectedSkillsBadgeCount: 1, expectedNewSkillNames: ['Skill A (Recent)'], expectedSidebarCount: 1 },
      { name: 'U3', token: sessionTokenU3, expectedSkillsBadgeCount: 0, expectedNewSkillNames: [], expectedSidebarCount: 0 },
      { name: 'Anonymous', token: null, expectedSkillsBadgeCount: 1, expectedNewSkillNames: ['Skill A (Recent)'], expectedSidebarCount: null },
    ];

    const results = [];

    for (const u of users) {
      console.log(`\n── Testing ${u.name} ──`);
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      if (u.token) {
        await context.addCookies(getAuthCookies(u.token));
      }

      const page = await context.newPage();
      page.setDefaultTimeout(60000);

      // ── SIDEBAR (authenticated users only) ──
      let actualSidebarCount = 0;
      if (u.token) {
        const newContentPromise = page.waitForResponse(
          (resp) => resp.url().includes('/api/user/new-content') && resp.status() === 200,
          { timeout: 30000 }
        ).catch(() => null);

        await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForSelector('aside[aria-label="Dashboard navigation"]', { timeout: 60000 });
        await newContentPromise;

        // Wait for the specific sidebar state we expect
        const badgeLocator = page.locator('aside[aria-label="Dashboard navigation"] a[href="/skills"] span[role="button"]');
        if (u.expectedSidebarCount > 0) {
          // Wait for the badge to appear with the expected text
          await badgeLocator.waitFor({ state: 'visible', timeout: 10000 });
          const badgeText = (await badgeLocator.innerText()).trim();
          actualSidebarCount = parseInt(badgeText, 10) || 0;
          console.log(`  [sidebar] Badge visible: "${badgeText}" → parsed count=${actualSidebarCount}`);
        } else {
          // Wait for badge to be absent (or count 0)
          await page.waitForTimeout(1500); // give React time to settle
          const count = await badgeLocator.count();
          actualSidebarCount = count > 0 ? parseInt((await badgeLocator.innerText()).trim(), 10) || 0 : 0;
          console.log(`  [sidebar] Badge element count=${count} → actualSidebarCount=${actualSidebarCount}`);
        }

        // Save DOM badge text
        const badgeDomText = actualSidebarCount > 0
          ? `${actualSidebarCount}`
          : '(no badge — count is 0)';
        saveText(`v2-${u.name.toLowerCase()}-sidebar-badge.txt`, badgeDomText);

        // Screenshot sidebar AFTER DOM has settled
        const sidebarElement = page.locator('aside[aria-label="Dashboard navigation"]');
        const sidebarScreenshotPath = path.join(EVIDENCE_DIR, `v2-${u.name.toLowerCase()}-sidebar.png`);
        await sidebarElement.screenshot({ path: sidebarScreenshotPath });
        const sidebarHash = sha256(sidebarScreenshotPath);
        console.log(`  [screenshot] v2-${u.name.toLowerCase()}-sidebar.png  sha256=${sidebarHash}`);

        // (c) GET /api/user/new-content and save JSON
        const response = await context.request.get(`${BASE_URL}/api/user/new-content`);
        const newContentJson = await response.json();
        const jsonPath = path.join(EVIDENCE_DIR, `v2-${u.name.toLowerCase()}-new-content.json`);
        fs.writeFileSync(jsonPath, JSON.stringify(newContentJson, null, 2));
        const skillsCountInJson = newContentJson?.newContent?.skills ?? 0;
        console.log(`  [api JSON] v2-${u.name.toLowerCase()}-new-content.json  skills=${skillsCountInJson}`);

        if (skillsCountInJson !== u.expectedSidebarCount) {
          throw new Error(`${u.name}: /api/user/new-content returned skills=${skillsCountInJson}, expected ${u.expectedSidebarCount}`);
        }
      }

      // ── SKILLS PAGE ──
      await page.goto(`${BASE_URL}/skills`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('.skill-card', { timeout: 60000 });

      const newBadgeLocator = page.locator('.skill-card:has(span:text-is("NEW"))');

      // Wait for expected badge state to be stable
      if (u.expectedSkillsBadgeCount > 0) {
        // Wait for at least one NEW badge to appear
        await newBadgeLocator.first().waitFor({ state: 'attached', timeout: 10000 });
        // Then wait until count stabilises
        await page.waitForFunction(
          (expected) => document.querySelectorAll('.skill-card').length > 0,
          u.expectedSkillsBadgeCount,
          { timeout: 10000 }
        );
        await page.waitForTimeout(500); // let any animations finish
      } else {
        // Wait for cards to load, then confirm zero badges
        await page.waitForTimeout(2000);
      }

      const actualBadgeCount = await newBadgeLocator.count();
      const newSkillTitles = [];
      for (let i = 0; i < actualBadgeCount; i++) {
        const title = await newBadgeLocator.nth(i).locator('h3').innerText();
        newSkillTitles.push(title.trim());
      }

      console.log(`  [skills] NEW badge count=${actualBadgeCount} (expected=${u.expectedSkillsBadgeCount})`);
      if (newSkillTitles.length > 0) {
        console.log(`  [skills] NEW skills: ${newSkillTitles.join(', ')}`);
      }

      // Save skills DOM text
      const skillsDomText = newSkillTitles.length > 0
        ? `NEW skills found (${newSkillTitles.length}): ${newSkillTitles.join(', ')}`
        : '(no NEW badges)';
      saveText(`v2-${u.name.toLowerCase()}-skills-badge-dom.txt`, skillsDomText);

      // Screenshot /skills AFTER DOM has settled
      const skillsScreenshotPath = path.join(EVIDENCE_DIR, `v2-${u.name.toLowerCase()}-skills.png`);
      await page.screenshot({ path: skillsScreenshotPath, fullPage: false });
      const skillsHash = sha256(skillsScreenshotPath);
      console.log(`  [screenshot] v2-${u.name.toLowerCase()}-skills.png  sha256=${skillsHash}`);

      // Assertions
      const badgeCountPass = actualBadgeCount === u.expectedSkillsBadgeCount;
      const titlesPass = JSON.stringify(newSkillTitles) === JSON.stringify(u.expectedNewSkillNames);
      const sidebarPass = u.expectedSidebarCount === null || actualSidebarCount === u.expectedSidebarCount;

      const userPass = badgeCountPass && titlesPass && sidebarPass;
      results.push({
        user: u.name,
        actualBadgeCount,
        expectedBadgeCount: u.expectedSkillsBadgeCount,
        newSkillTitles: newSkillTitles.join(', ') || '—',
        actualSidebarCount,
        expectedSidebarCount: u.expectedSidebarCount ?? 'N/A',
        pass: userPass ? '✓ PASS' : '✗ FAIL',
      });

      if (!userPass) {
        throw new Error(`${u.name} assertions FAILED: badges=${actualBadgeCount}/${u.expectedSkillsBadgeCount}, sidebar=${actualSidebarCount}/${u.expectedSidebarCount}, skills=[${newSkillTitles}] expected=[${u.expectedNewSkillNames}]`);
      }
      console.log(`  ✓ ${u.name} PASS`);

      await context.close();
    }

    console.log('\n══════════════════════════════════════════════════════════════════');
    console.log('PART 2: DWELL / CURSOR ADVANCEMENT & PREFETCH IMMUNITY (U2)');
    console.log('══════════════════════════════════════════════════════════════════');

    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await context.addCookies(getAuthCookies(sessionTokenU2));
      const page = await context.newPage();
      page.setDefaultTimeout(60000);

      const postRequests = [];
      page.on('request', (req) => {
        if (req.url().includes('/api/user/section-views') && req.method() === 'POST') {
          postRequests.push({ url: req.url(), postData: req.postData() });
        }
      });

      console.log('Navigating to /skills as U2 (cursor reset to 10d ago for this sub-test)...');
      // Reset U2 cursor back to 10d ago (dwell test needs to start with 1 badge)
      await query(`UPDATE user_section_views SET "lastViewedAt" = $1 WHERE "userId" = (SELECT id FROM "User" WHERE email = 'e2e-test-u2@example.com') AND section = 'skills'`, [daysAgo(10)]);

      const postPromise = page.waitForRequest(
        (req) => req.url().includes('/api/user/section-views') && req.method() === 'POST',
        { timeout: 15000 }
      );

      const startTime = Date.now();
      await page.goto(`${BASE_URL}/skills`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('.skill-card', { timeout: 60000 });

      // Wait for 1 NEW badge (to confirm state before dwell)
      const newBadgeBefore = await page.locator('.skill-card:has(span:text-is("NEW"))').count();
      console.log(`NEW badges before dwell: ${newBadgeBefore} (expect 1)`);

      const postReq = await postPromise;
      const dwellMs = Date.now() - startTime;
      console.log(`POST /api/user/section-views fired after ${dwellMs}ms`);

      await page.waitForTimeout(1000);
      console.log(`POST requests captured: ${postRequests.length}`);

      if (postRequests.length !== 1) {
        throw new Error(`Expected exactly 1 POST /api/user/section-views, got ${postRequests.length}`);
      }
      const postBody = JSON.parse(postRequests[0].postData);
      if (postBody.section !== 'skills') {
        throw new Error(`Expected section='skills', got '${postBody.section}'`);
      }
      console.log('✓ Exactly 1 POST fired with section="skills"');

      // Reload and assert 0 NEW badges
      console.log('Reloading /skills after dwell...');
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('.skill-card', { timeout: 60000 });
      await page.waitForTimeout(1000);
      const reloadedNewCards = await page.locator('.skill-card:has(span:text-is("NEW"))').count();
      console.log(`NEW badges after reload: ${reloadedNewCards} (expect 0)`);
      if (reloadedNewCards !== 0) {
        throw new Error(`Expected 0 NEW badges after reload, got ${reloadedNewCards}`);
      }
      console.log('✓ 0 NEW badges after dwell + reload');

      // Navigate to /dashboard and check sidebar
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('aside[aria-label="Dashboard navigation"]', { timeout: 60000 });
      await page.waitForTimeout(1500);
      const sidebarBadgeCount = await page.locator('aside[aria-label="Dashboard navigation"] a[href="/skills"] span[role="button"]').count();
      console.log(`Sidebar badge element count after dwell: ${sidebarBadgeCount} (expect 0)`);
      if (sidebarBadgeCount !== 0) {
        throw new Error(`Expected 0 sidebar badge after dwell, got ${sidebarBadgeCount}`);
      }
      console.log('✓ Sidebar badge = 0 after dwell + reload');

      // Hover nav link — no POST should fire
      console.log('Hovering marketplace nav link (prefetch immunity test)...');
      const prefetchBefore = postRequests.length;
      await page.locator('aside[aria-label="Dashboard navigation"] a[href="/marketplace"]').hover();
      await page.waitForTimeout(1500);
      const prefetchAfter = postRequests.length;
      if (prefetchAfter !== prefetchBefore) {
        throw new Error(`Prefetch hover fired ${prefetchAfter - prefetchBefore} unexpected POST(s)`);
      }
      console.log('✓ Hover/prefetch did NOT fire any section-views POST');

      await context.close();
    }

    console.log('\n══════════════════════════════════════════════════════════════════');
    console.log('SUMMARY TABLE — ALL TESTS PASSED ✓');
    console.log('══════════════════════════════════════════════════════════════════');
    console.table(results);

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
