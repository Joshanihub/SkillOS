import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

async function auditRoute(browser, route) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }
  });
  const page = await context.newPage();
  
  const scripts = [];
  page.on('request', (req) => {
    if (req.resourceType() === 'script') {
      scripts.push(req.url());
    }
  });

  const targetUrl = `${BASE_URL}${route}`;
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(1000);

  const cookies = await context.cookies();
  const localStorageData = await page.evaluate(() => {
    try {
      const data = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        data[key] = localStorage.getItem(key);
      }
      return data;
    } catch (e) {
      return { _error: e.message };
    }
  });

  const sessionStorageData = await page.evaluate(() => {
    try {
      const data = {};
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        data[key] = sessionStorage.getItem(key);
      }
      return data;
    } catch (e) {
      return { _error: e.message };
    }
  });

  await context.close();

  return {
    route,
    cookies,
    localStorage: localStorageData,
    sessionStorage: sessionStorageData,
    scripts: [...new Set(scripts)],
  };
}

async function main() {
  console.log(`[cookie-inventory] Starting clean-profile browser inventory against ${BASE_URL}...`);
  
  const browser = await chromium.launch({ headless: true });
  
  const routes = ['/', '/skills', '/login'];
  const results = {};
  
  for (const route of routes) {
    console.log(`[cookie-inventory] Auditing route: ${route}`);
    results[route] = await auditRoute(browser, route);
  }
  
  await browser.close();

  console.log('\n=== REAL BROWSER OBSERVATIONS (CLEAN INCOGNITO VISITOR) ===');
  for (const route of routes) {
    console.log(`\n--- Route: ${route} ---`);
    console.log(`Cookies (${results[route].cookies.length}):`, results[route].cookies);
    console.log(`LocalStorage keys:`, Object.keys(results[route].localStorage));
    console.log(`SessionStorage keys:`, Object.keys(results[route].sessionStorage));
    console.log(`Script count: ${results[route].scripts.length}`);
    const thirdPartyScripts = results[route].scripts.filter(s => !s.startsWith(BASE_URL) && !s.startsWith('/'));
    console.log(`Third-party scripts:`, thirdPartyScripts.length ? thirdPartyScripts : 'None (0 third-party scripts)');
  }

  // Combined code-audited inventory of all cookies & storage mechanisms across platform/src
  const inventory = [
    {
      name: 'skillos_consent',
      type: 'Cookie',
      category: 'Necessary',
      purpose: 'Stores visitor cookie and privacy preferences ({v, t, preferences, analytics})',
      duration: '6 months',
      setBy: 'platform/src/components/CookieConsent.tsx',
      timing: 'First visit upon user choice',
      thirdParty: false
    },
    {
      name: 'skillos_cookie_consent_v1',
      type: 'localStorage (Legacy)',
      category: 'Necessary',
      purpose: 'Legacy consent choice storage key (migrated to skillos_consent cookie)',
      duration: 'Persistent until cleared',
      setBy: 'platform/src/components/CookieConsent.tsx',
      timing: 'First visit upon user choice',
      thirdParty: false
    },
    {
      name: 'authjs.session-token / __Secure-authjs.session-token',
      type: 'Cookie',
      category: 'Necessary',
      purpose: 'User authentication session token for authenticated dashboard & API routes',
      duration: 'Session / 30 days',
      setBy: 'platform/src/lib/auth.ts (NextAuth / Auth.js)',
      timing: 'Only after login',
      thirdParty: false
    },
    {
      name: 'authjs.csrf-token / __Host-authjs.csrf-token',
      type: 'Cookie',
      category: 'Necessary',
      purpose: 'Cross-Site Request Forgery (CSRF) protection for auth form submissions',
      duration: 'Session',
      setBy: 'platform/src/lib/auth.ts (NextAuth / Auth.js)',
      timing: 'Only after login / OAuth flow',
      thirdParty: false
    },
    {
      name: 'authjs.callback-url / __Secure-authjs.callback-url',
      type: 'Cookie',
      category: 'Necessary',
      purpose: 'OAuth redirect target URL after authentication',
      duration: 'Session',
      setBy: 'platform/src/lib/auth.ts (NextAuth / Auth.js)',
      timing: 'Only during login / OAuth redirect',
      thirdParty: false
    },
    {
      name: 'skillos-theme',
      type: 'localStorage',
      category: 'Preferences',
      purpose: 'Stores user UI theme preference (dark / light / system)',
      duration: 'Persistent until cleared',
      setBy: 'platform/src/components/ThemeProvider.tsx',
      timing: 'When user changes theme or on initial theme detection',
      thirdParty: false
    },
    {
      name: 'skillos-dismissed-tooltips',
      type: 'localStorage',
      category: 'Preferences',
      purpose: 'Tracks dismissed onboarding guides and UI hints',
      duration: 'Persistent until cleared',
      setBy: 'platform/src/components/OnboardingTooltips.tsx',
      timing: 'When user dismisses an onboarding tooltip',
      thirdParty: false
    },
    {
      name: 'skillos-changelog-seen',
      type: 'localStorage',
      category: 'Preferences',
      purpose: 'Records last seen changelog entry ID to prevent repeated what\'s new announcements',
      duration: 'Persistent until cleared',
      setBy: 'platform/src/components/WhatsNew.tsx',
      timing: 'When user views or dismisses the changelog notice',
      thirdParty: false
    },
    {
      name: 'skillos_service_status_dismissed_at',
      type: 'sessionStorage',
      category: 'Necessary',
      purpose: 'Temporarily suppresses degraded service banner for the current tab session',
      duration: 'Browser session (tab close)',
      setBy: 'platform/src/components/ServiceStatusBanner.tsx',
      timing: 'When user closes service status banner',
      thirdParty: false
    }
  ];

  console.log('\n=== COMPREHENSIVE STORAGE & COOKIE INVENTORY ===');
  console.log('| Name | Type | Category | Purpose | Duration | Set By | Timing |');
  console.log('|---|---|---|---|---|---|---|');
  for (const item of inventory) {
    console.log(`| \`${item.name}\` | ${item.type} | ${item.category} | ${item.purpose} | ${item.duration} | \`${item.setBy}\` | ${item.timing} |`);
  }

  const observedThirdPartyScripts = [...new Set(
    Object.values(results).flatMap(({ scripts }) =>
      scripts.filter((src) => !src.startsWith(BASE_URL) && !src.startsWith('/'))
    )
  )];
  const observedCookies = [...new Set(
    Object.values(results).flatMap(({ cookies }) => cookies.map((cookie) => cookie.name))
  )];

  console.log('\n=== THIRD-PARTY SCRIPT OBSERVATIONS ===');
  console.log('Third-party scripts observed by this run:', observedThirdPartyScripts);
  console.log('Cookie names observed across audited routes:', observedCookies);
  console.log('PostHog public key configured:', Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY));
  console.log('This is a route- and environment-specific browser observation, not a blanket claim that no third-party tracking or processing exists.');

  // Save raw json output
  const outPath = path.join(rootDir, 'evidence', 'raw', 'cookie-inventory.json');
  fs.writeFileSync(outPath, JSON.stringify({ browserResults: results, fullInventory: inventory }, null, 2));
  console.log(`\nSaved raw inventory JSON to: ${path.relative(rootDir, outPath)}`);
}

main().catch(err => {
  console.error('[cookie-inventory] Fatal error:', err);
  process.exit(1);
});

