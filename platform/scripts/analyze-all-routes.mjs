/**
 * analyze-all-routes.mjs
 *
 * Scans all route.ts files under platform/src/app/api, determines:
 *   - Route URL pattern
 *   - Exported HTTP methods (GET, POST, PATCH, PUT, DELETE)
 *   - Security gates (auth(), role checks, webhook HMAC, public, etc.)
 *   - Classification: public | user | operator
 */

import fs from 'node:fs';
import path from 'node:path';

const API_DIR = path.resolve('platform/src/app/api');

function getRouteFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...getRouteFiles(fullPath));
    } else if (entry.name === 'route.ts' || entry.name === 'route.js') {
      files.push(fullPath);
    }
  }
  return files;
}

const files = getRouteFiles(API_DIR);
console.log(`Found ${files.length} route files.`);

const routes = [];

for (const file of files) {
  const relPath = path.relative(API_DIR, file).replace(/\\/g, '/');
  // Route URL
  let routePath = '/api/' + relPath.replace(/\/route\.(ts|js)$/, '');
  if (routePath === '/api') routePath = '/api';

  const content = fs.readFileSync(file, 'utf8');

  // Detect exported methods
  const methods = [];
  const methodRegex = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)/g;
  let match;
  while ((match = methodRegex.exec(content)) !== null) {
    methods.push(match[1]);
  }

  // Detect auth gates
  const hasAuth = /await\s+auth\s*\(\)/.test(content) || /auth\(\)/.test(content) || /getSession/.test(content);
  const hasAdminCheck = /role\s*===\s*["']admin["']/.test(content) || /platformAuthorization/.test(content) || /requireAdmin/.test(content);
  const hasPlatformOwnerCheck = /platform_owner/.test(content) || /platformOwnership/.test(content);
  const hasWebhookSecret = /WEBHOOK|webhook|signature|paystack-signature|verifyHmac|timingSafeEqual/.test(content);
  const hasApiKey = /x-api-key|bearer|apiKey/i.test(content);

  let classification = 'user';
  if (hasPlatformOwnerCheck || hasAdminCheck || routePath.startsWith('/api/admin') || routePath.startsWith('/api/founder')) {
    classification = 'operator';
  } else if (!hasAuth && !hasApiKey && !routePath.startsWith('/api/user') && !routePath.startsWith('/api/orgs') && !routePath.startsWith('/api/keys') && !routePath.startsWith('/api/billing')) {
    classification = 'public';
  }

  // Special cases known to be public
  if (
    routePath === '/api/health' ||
    routePath === '/api/skills' ||
    routePath === '/api/mcp' ||
    routePath.startsWith('/api/auth') ||
    routePath.startsWith('/api/conformance/badge') ||
    routePath === '/api/changelog/feed.xml' ||
    routePath === '/api/changelog/latest' ||
    routePath === '/api/changelog' ||
    routePath === '/api/oauth/jwks' ||
    routePath === '/api/contact' ||
    routePath === '/api/waitlist'
  ) {
    classification = 'public';
  }

  routes.push({
    file: relPath,
    route: routePath,
    methods,
    hasAuth,
    hasAdminCheck,
    hasPlatformOwnerCheck,
    hasWebhookSecret,
    classification,
  });
}

fs.writeFileSync('evidence/raw/route-analysis.json', JSON.stringify(routes, null, 2));
console.log(`Saved route analysis for ${routes.length} routes to evidence/raw/route-analysis.json`);

// Print classification summary
const counts = { public: 0, user: 0, operator: 0 };
for (const r of routes) counts[r.classification] = (counts[r.classification] || 0) + 1;
console.log('Classification breakdown:', counts);

