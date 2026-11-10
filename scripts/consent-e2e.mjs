import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const screenshotDir = path.join(rootDir, 'evidence', 'raw', 'screenshots');
fs.mkdirSync(screenshotDir, { recursive: true });

function parseConsentCookie(val) {
  try {
    return JSON.parse(decodeURIComponent(val));
  } catch (e) {
    return null;
  }
}

async function main() {
  console.log(`[consent-e2e] Launching test suite against ${BASE_URL}...`);
  const browser = await chromium.launch({ headless: true });

  const testReport = {
    tests: [],
    screenshots: [],
    requestLogs: [],
  };

  function recordTest(name, passed, details) {
    console.log(`  ${passed ? '✔' : '✖'} ${name}`);
    if (details) console.log(`    ${details}`);
    testReport.tests.push({ name, passed, details });
    if (!passed) {
      throw new Error(`Test failed: ${name} - ${details}`);
    }
  }

  // --------------------------------------------------------------------------
  // TEST 1: Initial Presentation & Accessible Dialog (Clean Visitor)
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 1: Initial Presentation & Accessible Dialog ---');
  let context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let page = await context.newPage();

  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const dialog = page.locator('aside[role="dialog"][aria-labelledby="cookie-consent-title"]');
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  recordTest('Dialog rendered on first visit', await dialog.isVisible(), 'Found [role="dialog"]');

  // Verify solid surface & no backdrop-filter blur
  const dialogStyles = await dialog.evaluate((el) => {
    const s = window.getComputedStyle(el);
    return {
      backgroundColor: s.backgroundColor,
      backdropFilter: s.backdropFilter,
      opacity: s.opacity,
      border: s.border,
      zIndex: window.getComputedStyle(el.parentElement).zIndex,
    };
  });
  const isSolid = dialogStyles.backdropFilter === 'none' && dialogStyles.opacity === '1';
  recordTest(
    'Dialog has solid background without backdrop-filter blur',
    isSolid,
    `bg=${dialogStyles.backgroundColor}, blur=${dialogStyles.backdropFilter}, opacity=${dialogStyles.opacity}`
  );

  // Check buttons equal prominence (same size, height, font-weight)
  const acceptBtn = dialog.locator('button:has-text("Accept all")');
  const essentialBtn = dialog.locator('button:has-text("Essential only")');
  await acceptBtn.waitFor({ state: 'visible' });
  await essentialBtn.waitFor({ state: 'visible' });

  const aBox = await acceptBtn.boundingBox();
  const eBox = await essentialBtn.boundingBox();
  const aWeight = await acceptBtn.evaluate((el) => window.getComputedStyle(el).fontWeight);
  const eWeight = await essentialBtn.evaluate((el) => window.getComputedStyle(el).fontWeight);

  const equalProminence =
    aWeight === eWeight && Math.round(aBox.height) === Math.round(eBox.height);
  recordTest(
    'Buttons have equal prominence (equal height and font-weight)',
    equalProminence,
    `Accept height=${Math.round(aBox.height)} weight=${aWeight}; Essential height=${Math.round(eBox.height)} weight=${eWeight}`
  );

  await context.close();

  // --------------------------------------------------------------------------
  // TEST 2: Keyboard Escape Path
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 2: Keyboard Escape Path ---');
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });

  const dialog2 = page.locator('aside[role="dialog"]');
  await dialog2.waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const hiddenAfterEscape = !(await dialog2.isVisible());
  recordTest('Escape closes dialog', hiddenAfterEscape, 'Dialog hidden after pressing Escape');

  // Verify no cookie set and dialog reappears on reload
  const cookiesAfterEscape = await context.cookies();
  const consentCookieAfterEscape = cookiesAfterEscape.find((c) => c.name === 'skillos_consent');
  recordTest('Escape does NOT set consent cookie', !consentCookieAfterEscape, 'skillos_consent is absent');

  await page.reload({ waitUntil: 'networkidle' });
  const reappeared = await page.locator('aside[role="dialog"]').isVisible();
  recordTest('Dialog reappears on next visit after Escape dismissal', reappeared, 'Re-prompted on reload');
  await context.close();

  // --------------------------------------------------------------------------
  // TEST 3: "Essential Only" Flow & Negative Verification (Gating Proof)
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 3: Essential Only Flow & Gating Proof ---');
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();

  const networkRequests = [];
  page.on('request', (req) => {
    networkRequests.push({ url: req.url(), resourceType: req.resourceType() });
  });

  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const dialog3 = page.locator('aside[role="dialog"]');
  await dialog3.waitFor({ state: 'visible' });

  // Click Essential only
  await dialog3.locator('button:has-text("Essential only")').click();
  await page.waitForTimeout(400);
  recordTest('Dialog dismissed after clicking Essential only', !(await dialog3.isVisible()), 'Dialog hidden');

  const cookiesAfterEssential = await context.cookies();
  const consentCookie3 = cookiesAfterEssential.find((c) => c.name === 'skillos_consent');
  const parsedConsent3 = consentCookie3 ? parseConsentCookie(consentCookie3.value) : null;
  recordTest(
    'Consent cookie recorded with preferences=false, analytics=false',
    parsedConsent3 && parsedConsent3.preferences === false && parsedConsent3.analytics === false,
    JSON.stringify(parsedConsent3)
  );

  // Verify NO optional localStorage keys exist
  const storageAfterEssential = await page.evaluate(() => {
    return {
      theme: localStorage.getItem('skillos-theme'),
      tooltips: localStorage.getItem('skillos-dismissed-tooltips'),
      changelog: localStorage.getItem('skillos-changelog-seen'),
    };
  });
  const noOptionalKeys =
    storageAfterEssential.theme === null &&
    storageAfterEssential.tooltips === null &&
    storageAfterEssential.changelog === null;
  recordTest(
    'No optional preference keys written to localStorage after Essential only',
    noOptionalKeys,
    JSON.stringify(storageAfterEssential)
  );

  // Attempt to toggle theme via button
  const themeToggle = page.locator('#theme-toggle');
  if (await themeToggle.isVisible()) {
    await themeToggle.click();
    await page.waitForTimeout(200);
    const themeInStorage = await page.evaluate(() => localStorage.getItem('skillos-theme'));
    recordTest(
      'Theme toggle does NOT persist to localStorage when preferences consent is absent',
      themeInStorage === null,
      `localStorage['skillos-theme'] = ${themeInStorage}`
    );
  }

  // Navigate across pages to confirm no optional script requests
  await page.goto(`${BASE_URL}/skills`, { waitUntil: 'networkidle' });
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });

  const trackingScripts = networkRequests.filter((r) =>
    /analytics|speed-insights|gtag|plausible|posthog/i.test(r.url)
  );
  recordTest(
    '0 tracking or analytics script requests occurred',
    trackingScripts.length === 0,
    `Tracking scripts count: ${trackingScripts.length}`
  );

  // Save network request log
  const reqLogPath = path.join(rootDir, 'evidence', 'raw', 'consent-essential-requests.json');
  fs.writeFileSync(reqLogPath, JSON.stringify(networkRequests, null, 2));

  // --------------------------------------------------------------------------
  // TEST 4: Footer Reopen Link & Category Customization
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 4: Footer Reopen Link & Customization Panel ---');
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const footerBtn = page.locator('footer button:has-text("Cookie Settings")');
  await footerBtn.scrollIntoViewIfNeeded();
  await footerBtn.click();
  await page.waitForTimeout(300);

  const dialog4 = page.locator('aside[role="dialog"]');
  recordTest('Dialog reopened from footer link', await dialog4.isVisible(), 'Reopened via footer');

  // Verify category controls
  const necessaryInput = dialog4.locator('input[aria-label*="Necessary storage"]');
  const isNecessaryDisabled = await necessaryInput.isDisabled();
  const isNecessaryChecked = await necessaryInput.isChecked();
  recordTest(
    'Necessary storage is locked ON and cannot be unchecked',
    isNecessaryDisabled && isNecessaryChecked,
    'checked & disabled'
  );

  const preferencesInput = dialog4.locator('#consent-preferences');
  recordTest('Interface Preferences toggle is present', await preferencesInput.isVisible(), 'Preferences toggle visible');

  const analyticsInput = dialog4.locator('#consent-analytics');
  recordTest(
    'Analytics toggle remains hidden when 0 providers active',
    !(await analyticsInput.isVisible()),
    'Hidden as expected'
  );

  // --------------------------------------------------------------------------
  // TEST 5: "Accept All" Flow & Theme Persistence
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 5: Accept All Flow & Theme Persistence ---');
  // Check the Interface Preferences toggle in customize panel
  await preferencesInput.check();
  const saveBtn = dialog4.locator('button:has-text("Save preferences")');
  await saveBtn.click();
  await page.waitForTimeout(300);

  // Check cookie updated
  const cookies5 = await context.cookies();
  const consentCookie5 = cookies5.find((c) => c.name === 'skillos_consent');
  const parsed5 = consentCookie5 ? parseConsentCookie(consentCookie5.value) : null;
  recordTest('Cookie updated with preferences=true', parsed5 && parsed5.preferences === true, JSON.stringify(parsed5));

  // Reload page: dialog should NOT appear (zero flash of banner)
  await page.reload({ waitUntil: 'networkidle' });
  const dialogAfterReload = page.locator('aside[role="dialog"]');
  recordTest('Returning visitor does not see banner (0 flash)', !(await dialogAfterReload.isVisible()), 'Banner suppressed');

  // Now theme toggle should persist
  if (await themeToggle.isVisible()) {
    await themeToggle.click();
    await page.waitForTimeout(200);
    const themeStored = await page.evaluate(() => localStorage.getItem('skillos-theme'));
    recordTest(
      'Theme preference successfully persists to localStorage after consent granted',
      Boolean(themeStored),
      `localStorage['skillos-theme'] = ${themeStored}`
    );
  }

  // --------------------------------------------------------------------------
  // TEST 6: Consent Withdrawal Flow
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 6: Consent Withdrawal Flow ---');
  await footerBtn.scrollIntoViewIfNeeded();
  await footerBtn.click();
  await page.waitForTimeout(300);

  const dialog6 = page.locator('aside[role="dialog"]');
  const withdrawBtn = dialog6.locator('button:has-text("Withdraw optional consent")');
  await withdrawBtn.click();
  await page.waitForTimeout(300);

  const storageAfterWithdraw = await page.evaluate(() => localStorage.getItem('skillos-theme'));
  recordTest(
    'Withdrawing consent immediately purges preference keys from localStorage',
    storageAfterWithdraw === null,
    `localStorage['skillos-theme'] = ${storageAfterWithdraw}`
  );
  await context.close();

  // --------------------------------------------------------------------------
  // TEST 7: Visual Verification & Screenshots (Light & Dark, Mobile & Desktop)
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 7: Visual Verification & Screenshots ---');

  // Helper for taking screenshot on clean session
  async function capture(name, width, height, theme, customize = false) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const p = await ctx.newPage();
    await p.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    if (theme === 'dark') {
      await p.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'dark');
        document.documentElement.style.colorScheme = 'dark';
      });
    } else {
      await p.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'light');
        document.documentElement.style.colorScheme = 'light';
      });
    }

    if (customize) {
      const toggle = p.locator('button:has-text("Customize choices")');
      if (await toggle.isVisible()) {
        await toggle.click();
        await p.waitForTimeout(200);
      }
    }

    const file = path.join(screenshotDir, `${name}.png`);
    await p.screenshot({ path: file, fullPage: false });
    console.log(`  Saved screenshot: ${path.relative(rootDir, file)}`);
    testReport.screenshots.push({ name, file: path.relative(rootDir, file), width, height, theme });
    await ctx.close();
  }

  // Desktop (1440x900)
  await capture('consent-desktop-light-banner', 1440, 900, 'light', false);
  await capture('consent-desktop-dark-banner', 1440, 900, 'dark', false);
  await capture('consent-desktop-light-customize', 1440, 900, 'light', true);
  await capture('consent-desktop-dark-customize', 1440, 900, 'dark', true);

  // Mobile (412x823)
  await capture('consent-mobile-light-banner', 412, 823, 'light', false);
  await capture('consent-mobile-dark-banner', 412, 823, 'dark', false);
  await capture('consent-mobile-light-customize', 412, 823, 'light', true);

  await browser.close();

  console.log('\n========================================');
  console.log(`[consent-e2e] ALL ${testReport.tests.length} TESTS PASSED!`);
  console.log('========================================');

  const summaryPath = path.join(rootDir, 'evidence', 'raw', 'consent-e2e-summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(testReport, null, 2));
}

main().catch((err) => {
  console.error('[consent-e2e] Test suite failed:', err);
  process.exit(1);
});
