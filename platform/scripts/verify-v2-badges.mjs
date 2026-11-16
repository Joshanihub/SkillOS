/**
 * Verification script for Brief 8 Phase 2 Steps (b), (c), (d):
 * Verifies that with FEATURE_UPDATES_V2=true:
 *   (a) Anonymous visitor on /skills sees 0 NEW badges (was 54 before)
 *   (b) Brand new account on /skills sees 0 NEW badges (was 54 before)
 *   (c) Existing account with cursor on /skills sees 0 NEW badges
 *   (d) /marketplace loads and shows 0 unearned NEW badges
 *
 * Takes screenshots and saves artifact evidence.
 */

import { PrismaClient } from "@prisma/client";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const LOCAL_DATABASE_URL = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev";
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

const prisma = new PrismaClient({ datasources: { db: { url: LOCAL_DATABASE_URL } } });
const RUN_ID = Date.now().toString(36);

mkdirSync("evidence/raw", { recursive: true });

async function main() {
  console.log(`=== Brief 8 Phase 2: Verification of V2 Badge Logic ===`);
  console.log(`Target: ${BASE_URL}/skills`);
  console.log(`Run ID: ${RUN_ID}\n`);

  const SESSION_BRAND_NEW = `v2-new-${RUN_ID}`;
  const SESSION_WITH_CURSOR = `v2-cur-${RUN_ID}`;

  let newUser = null;
  let cursorUser = null;

  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Create brand-new user (baselineAt = now)
    newUser = await prisma.user.create({
      data: {
        email: `v2-brandnew-${RUN_ID}@test.example`,
        name: `V2 Brand New User (${RUN_ID})`,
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
    console.log(`[Setup] Created brand-new user: ${newUser.email}`);

    // 2. Create existing user with cursor
    cursorUser = await prisma.user.create({
      data: {
        email: `v2-cursor-${RUN_ID}@test.example`,
        name: `V2 Cursor User (${RUN_ID})`,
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
            lastViewedAt: new Date(),
          },
        },
      },
    });
    console.log(`[Setup] Created cursor user: ${cursorUser.email}\n`);

    // --- Scenario A: Anonymous Visitor ---
    console.log(`[Test A] Anonymous visitor loading /skills...`);
    const anonContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const anonPage = await anonContext.newPage();
    await anonPage.goto(`${BASE_URL}/skills`, { waitUntil: "networkidle" });
    await anonPage.waitForSelector(".skill-card", { timeout: 15000 });

    const totalCardsAnon = await anonPage.locator(".skill-card").count();
    // Count NEW badges inside skill cards
    const newBadgesAnon = await anonPage.locator(".skill-card :text('NEW')").count();
    console.log(`  Total cards: ${totalCardsAnon}`);
    console.log(`  Cards showing NEW badge: ${newBadgesAnon}`);
    await anonPage.screenshot({ path: "evidence/raw/v2-anonymous-skills.png", fullPage: false });
    console.log(`  Saved screenshot: evidence/raw/v2-anonymous-skills.png`);

    // --- Scenario B: Brand New Account ---
    console.log(`\n[Test B] Brand-new user loading /skills...`);
    const newContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      storageState: {
        cookies: [
          {
            name: "authjs.session-token",
            value: SESSION_BRAND_NEW,
            domain: "localhost",
            path: "/",
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [],
      },
    });
    const newPage = await newContext.newPage();
    await newPage.goto(`${BASE_URL}/skills`, { waitUntil: "networkidle" });
    await newPage.waitForSelector(".skill-card", { timeout: 15000 });

    const totalCardsNew = await newPage.locator(".skill-card").count();
    const newBadgesNew = await newPage.locator(".skill-card :text('NEW')").count();
    console.log(`  Total cards: ${totalCardsNew}`);
    console.log(`  Cards showing NEW badge: ${newBadgesNew}`);
    await newPage.screenshot({ path: "evidence/raw/v2-brand-new-account-skills.png", fullPage: false });
    console.log(`  Saved screenshot: evidence/raw/v2-brand-new-account-skills.png`);

    // --- Scenario C: Existing Account with Cursor ---
    console.log(`\n[Test C] User with recent cursor loading /skills...`);
    const cursorContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      storageState: {
        cookies: [
          {
            name: "authjs.session-token",
            value: SESSION_WITH_CURSOR,
            domain: "localhost",
            path: "/",
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [],
      },
    });
    const cursorPage = await cursorContext.newPage();
    await cursorPage.goto(`${BASE_URL}/skills`, { waitUntil: "networkidle" });
    await cursorPage.waitForSelector(".skill-card", { timeout: 15000 });

    const totalCardsCursor = await cursorPage.locator(".skill-card").count();
    const newBadgesCursor = await cursorPage.locator(".skill-card :text('NEW')").count();
    console.log(`  Total cards: ${totalCardsCursor}`);
    console.log(`  Cards showing NEW badge: ${newBadgesCursor}`);
    await cursorPage.screenshot({ path: "evidence/raw/v2-existing-account-skills.png", fullPage: false });
    console.log(`  Saved screenshot: evidence/raw/v2-existing-account-skills.png`);

    // --- Scenario D: Marketplace ---
    console.log(`\n[Test D] Anonymous visitor loading /marketplace...`);
    const marketPage = await anonContext.newPage();
    await marketPage.goto(`${BASE_URL}/marketplace`, { waitUntil: "networkidle" });
    await marketPage.waitForSelector("a[id^='marketplace-skill-']", { timeout: 15000 });

    const totalMarketCards = await marketPage.locator("a[id^='marketplace-skill-']").count();
    const newBadgesMarket = await marketPage.locator("a[id^='marketplace-skill-'] :text('NEW')").count();
    console.log(`  Total marketplace cards: ${totalMarketCards}`);
    console.log(`  Cards showing NEW badge: ${newBadgesMarket}`);
    await marketPage.screenshot({ path: "evidence/raw/v2-marketplace.png", fullPage: false });
    console.log(`  Saved screenshot: evidence/raw/v2-marketplace.png`);

    console.log(`\n=== Verification Results Summary ===`);
    console.log(`Scenario A (Anonymous): ${newBadgesAnon}/${totalCardsAnon} NEW badges (Expected: 0)`);
    console.log(`Scenario B (Brand New): ${newBadgesNew}/${totalCardsNew} NEW badges (Expected: 0)`);
    console.log(`Scenario C (With Cursor): ${newBadgesCursor}/${totalCardsCursor} NEW badges (Expected: 0)`);
    console.log(`Scenario D (Marketplace): ${newBadgesMarket}/${totalMarketCards} NEW badges (Expected: 0)`);

    const passed = newBadgesAnon === 0 && newBadgesNew === 0 && newBadgesCursor === 0 && newBadgesMarket === 0;
    console.log(`\nV2 BADGE LOGIC VERIFICATION: ${passed ? "PASSED" : "FAILED"}`);

  } finally {
    await browser.close();
    // Cleanup test users
    if (newUser) {
      await prisma.user.delete({ where: { id: newUser.id } }).catch(() => {});
    }
    if (cursorUser) {
      await prisma.user.delete({ where: { id: cursorUser.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});

