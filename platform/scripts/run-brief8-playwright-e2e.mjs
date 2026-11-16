/**
 * run-brief8-playwright-e2e.mjs (extended for all header and sidebar badges)
 *
 * Full Playwright E2E for Brief 8 Phase 2:
 * 1. Positive-path with all badges:
 *    - Skills: software_architect (Skill A, now-3d), security_principles (Skill B, now-20d)
 *    - Connectors: Connector A (now-3d), Connector B (now-20d)
 *    - Workflow Templates: Workflow A (now-3d), Workflow B (now-20d)
 *    - Users: U1 (today), U2 (30d ago, skills cursor 10d ago), U3 (30d ago, all cursors now), Anonymous
 *    - Assert header: Marketplace, Registry, Connectors
 *    - Assert sidebar: Workflows, Connectors, Skills, Marketplace
 *    - Assert /skills: NEW pills (U1: 0, U2: 1, U3: 0, Anonymous: 1)
 *    - Save DOM text of header, sidebar, and /skills
 *    - Save /api/user/new-content JSON for each user
 *    - Screenshot sidebar and skills page
 * 2. Dwell / cursor advancement & prefetch immunity (U2)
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
  console.log('[cleanup] Removing test fixtures and restoring skill dates…');
  await query(`DELETE FROM user_section_views WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-test-%@example.com')`);
  await query(`DELETE FROM "Session" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-test-%@example.com')`);
  await query(`DELETE FROM "Subscription" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'e2e-test-%@example.com')`);
  await query(`DELETE FROM "User" WHERE email LIKE 'e2e-test-%@example.com'`);
  await query(`DELETE FROM "Skill" WHERE "skillName" LIKE 'e2e-test-skill-%'`);
  await query(`DELETE FROM "Connector" WHERE slug LIKE 'e2e-test-%'`);
  await query(`DELETE FROM "WorkflowTemplate" WHERE id LIKE 'e2e-test-%'`);
  await query(`UPDATE "Skill" SET "firstPublishedAt" = $1, "createdAt" = $1 WHERE "skillName" IN ('software_architect', 'security_principles')`, [daysAgo(60)]);
  console.log('[cleanup] ✓ Done');
}

async function seedDb(now) {
  console.log('[seed] Seeding Skills, Connectors, Workflows, and Users U1/U2/U3…');

  // Ensure V2 columns exist (idempotent)
  await query(`ALTER TABLE "Skill" ADD COLUMN IF NOT EXISTS "firstPublishedAt" TIMESTAMP WITHOUT TIME ZONE`);
  await query(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "baselineAt" TIMESTAMP WITHOUT TIME ZONE`);

  // Age out all skills, connectors, workflows so they do not pollute the 14d window
  await query(`UPDATE "Skill" SET "firstPublishedAt" = $1, "createdAt" = $1`, [daysAgo(60)]);
  await query(`UPDATE "Connector" SET "createdAt" = $1 WHERE slug NOT LIKE 'e2e-test-%'`, [daysAgo(60)]);
  await query(`UPDATE "WorkflowTemplate" SET "createdAt" = $1 WHERE id NOT LIKE 'e2e-test-%'`, [daysAgo(60)]);

  // Skill A (now - 3d): software_architect
  await query(`
    UPDATE "Skill"
    SET "firstPublishedAt" = $1, "createdAt" = $1, "featureFlag" = true, "status" = 'stable'
    WHERE "skillName" = 'software_architect'
  `, [daysAgo(3)]);

  // Skill B (now - 20d): security_principles
  await query(`
    UPDATE "Skill"
    SET "firstPublishedAt" = $1, "createdAt" = $1, "featureFlag" = true, "status" = 'stable'
    WHERE "skillName" = 'security_principles'
  `, [daysAgo(20)]);

  // Connector A (3d ago)
  const connAId = cuid();
  await query(`
    INSERT INTO "Connector" (
      id, name, slug, description, category, "authType", status, "createdAt", "updatedAt"
    ) VALUES (
      $1, 'E2E Test Connector A', 'e2e-test-connector-a', 'Connector A seeded 3 days ago',
      'Developer Tools', 'api_key', 'active', $2, $2
    )
  `, [connAId, daysAgo(3)]);

  // Connector B (20d ago)
  const connBId = cuid();
  await query(`
    INSERT INTO "Connector" (
      id, name, slug, description, category, "authType", status, "createdAt", "updatedAt"
    ) VALUES (
      $1, 'E2E Test Connector B', 'e2e-test-connector-b', 'Connector B seeded 20 days ago',
      'Developer Tools', 'api_key', 'active', $2, $2
    )
  `, [connBId, daysAgo(20)]);

  // WorkflowTemplate A (3d ago)
  await query(`
    INSERT INTO "WorkflowTemplate" (
      id, name, description, emoji, "triggerType", skills, outcome, tier, featured, archived, "createdAt", "updatedAt"
    ) VALUES (
      'e2e-test-wf-a', 'E2E Test Workflow A', 'Workflow A seeded 3 days ago',
      '⚡', 'manual', '[]', 'Automated Test Chain', 'starter', false, false, $1, $1
    )
  `, [daysAgo(3)]);

  // WorkflowTemplate B (20d ago)
  await query(`
    INSERT INTO "WorkflowTemplate" (
      id, name, description, emoji, "triggerType", skills, outcome, tier, featured, archived, "createdAt", "updatedAt"
    ) VALUES (
      'e2e-test-wf-b', 'E2E Test Workflow B', 'Workflow B seeded 20 days ago',
      '⚡', 'manual', '[]', 'Automated Test Chain', 'starter', false, false, $1, $1
    )
  `, [daysAgo(20)]);

  const u1Id = cuid();
  const u2Id = cuid();
  const u3Id = cuid();

  const sessionTokenU1 = `e2e_session_u1_${Date.now()}`;
  const sessionTokenU2 = `e2e_session_u2_${Date.now()}`;
  const sessionTokenU3 = `e2e_session_u3_${Date.now()}`;

  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000);

  // U1: signed up today, baselineAt = now → 0 NEW across all sections
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-test-u1@example.com', 'Test User 1', 'user', 'active', $2, $2, $2)
  `, [u1Id, new Date(now)]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u1Id, new Date(now)]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU1, u1Id, expires]);

  // U2: signed up 30d ago, baselineAt = 30d ago, skills cursor = 10d ago
  // Sees: Skill A (3d), Connector A (3d), Workflow A (3d); Marketplace total = 3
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

  // U3: signed up 30d ago, baselineAt = 30d ago, all cursors = now → 0 NEW
  const u3CreatedAt = daysAgo(30);
  await query(`
    INSERT INTO "User" (id, email, name, role, "accountStatus", "createdAt", "updatedAt", "baselineAt")
    VALUES ($1, 'e2e-test-u3@example.com', 'Test User 3', 'user', 'active', $2, $2, $2)
  `, [u3Id, u3CreatedAt]);
  await query(`INSERT INTO "Subscription" (id, "userId", plan, status, "createdAt", "updatedAt") VALUES ($1, $2, 'free', 'active', $3, $3)`, [cuid(), u3Id, u3CreatedAt]);
  await query(`INSERT INTO "Session" (id, "sessionToken", "userId", expires) VALUES ($1, $2, $3, $4)`, [cuid(), sessionTokenU3, u3Id, expires]);
  for (const sec of ['skills', 'connectors', 'workflows', 'marketplace']) {
    await query(`
      INSERT INTO user_section_views (id, "userId", section, "lastViewedAt")
      VALUES ($1, $2, $3, $4)
    `, [cuid(), u3Id, sec, new Date(now)]);
  }

  console.log('[seed] ✓ Seeded: Skill A (software_architect, 3d), Skill B (security_principles, 20d), Conn A (3d), Conn B (20d), WF A (3d), WF B (20d), U1, U2, U3');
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
    console.log('PART 1: ALL BADGES (HEADER + SIDEBAR + SKILL CARDS + API JSON)');
    console.log('══════════════════════════════════════════════════════════════════');

    const users = [
      {
        name: 'U1',
        token: sessionTokenU1,
        ip: '127.0.0.11',
        expectedSkillsBadgeCount: 0,
        expectedNewSkillNames: [],
        expectedHeader: { marketplace: 0, registry: 0, connectors: 0 },
        expectedSidebar: { workflows: 0, connectors: 0, skills: 0, marketplace: 0 },
      },
      {
        name: 'U2',
        token: sessionTokenU2,
        ip: '127.0.0.12',
        expectedSkillsBadgeCount: 1,
        expectedNewSkillNames: ['Software Architect'],
        expectedHeader: { marketplace: 3, registry: 1, connectors: 1 },
        expectedSidebar: { workflows: 1, connectors: 1, skills: 1, marketplace: 3 },
      },
      {
        name: 'U3',
        token: sessionTokenU3,
        ip: '127.0.0.13',
        expectedSkillsBadgeCount: 0,
        expectedNewSkillNames: [],
        expectedHeader: { marketplace: 0, registry: 0, connectors: 0 },
        expectedSidebar: { workflows: 0, connectors: 0, skills: 0, marketplace: 0 },
      },
      {
        name: 'Anonymous',
        token: null,
        ip: '127.0.0.14',
        expectedSkillsBadgeCount: 1,
        expectedNewSkillNames: ['Software Architect'],
        expectedHeader: { marketplace: 0, registry: 0, connectors: 0 },
        expectedSidebar: null,
      },
    ];

    const results = [];

    for (const u of users) {
      console.log(`\n── Testing ${u.name} ──`);
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': u.ip },
      });
      if (u.token) {
        await context.addCookies(getAuthCookies(u.token));
      }

      const page = await context.newPage();
      page.setDefaultTimeout(60000);

      let actualHeader = { marketplace: 0, registry: 0, connectors: 0 };
      let actualSidebar = { workflows: 0, connectors: 0, skills: 0, marketplace: 0 };

      // Helper to read header badge count from DOM
      const readHeaderBadges = async () => {
        const getNavBadge = async (href) => {
          const loc = page.locator(`header nav a[href="${href}"] span[role="button"]`);
          const count = await loc.count();
          if (count === 0) return 0;
          const text = (await loc.first().innerText()).trim();
          return parseInt(text, 10) || 0;
        };
        return {
          marketplace: await getNavBadge('/marketplace'),
          registry: await getNavBadge('/skills'),
          connectors: await getNavBadge('/connectors'),
        };
      };

      // Helper to read sidebar badge count from DOM
      const readSidebarBadges = async () => {
        const getSideBadge = async (href) => {
          const loc = page.locator(`aside[aria-label="Dashboard navigation"] a[href="${href}"] span[role="button"]`);
          const count = await loc.count();
          if (count === 0) return 0;
          const text = (await loc.first().innerText()).trim();
          return parseInt(text, 10) || 0;
        };
        return {
          workflows: await getSideBadge('/dashboard/workflows'),
          connectors: await getSideBadge('/dashboard/connectors'),
          skills: await getSideBadge('/skills'),
          marketplace: await getSideBadge('/marketplace'),
        };
      };

      if (u.token) {
        // ── DASHBOARD & SIDEBAR (authenticated users) ──
        const newContentPromise = page.waitForResponse(
          (resp) => resp.url().includes('/api/user/new-content') && resp.status() === 200,
          { timeout: 30000 }
        ).catch(() => null);

        await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForSelector('aside[aria-label="Dashboard navigation"]', { timeout: 60000 });
        await newContentPromise;

        // Allow React state & SWR/TanStack updates-context to settle
        if (u.expectedSidebar.workflows > 0 || u.expectedSidebar.connectors > 0) {
          await page.locator('aside[aria-label="Dashboard navigation"] a[href="/skills"] span[role="button"]').waitFor({ state: 'visible', timeout: 10000 }).catch(() => null);
        } else {
          await page.waitForTimeout(1500);
        }

        actualHeader = await readHeaderBadges();
        actualSidebar = await readSidebarBadges();

        console.log(`  [header]  Marketplace=${actualHeader.marketplace} (exp ${u.expectedHeader.marketplace}), Registry=${actualHeader.registry} (exp ${u.expectedHeader.registry}), Connectors=${actualHeader.connectors} (exp ${u.expectedHeader.connectors})`);
        console.log(`  [sidebar] Workflows=${actualSidebar.workflows} (exp ${u.expectedSidebar.workflows}), Connectors=${actualSidebar.connectors} (exp ${u.expectedSidebar.connectors}), Skills=${actualSidebar.skills} (exp ${u.expectedSidebar.skills}), Marketplace=${actualSidebar.marketplace} (exp ${u.expectedSidebar.marketplace})`);

        // Save DOM text for Header
        const headerDomText = `Header Badges: Marketplace=${actualHeader.marketplace}, Registry=${actualHeader.registry}, Connectors=${actualHeader.connectors}`;
        saveText(`v2-${u.name.toLowerCase()}-header-badges.txt`, headerDomText);

        // Save DOM text for Sidebar
        const sidebarDomText = `Sidebar Badges: Workflows=${actualSidebar.workflows}, Connectors=${actualSidebar.connectors}, Skills=${actualSidebar.skills}, Marketplace=${actualSidebar.marketplace}`;
        saveText(`v2-${u.name.toLowerCase()}-sidebar-badge.txt`, sidebarDomText);

        // Screenshot sidebar
        const sidebarElement = page.locator('aside[aria-label="Dashboard navigation"]');
        const sidebarScreenshotPath = path.join(EVIDENCE_DIR, `v2-${u.name.toLowerCase()}-sidebar.png`);
        await sidebarElement.screenshot({ path: sidebarScreenshotPath });
        const sidebarHash = sha256(sidebarScreenshotPath);
        console.log(`  [screenshot] v2-${u.name.toLowerCase()}-sidebar.png  sha256=${sidebarHash}`);

        // Fetch & save /api/user/new-content JSON
        const response = await context.request.get(`${BASE_URL}/api/user/new-content`);
        const newContentJson = await response.json();
        const jsonPath = path.join(EVIDENCE_DIR, `v2-${u.name.toLowerCase()}-new-content.json`);
        fs.writeFileSync(jsonPath, JSON.stringify(newContentJson, null, 2));
        console.log(`  [api JSON] v2-${u.name.toLowerCase()}-new-content.json saved.`);

        // Verify API JSON counts match expected
        const nc = newContentJson?.newContent;
        if (nc) {
          if (nc.skills !== u.expectedSidebar.skills) throw new Error(`${u.name}: API skills count ${nc.skills} != expected ${u.expectedSidebar.skills}`);
          if (nc.connectors !== u.expectedSidebar.connectors) throw new Error(`${u.name}: API connectors count ${nc.connectors} != expected ${u.expectedSidebar.connectors}`);
          if (nc.workflows !== u.expectedSidebar.workflows) throw new Error(`${u.name}: API workflows count ${nc.workflows} != expected ${u.expectedSidebar.workflows}`);
          if (nc.marketplace?.total !== u.expectedHeader.marketplace) throw new Error(`${u.name}: API marketplace.total ${nc.marketplace?.total} != expected ${u.expectedHeader.marketplace}`);
        }
      } else {
        // Anonymous visitor header check
        await page.goto(`${BASE_URL}/skills`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(1500);
        actualHeader = await readHeaderBadges();
        const headerDomText = `Header Badges: Marketplace=${actualHeader.marketplace}, Registry=${actualHeader.registry}, Connectors=${actualHeader.connectors} (no badges rendered for anonymous)`;
        saveText(`v2-${u.name.toLowerCase()}-header-badges.txt`, headerDomText);
      }

      // ── SKILLS PAGE (Cards & NEW pills) ──
      await page.goto(`${BASE_URL}/skills`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('.skill-card', { timeout: 60000 });

      const newBadgeLocator = page.locator('.skill-card:has(span:text-is("NEW"))');

      if (u.expectedSkillsBadgeCount > 0) {
        await newBadgeLocator.first().waitFor({ state: 'attached', timeout: 10000 });
        await newBadgeLocator.first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
      } else {
        await page.waitForTimeout(2000);
      }

      const actualSkillsBadgeCount = await newBadgeLocator.count();
      const newSkillTitles = [];
      for (let i = 0; i < actualSkillsBadgeCount; i++) {
        const title = await newBadgeLocator.nth(i).locator('h3').innerText();
        newSkillTitles.push(title.trim());
      }

      console.log(`  [skills] NEW badge count=${actualSkillsBadgeCount} (expected=${u.expectedSkillsBadgeCount})`);
      if (newSkillTitles.length > 0) {
        console.log(`  [skills] NEW skills: ${newSkillTitles.join(', ')}`);
      }

      // Save skills DOM text
      const skillsDomText = newSkillTitles.length > 0
        ? `NEW skills found (${newSkillTitles.length}): ${newSkillTitles.join(', ')}`
        : '(no NEW badges)';
      saveText(`v2-${u.name.toLowerCase()}-skills-badge-dom.txt`, skillsDomText);

      // Screenshot /skills
      const skillsScreenshotPath = path.join(EVIDENCE_DIR, `v2-${u.name.toLowerCase()}-skills.png`);
      await page.screenshot({ path: skillsScreenshotPath, fullPage: false });
      const skillsHash = sha256(skillsScreenshotPath);
      console.log(`  [screenshot] v2-${u.name.toLowerCase()}-skills.png  sha256=${skillsHash}`);

      // Evaluate Pass/Fail
      const headerPass = actualHeader.marketplace === u.expectedHeader.marketplace &&
                         actualHeader.registry === u.expectedHeader.registry &&
                         actualHeader.connectors === u.expectedHeader.connectors;
      const sidebarPass = u.expectedSidebar === null || (
                         actualSidebar.workflows === u.expectedSidebar.workflows &&
                         actualSidebar.connectors === u.expectedSidebar.connectors &&
                         actualSidebar.skills === u.expectedSidebar.skills &&
                         actualSidebar.marketplace === u.expectedSidebar.marketplace);
      const skillsCardPass = actualSkillsBadgeCount === u.expectedSkillsBadgeCount &&
                             JSON.stringify(newSkillTitles) === JSON.stringify(u.expectedNewSkillNames);

      const pass = headerPass && sidebarPass && skillsCardPass;

      results.push({
        user: u.name,
        header: `${actualHeader.marketplace}/${actualHeader.registry}/${actualHeader.connectors}`,
        expHeader: `${u.expectedHeader.marketplace}/${u.expectedHeader.registry}/${u.expectedHeader.connectors}`,
        sidebar: u.expectedSidebar ? `${actualSidebar.workflows}/${actualSidebar.connectors}/${actualSidebar.skills}` : 'N/A',
        expSidebar: u.expectedSidebar ? `${u.expectedSidebar.workflows}/${u.expectedSidebar.connectors}/${u.expectedSidebar.skills}` : 'N/A',
        skillsPills: actualSkillsBadgeCount,
        expPills: u.expectedSkillsBadgeCount,
        pass: pass ? '✓ PASS' : '✗ FAIL',
      });

      if (!pass) {
        throw new Error(`${u.name} assertions FAILED: headerPass=${headerPass}, sidebarPass=${sidebarPass}, skillsCardPass=${skillsCardPass}`);
      }
      console.log(`  ✓ ${u.name} PASS`);

      await context.close();
    }

    console.log('\n══════════════════════════════════════════════════════════════════');
    console.log('PART 2: DWELL / CURSOR ADVANCEMENT & PREFETCH IMMUNITY (U2)');
    console.log('══════════════════════════════════════════════════════════════════');

    {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '127.0.0.22' },
      });
      await context.addCookies(getAuthCookies(sessionTokenU2));
      const page = await context.newPage();
      page.setDefaultTimeout(60000);

      const postRequests = [];
      page.on('request', (req) => {
        if (req.url().includes('/api/')) console.log('  [req]', req.method(), req.url());
        if (req.url().includes('/api/user/section-views') && req.method() === 'POST') {
          postRequests.push({ url: req.url(), postData: req.postData() });
        }
      });
      page.on('response', (resp) => {
        if (resp.url().includes('/api/')) console.log('  [resp]', resp.status(), resp.url());
      });
      page.on('console', (msg) => console.log('  [console]', msg.type(), msg.text()));

      console.log('Navigating to /skills as U2 (cursor reset to 10d ago for dwell test)...');
      await query(`UPDATE user_section_views SET "lastViewedAt" = $1 WHERE "userId" = (SELECT id FROM "User" WHERE email = 'e2e-test-u2@example.com') AND section = 'skills'`, [daysAgo(10)]);

      const postPromise = page.waitForRequest(
        (req) => req.url().includes('/api/user/section-views') && req.method() === 'POST',
        { timeout: 15000 }
      );

      const startTime = Date.now();
      await page.goto(`${BASE_URL}/skills`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('.skill-card', { timeout: 60000 });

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
      const sidebarSkillsBadgeCount = await page.locator('aside[aria-label="Dashboard navigation"] a[href="/skills"] span[role="button"]').count();
      console.log(`Sidebar skills badge element count after dwell: ${sidebarSkillsBadgeCount} (expect 0)`);
      if (sidebarSkillsBadgeCount !== 0) {
        throw new Error(`Expected 0 sidebar skills badge after dwell, got ${sidebarSkillsBadgeCount}`);
      }
      console.log('✓ Sidebar skills badge = 0 after dwell + reload');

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
    console.log('SUMMARY TABLE — ALL EXTENDED BADGE ASSERTIONS PASSED ✓');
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
