import { execSync } from 'child_process';
import https from 'https';
import fs from 'fs';
import path from 'path';
import pg from '../platform/node_modules/pg/lib/index.js';

const { Client } = pg;

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, data }));
    }).on('error', reject);
  });
}

async function main() {
  console.log('=== STEP 0 MEASUREMENTS ===\n');

  // 1. Git
  const currentBranch = execSync('git branch --show-current').toString().trim();
  const mainHead = execSync('git rev-parse HEAD').toString().trim();
  const originMain = execSync('git rev-parse origin/main').toString().trim();
  const unmerged = execSync('git branch --no-merged main').toString().trim();
  
  let deployedVersion = 'unknown';
  try {
    const healthRes = await get('https://founderskillos.xyz/api/health');
    const health = JSON.parse(healthRes.data);
    deployedVersion = health.version || 'none';
  } catch (e) {
    deployedVersion = `error: ${e.message}`;
  }

  console.log('1. GIT:');
  console.log(`  Current branch: ${currentBranch}`);
  console.log(`  HEAD: ${mainHead}`);
  console.log(`  origin/main: ${originMain}`);
  console.log(`  HEAD == origin/main: ${mainHead === originMain}`);
  console.log(`  Deployed version: ${deployedVersion}`);
  console.log(`  Unmerged branches:\n${unmerged || '  (none)'}\n`);

  // 2. Skill counts
  const activeSkillsCount = fs.readdirSync('registry').filter(f => f.endsWith('.md')).length;
  let archiveSkillsCount = 0;
  if (fs.existsSync('registry/archive')) {
    archiveSkillsCount = fs.readdirSync('registry/archive').filter(f => f.endsWith('.md')).length;
  }
  
  // Integrity manifest count
  let integrityCount = 'unknown';
  if (fs.existsSync('registry/registry-manifest.json')) {
    const manifest = JSON.parse(fs.readFileSync('registry/registry-manifest.json', 'utf8'));
    integrityCount = manifest.totalSkills || (manifest.skills ? Object.keys(manifest.skills).length : Object.keys(manifest).length);
  } else if (fs.existsSync('platform/registry-manifest.json')) {
    const manifest = JSON.parse(fs.readFileSync('platform/registry-manifest.json', 'utf8'));
    integrityCount = manifest.totalSkills || (manifest.skills ? Object.keys(manifest.skills).length : Object.keys(manifest).length);
  }

  // Prod DB Skill rows
  const { guardDatabaseScript } = await import('./lib/target.mjs');
  const args = process.argv.slice(2);
  const targetArgs = args.find(a => a.startsWith('--target=')) ? args : ['--target=temp', ...args];
  const { target, dbUrl } = guardDatabaseScript({ isWrite: false, args: targetArgs });
  const prodClient = new Client({ connectionString: dbUrl });
  await prodClient.connect();

  let prodSkillTotal = 0;
  let prodSkillFlagTrue = 0;
  let prodSkillFlagFalse = 0;
  try {
    prodSkillTotal = (await prodClient.query('SELECT count(*)::int as c FROM "Skill"')).rows[0].c;
    prodSkillFlagTrue = (await prodClient.query('SELECT count(*)::int as c FROM "Skill" WHERE "featureFlag" = true')).rows[0].c;
    prodSkillFlagFalse = (await prodClient.query('SELECT count(*)::int as c FROM "Skill" WHERE "featureFlag" = false')).rows[0].c;
  } catch (e) {
    console.error('Error querying Skill table:', e.message);
  }

  // Live homepage and /skills cards
  let homeSkillText = 'unknown';
  let registryPageText = 'unknown';
  let skillsCardCount = 'unknown';
  try {
    const homeHtml = (await get('https://founderskillos.xyz/')).data;
    const matchHome = homeHtml.match(/(\d+)\s+skills/i);
    homeSkillText = matchHome ? matchHome[1] : 'not found';

    const skillsHtml = (await get('https://founderskillos.xyz/skills')).data;
    // count skill cards or articles or links
    const cardMatches = skillsHtml.match(/href="\/skills\/([a-z0-9-]+)"/g);
    const uniqueCards = new Set(cardMatches ? cardMatches.map(m => m.split('/')[2].replace('"', '')) : []);
    skillsCardCount = uniqueCards.size;

    // Check registry page text
    const regStatMatch = skillsHtml.match(/(\d+)\s*(?:skills|Skills)/i);
    registryPageText = regStatMatch ? regStatMatch[1] : 'not found';
  } catch (e) {
    console.error('Error querying live pages:', e.message);
  }

  console.log('2. SKILL COUNTS:');
  console.log(`  registry .md files: active=${activeSkillsCount}, archive=${archiveSkillsCount}, total=${activeSkillsCount + archiveSkillsCount}`);
  console.log(`  Prod DB Skill rows: total=${prodSkillTotal}, featureFlag=true=${prodSkillFlagTrue}, featureFlag=false=${prodSkillFlagFalse}`);
  console.log(`  Live homepage text: "${homeSkillText}"`);
  console.log(`  Live /skills cards count: ${skillsCardCount}`);
  console.log(`  Live /skills page text: "${registryPageText}"`);
  console.log(`  Integrity manifest count: ${integrityCount}\n`);

  // 3. Environments & DB hosts
  const localEnv = fs.readFileSync('platform/.env', 'utf8');
  const localDbUrl = localEnv.split(/\r?\n/).find(l => l.startsWith('DATABASE_URL='));
  const localDirectUrl = localEnv.split(/\r?\n/).find(l => l.startsWith('DIRECT_URL='));
  
  const tempHost = localDirectUrl ? new URL(localDirectUrl.split('=')[1].trim().replace(/^["']|["']$/g, '')).host : 'unknown';
  const targetHost = new URL(dbUrl).host;

  console.log('3. ENVIRONMENTS & DB HOSTS:');
  console.log(`  Local .env host: ${tempHost}`);
  console.log(`  Target DB host (${target}): ${targetHost}`);

  // 4. Changelog on production
  const clCounts = await prodClient.query('SELECT status, visibility, count(*)::int as c FROM "ChangelogEntry" GROUP BY status, visibility ORDER BY status, visibility');
  const clPublic = await prodClient.query('SELECT id, title, "userTitle", "userSummary", status, visibility FROM "ChangelogEntry" WHERE visibility = \'PUBLIC\' OR status = \'PUBLISHED\'');
  const clDraft = await prodClient.query('SELECT id, title, "userTitle", status, visibility, "firstPublishedAt" FROM "ChangelogEntry" WHERE status = \'DRAFT\'');

  console.log('\n4. CHANGELOG ON PRODUCTION:');
  console.log('  Counts by status and visibility:');
  clCounts.rows.forEach(r => console.log(`    - status=${r.status}, visibility=${r.visibility}: ${r.c}`));
  console.log(`  Public entries (${clPublic.rows.length}):`);
  clPublic.rows.forEach(r => console.log(`    * [${r.id}] "${r.userTitle || r.title}"`));
  console.log(`  Draft entry:`);
  clDraft.rows.forEach(r => console.log(`    * [${r.id}] status=${r.status}, vis=${r.visibility}, firstPublishedAt=${r.firstPublishedAt}`));

  // Check admin UI paths for changelog
  const adminRoutes = execSync('git ls-files platform/src/app/admin').toString().trim().split(/\r?\n/);
  console.log(`  Admin paths relating to changelog:\n    ${adminRoutes.filter(r => r.includes('changelog')).join('\n    ') || '(none)'}`);

  await prodClient.end();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
