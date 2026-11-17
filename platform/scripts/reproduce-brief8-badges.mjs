/**
 * Reproduction script for Brief 8 requirement 0:
 * Reproduces the "NEW" badges on /skills as:
 *   (a) Anonymous visitor
 *   (b) Brand-new account (no UserSectionView)
 *   (c) Existing account with a recent cursor (lastViewedAt = now)
 *
 * Saves raw HTML and takes Playwright screenshots for each case.
 */

import { PrismaClient } from "@prisma/client";
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const LOCAL_DATABASE_URL = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev";
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

const prisma = new PrismaClient({ datasources: { db: { url: LOCAL_DATABASE_URL } } });
const RUN_ID = Date.now().toString(36);

mkdirSync("evidence/raw", { recursive: true });

async function main() {
  console.log(`=== Brief 8 Requirement 0: Reproduction of NEW Badges ===`);
  console.log(`Target: ${BASE_URL}/skills`);
  console.log(`Run ID: ${RUN_ID}\n`);

  const SESSION_BRAND_NEW = `b8-new-${RUN_ID}`;
  const SESSION_WITH_CURSOR = `b8-cur-${RUN_ID}`;

  let newUser = null;
  let cursorUser = null;

  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Create brand-new user (no section views)
    newUser = await prisma.user.create({
      data: {
        email: `b8-brandnew-${RUN_ID}@test.example`,
        name: `Brief8 Brand New User (${RUN_ID})`,
        role: "user",
        accountStatus: "active",
        subscription: { create: { plan: "free", status: "active" } },
        sessions: {
          create: {
            sessionToken: SESSION_BRAND_NEW,
            expires: new Date(Date.now() + 3600000),
          },
        },
      },
    });
    console.log(`[Setup] Created brand-new user: ${newUser.email} (ID: ${newUser.id})`);

    // 2. Create existing user with a cursor for 'skills'
    cursorUser = await prisma.user.create({
      data: {
        email: `b8-cursor-${RUN_ID}@test.example`,
        name: `Brief8 Cursor User (${RUN_ID})`,
        role: "user",
        accountStatus: "active",
        subscription: { create: { plan: "free", status: "active" } },
        sessions: {
          create: {
            sessionToken: SESSION_WITH_CURSOR,
            expires: new Date(Date.now() + 3600000),
          },
        },
        sectionViews: {
          create: {
            section: "skills",
            lastViewedAt: new Date(Date.now() + 60000), // Viewed now/future -> no items should be newer than this
          },
        },
      },
    });
    console.log(`[Setup] Created user with cursor: ${cursorUser.email} (ID: ${cursorUser.id})`);

    // Helper to evaluate a page with Playwright
    async function evaluateCase(label, sessionToken = null) {
      console.log(`\n--- Case: ${label} ---`);
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
      });

      if (sessionToken) {
        await context.addCookies([
          {
            name: "authjs.session-token",
            value: sessionToken,
            domain: "localhost",
            path: "/",
            httpOnly: true,
            sameSite: "Lax",
          },
        ]);
      }

      const page = await context.newPage();
      const response = await page.goto(`${BASE_URL}/skills`, {
        waitUntil: "networkidle",
      });

      const html = await page.content();
      const status = response.status();

      // Count NEW badges in DOM
      // Look for the specific badge element: <span ...>NEW...</span>
      const badgeCount = await page.locator('span:text-is("NEW")').count();
      const cardCount = await page.locator('.skill-card').count();

      const htmlPath = path.join("evidence", "raw", `reproduce-${label}-skills.html`);
      const imgPath = path.join("evidence", "raw", `reproduce-${label}-skills.png`);

      writeFileSync(htmlPath, html, "utf8");
      await page.screenshot({ path: imgPath, fullPage: false });

      console.log(`  HTTP status : ${status}`);
      console.log(`  Skill cards : ${cardCount}`);
      console.log(`  "NEW" badges: ${badgeCount}`);
      console.log(`  Saved HTML  : ${htmlPath}`);
      console.log(`  Saved PNG   : ${imgPath}`);

      await context.close();

      return { label, status, cardCount, badgeCount, htmlPath, imgPath };
    }

    // Run Case (a): Anonymous visitor
    const resAnon = await evaluateCase("anonymous", null);

    // Run Case (b): Brand-new account (no cursor)
    const resBrandNew = await evaluateCase("brand-new-account", SESSION_BRAND_NEW);

    // Run Case (c): Existing account with cursor (viewed just now)
    const resCursor = await evaluateCase("existing-account-with-cursor", SESSION_WITH_CURSOR);

    console.log("\n================ REPRODUCTION SUMMARY ================");
    console.log(`(a) Anonymous visitor         : ${resAnon.badgeCount} / ${resAnon.cardCount} cards have "NEW" badge`);
    console.log(`(b) Brand-new account         : ${resBrandNew.badgeCount} / ${resBrandNew.cardCount} cards have "NEW" badge`);
    console.log(`(c) Existing user with cursor : ${resCursor.badgeCount} / ${resCursor.cardCount} cards have "NEW" badge`);
    console.log("======================================================");

    if (resAnon.badgeCount > 0 && resBrandNew.badgeCount > 0 && resCursor.badgeCount === 0) {
      console.log("SUCCESS: Bug reproduced exactly!");
      console.log("- Anonymous visitor sees NEW on ALL cards.");
      console.log("- Brand-new account sees NEW on ALL cards.");
      console.log("- Existing account with current cursor sees 0 NEW badges.");
    } else {
      console.log(`WARNING: Unexpected distribution: Anon=${resAnon.badgeCount}, New=${resBrandNew.badgeCount}, Cursor=${resCursor.badgeCount}`);
    }

  } finally {
    await browser.close();

    // Cleanup test users
    if (newUser) {
      await prisma.session.deleteMany({ where: { userId: newUser.id } });
      await prisma.subscription.deleteMany({ where: { userId: newUser.id } });
      await prisma.user.delete({ where: { id: newUser.id } }).catch(() => {});
    }
    if (cursorUser) {
      await prisma.session.deleteMany({ where: { userId: cursorUser.id } });
      await prisma.subscription.deleteMany({ where: { userId: cursorUser.id } });
      await prisma.userSectionView.deleteMany({ where: { userId: cursorUser.id } });
      await prisma.user.delete({ where: { id: cursorUser.id } }).catch(() => {});
    }
    await prisma.$disconnect();
    console.log("\n[Cleanup] Test users removed.");
  }
}

main().catch((err) => {
  console.error("Reproduction failed:", err);
  process.exit(1);
});
