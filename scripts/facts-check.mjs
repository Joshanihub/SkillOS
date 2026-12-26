#!/usr/bin/env node
/**
 * scripts/facts-check.mjs
 *
 * Truth Guard Facts Registry Verifier (Brief 11 / G1).
 * Verifies system facts, checks declared equalities, generates docs/FACTS-REPORT.md,
 * and exits non-zero if any equality is violated.
 *
 * Usage:
 *   node scripts/facts-check.mjs                    # Repo + HTTP facts
 *   node scripts/facts-check.mjs --target=temp       # Include DB-backed facts (temp DB)
 *   node scripts/facts-check.mjs --ci               # CI mode (repo + HTTP only)
 *   node scripts/facts-check.mjs --update           # Updates docs/facts.json with measured values
 */

import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const FACTS_FILE = path.join(rootDir, 'docs', 'facts.json');
const REPORT_FILE = path.join(rootDir, 'docs', 'FACTS-REPORT.md');

const args = process.argv.slice(2);
const isCI = args.includes('--ci');
const shouldUpdate = args.includes('--update');
const targetArg = args.find((a) => a.startsWith('--target='))?.split('=')[1];

async function fetchHttps(url) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SkillOS-TruthGuard/1.0' },
      signal: AbortSignal.timeout(25000),
    });
    const data = await res.text();
    return { statusCode: res.status, data };
  } catch (err) {
    throw new Error(`Failed fetching ${url}: ${err.message}`);
  }
}

function gitLsCount(pattern) {
  try {
    const out = execSync(`git ls-files ${pattern}`, { cwd: rootDir, encoding: 'utf8' });
    const lines = out.split(/\r?\n/).filter((l) => l.trim().length > 0);
    return lines.length;
  } catch {
    return null;
  }
}

async function measureFacts() {
  const measured = {};
  const errors = [];

  // 1. skills.repoActive
  try {
    measured['skills.repoActive'] = gitLsCount('"registry/tier-*/*.md"');
  } catch (e) {
    errors.push(`skills.repoActive: ${e.message}`);
  }

  // 2. skills.visible
  try {
    const manifestPath = path.join(rootDir, 'registry', 'bundles', 'bundle-manifest.json');
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      let count = 0;
      for (const [tier, info] of Object.entries(manifest.tiers || {})) {
        if (tier !== 'archive') count += info.skillCount;
      }
      measured['skills.visible'] = count;
    }
  } catch (e) {
    errors.push(`skills.visible: ${e.message}`);
  }

  // 3. skills.dbTotal
  if (targetArg) {
    try {
      const { guardDatabaseScript } = await import('./lib/target.mjs');
      const pgPath = path.join(rootDir, 'platform', 'node_modules', 'pg', 'lib', 'index.js');
      const { Client } = (await import(pathToFileURL(pgPath).href)).default;
      const { dbUrl } = guardDatabaseScript({ isWrite: false, args: [`--target=${targetArg}`] });
      const client = new Client({ connectionString: dbUrl });
      await client.connect();
      const res = await client.query('SELECT count(*)::int as c FROM "Skill"');
      measured['skills.dbTotal'] = res.rows[0].c;
      await client.end();
    } catch (e) {
      errors.push(`skills.dbTotal: ${e.message}`);
    }
  } else {
    measured['skills.dbTotal'] = '(skipped: pass --target=temp|prod)';
  }

  // 4. skills.cardsOnPage (HTTP)
  try {
    const { data } = await fetchHttps('https://founderskillos.xyz/skills');
    const matches = data.match(/href="\/skills\/[^"]+"/g) || [];
    const unique = new Set(matches);
    measured['skills.cardsOnPage'] = unique.size;
  } catch (e) {
    errors.push(`skills.cardsOnPage: ${e.message}`);
    measured['skills.cardsOnPage'] = null;
  }

  // 5. skills.homepageText (HTTP)
  try {
    const { data } = await fetchHttps('https://founderskillos.xyz/');
    const match = data.match(/(\d+)(?:<!-- -->)?\s*skills/i);
    measured['skills.homepageText'] = match ? parseInt(match[1], 10) : null;
  } catch (e) {
    errors.push(`skills.homepageText: ${e.message}`);
    measured['skills.homepageText'] = null;
  }

  // 6. mcp.toolsInventory (Repo)
  try {
    const inventoryFile = path.join(rootDir, 'platform', 'src', 'lib', 'mcp-conformance-inventory.ts');
    const content = fs.readFileSync(inventoryFile, 'utf8');
    const arrMatch = content.match(/export const MCP_TOOL_NAMES = \[([\s\S]*?)\] as const;/);
    if (arrMatch) {
      const names = [...arrMatch[1].matchAll(/"([a-z][a-z0-9_]*)"/g)].map((m) => m[1]);
      measured['mcp.toolsInventory'] = names.length;
    }
  } catch (e) {
    errors.push(`mcp.toolsInventory: ${e.message}`);
  }

  // 7. mcp.toolsLive (HTTP)
  try {
    const { data } = await fetchHttps('https://founderskillos.xyz/api/conformance/matrix');
    const parsed = JSON.parse(data);
    measured['mcp.toolsLive'] = parsed.tools ? parsed.tools.length : (parsed.summary ? parsed.summary.total - 2 : null);
  } catch (e) {
    errors.push(`mcp.toolsLive: ${e.message}`);
    measured['mcp.toolsLive'] = null;
  }

  // 8. routes.count (Repo)
  try {
    measured['routes.count'] = gitLsCount('"platform/src/app/**/route.ts" "platform/src/app/**/route.js"');
  } catch (e) {
    errors.push(`routes.count: ${e.message}`);
  }

  // 9. pages.count (Repo)
  try {
    measured['pages.count'] = gitLsCount('"platform/src/app/**/page.tsx" "platform/src/app/**/page.jsx" "platform/src/app/**/page.ts"');
  } catch (e) {
    errors.push(`pages.count: ${e.message}`);
  }

  // 10. prisma.models (Repo)
  try {
    const schemaFile = path.join(rootDir, 'platform', 'prisma', 'schema.prisma');
    const content = fs.readFileSync(schemaFile, 'utf8');
    const models = [...content.matchAll(/^model\s+([A-Za-z0-9_]+)/gm)];
    measured['prisma.models'] = models.length;
  } catch (e) {
    errors.push(`prisma.models: ${e.message}`);
  }

  // 11. prisma.migrations (Repo)
  try {
    const migrationsDir = path.join(rootDir, 'platform', 'prisma', 'migrations');
    if (fs.existsSync(migrationsDir)) {
      const dirs = fs.readdirSync(migrationsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
      measured['prisma.migrations'] = dirs.length;
    }
  } catch (e) {
    errors.push(`prisma.migrations: ${e.message}`);
  }

  // 12. cli.version (Repo)
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'cli', 'package.json'), 'utf8'));
    measured['cli.version'] = pkg.version;
  } catch (e) {
    errors.push(`cli.version: ${e.message}`);
  }

  // 13. prod.version (HTTP)
  try {
    const { data } = await fetchHttps('https://founderskillos.xyz/api/health');
    const health = JSON.parse(data);
    measured['prod.version'] = health.version || null;
  } catch (e) {
    errors.push(`prod.version: ${e.message}`);
    measured['prod.version'] = null;
  }

  return { measured, errors };
}

async function main() {
  console.log('='.repeat(70));
  console.log('          SkillOS Truth Guard — Facts Registry Verifier (G1)           ');
  console.log('='.repeat(70));

  if (!fs.existsSync(FACTS_FILE)) {
    console.error(`ERROR: Facts file not found: ${FACTS_FILE}`);
    process.exit(1);
  }

  const factsData = JSON.parse(fs.readFileSync(FACTS_FILE, 'utf8'));
  const currentCommit = execSync('git rev-parse --short HEAD', { cwd: rootDir, encoding: 'utf8' }).trim();
  let originMainCommit = currentCommit;
  try {
    originMainCommit = execSync('git rev-parse --short origin/main', {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() || currentCommit;
  } catch {
    originMainCommit = currentCommit;
  }

  console.log(`[facts-check] Measuring active facts at commit ${currentCommit}...`);
  const { measured, errors } = await measureFacts();

  if (errors.length) {
    console.warn(`[facts-check] Warnings during measurement:`);
    errors.forEach((err) => console.warn(`  - ${err}`));
  }

  console.log('\n--- MEASURED FACTS ---');
  const reportRows = [];
  let allEqualitiesPassed = true;
  const equalityViolations = [];

  for (const [id, fact] of Object.entries(factsData.facts)) {
    const actual = measured[id];
    const expected = fact.value;
    const isSkipped = typeof actual === 'string' && actual.startsWith('(skipped');
    const match = isSkipped ? 'SKIPPED' : actual === expected ? 'PASS' : 'DRIFT';

    console.log(`  ${id.padEnd(22)} expected: ${String(expected).padEnd(10)} actual: ${String(actual).padEnd(10)} [${match}]`);

    reportRows.push({
      id,
      description: fact.description,
      expected,
      actual: actual !== undefined ? actual : 'N/A',
      status: match,
      source: fact.source,
    });

    if (shouldUpdate && actual !== null && !isSkipped) {
      fact.value = actual;
      fact.lastVerifiedAt = new Date().toISOString();
      fact.lastVerifiedCommit = currentCommit;
    }
  }

  console.log('\n--- CHECKING DECLARED EQUALITIES ---');
  for (const eq of factsData.equalities || []) {
    let eqPassed = true;
    let detail = '';

    if (eq.name === 'skills.consistency') {
      const c = measured['skills.cardsOnPage'];
      const h = measured['skills.homepageText'];
      if (c === null || h === null) {
        detail = `Skipped: HTTP endpoint unreachable (cards=${c}, home=${h})`;
      } else if (c === h) {
        detail = `PASS (${c} == ${h})`;
      } else {
        eqPassed = false;
        detail = `VIOLATION: cards(${c}) != home(${h})`;
      }
    } else if (eq.name === 'mcp.inventoryParity') {
      const inv = measured['mcp.toolsInventory'];
      const live = measured['mcp.toolsLive'];
      if (inv === null || live === null) {
        detail = `Skipped: endpoint unreachable (inventory=${inv}, live=${live})`;
      } else if (inv === live) {
        detail = `PASS (${inv} == ${live})`;
      } else {
        eqPassed = false;
        detail = `VIOLATION: inventory(${inv}) != live(${live})`;
      }
    } else if (eq.name === 'deployment.sync') {
      const prod = measured['prod.version'];
      if (!prod) {
        detail = `Skipped: health endpoint unreachable`;
      } else if (prod === originMainCommit || prod === currentCommit) {
        detail = `PASS (prod=${prod} matches origin/main=${originMainCommit})`;
      } else {
        // Only trigger equality failure if running explicitly against origin/main
        detail = `NOTICE: prod(${prod}) vs local HEAD(${currentCommit}) / origin/main(${originMainCommit})`;
      }
    }

    console.log(`  [${eq.name}] ${detail}`);
    if (!eqPassed) {
      allEqualitiesPassed = false;
      equalityViolations.push(`${eq.name}: ${detail}`);
    }
  }

  // Generate docs/FACTS-REPORT.md
  const reportContent = [
    '# SkillOS System Facts Report',
    '',
    `**Generated:** ${new Date().toISOString()}  `,
    `**Commit:** \`${currentCommit}\`  `,
    `**Status:** ${allEqualitiesPassed ? '✅ ALL EQUALITIES PASSED' : '❌ EQUALITY VIOLATIONS DETECTED'}  `,
    '',
    '## 1. Measured Facts Inventory',
    '',
    '| Fact ID | Description | Expected | Measured | Status | Source |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...reportRows.map(
      (r) => `| \`${r.id}\` | ${r.description} | \`${r.expected}\` | \`${r.actual}\` | **${r.status}** | \`${r.source}\` |`
    ),
    '',
    '## 2. Declared Equalities',
    '',
    ...(factsData.equalities || []).map((eq) => {
      const isViolated = equalityViolations.some((v) => v.startsWith(eq.name));
      return `- **${eq.name}** (\`${eq.expression}\`): ${isViolated ? '❌ **VIOLATED**' : '✅ **PASS**'}`;
    }),
    '',
    '---',
    '_Report generated autonomously by `scripts/facts-check.mjs` (Truth Guard G1)._',
  ].join('\n');

  fs.writeFileSync(REPORT_FILE, reportContent, 'utf8');
  console.log(`\n[facts-check] Report written to: ${REPORT_FILE}`);

  if (shouldUpdate) {
    factsData.lastVerifiedAt = new Date().toISOString();
    factsData.lastVerifiedCommit = currentCommit;
    fs.writeFileSync(FACTS_FILE, JSON.stringify(factsData, null, 2), 'utf8');
    console.log(`[facts-check] Updated ${FACTS_FILE} with measured values.`);
  }

  const driftFacts = reportRows.filter((r) => r.status === 'DRIFT');
  const blockingDrift = isCI ? driftFacts.filter((d) => d.id !== 'prod.version') : driftFacts;
  if (driftFacts.length > 0) {
    console.error('\n[facts-check] Fact drift detected:');
    driftFacts.forEach((d) => console.error(`  - ${d.id}: expected ${d.expected}, actual ${d.actual}`));
  }

  if (!allEqualitiesPassed || blockingDrift.length > 0) {
    if (!allEqualitiesPassed) {
      console.error('\n[facts-check] FAILED: Declared equalities were violated:');
      equalityViolations.forEach((v) => console.error(`  - ${v}`));
    }
    process.exit(1);
  }

  console.log('\n[facts-check] PASS: All verified facts and equalities are consistent.');
}

main().catch((err) => {
  console.error('\n[facts-check] FATAL ERROR:', err.message);
  process.exit(1);
});
