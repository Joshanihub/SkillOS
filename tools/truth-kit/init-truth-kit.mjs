#!/usr/bin/env node
/**
 * Truth Kit Initializer
 * Usage: node init-truth-kit.mjs [targetRepoPath]
 *
 * Installs Truth Kit guardrails into any target repository in seconds:
 * - docs/facts.json (facts registry)
 * - docs/guarded-claims.json (guarded claims dictionary)
 * - docs/environments.json (database environment boundaries)
 * - scripts/facts-check.mjs
 * - scripts/claims-check.mjs
 * - scripts/cleanup-guard.mjs
 * - scripts/lib/target.mjs
 * - .github/workflows/truth.yml
 * - AGENTS.md, CLAUDE.md, GEMINI.md
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const targetDir = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
const repoRoot = path.resolve(__dirname, '../..');

console.log(`\n🛡️  Truth Kit Initializer`);
console.log(`Target Repository: ${targetDir}\n`);

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`  + Created directory: ${path.relative(targetDir, dirPath)}`);
  }
}

function copyTemplate(srcPath, destPath, overwrite = false) {
  if (fs.existsSync(destPath) && !overwrite) {
    console.log(`  = Already exists (skipped): ${path.relative(targetDir, destPath)}`);
    return false;
  }
  ensureDir(path.dirname(destPath));
  fs.copyFileSync(srcPath, destPath);
  console.log(`  + Created: ${path.relative(targetDir, destPath)}`);
  return true;
}

// 1. Directories
ensureDir(path.join(targetDir, 'docs'));
ensureDir(path.join(targetDir, 'scripts', 'lib'));
ensureDir(path.join(targetDir, '.github', 'workflows'));

// 2. Sample Configs
copyTemplate(path.join(__dirname, 'templates', 'facts.sample.json'), path.join(targetDir, 'docs', 'facts.json'));
copyTemplate(path.join(__dirname, 'templates', 'guarded-claims.sample.json'), path.join(targetDir, 'docs', 'guarded-claims.json'));
copyTemplate(path.join(__dirname, 'templates', 'environments.sample.json'), path.join(targetDir, 'docs', 'environments.json'));

// 3. Agent Protocol Specs
copyTemplate(path.join(__dirname, 'templates', 'AGENTS.sample.md'), path.join(targetDir, 'AGENTS.md'));
copyTemplate(path.join(__dirname, 'templates', 'AGENTS.sample.md'), path.join(targetDir, 'CLAUDE.md'));
copyTemplate(path.join(__dirname, 'templates', 'AGENTS.sample.md'), path.join(targetDir, 'GEMINI.md'));

// 4. CI Workflow
copyTemplate(path.join(__dirname, 'templates', 'truth.sample.yml'), path.join(targetDir, '.github', 'workflows', 'truth.yml'));

// 5. Scripts (from repo or local copies)
const scriptsToCopy = [
  { src: path.join(repoRoot, 'scripts', 'facts-check.mjs'), dest: path.join(targetDir, 'scripts', 'facts-check.mjs') },
  { src: path.join(repoRoot, 'scripts', 'claims-check.mjs'), dest: path.join(targetDir, 'scripts', 'claims-check.mjs') },
  { src: path.join(repoRoot, 'scripts', 'cleanup-guard.mjs'), dest: path.join(targetDir, 'scripts', 'cleanup-guard.mjs') },
  { src: path.join(repoRoot, 'scripts', 'lib', 'target.mjs'), dest: path.join(targetDir, 'scripts', 'lib', 'target.mjs') },
];

for (const { src, dest } of scriptsToCopy) {
  if (fs.existsSync(src)) {
    copyTemplate(src, dest, true);
  }
}

// 6. Update package.json scripts if present
const pkgPath = path.join(targetDir, 'package.json');
if (fs.existsSync(pkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.scripts = pkg.scripts || {};
    let updated = false;
    if (!pkg.scripts['facts:check']) {
      pkg.scripts['facts:check'] = 'node scripts/facts-check.mjs';
      updated = true;
    }
    if (!pkg.scripts['claims:check']) {
      pkg.scripts['claims:check'] = 'node scripts/claims-check.mjs';
      updated = true;
    }
    if (!pkg.scripts['cleanup:guard']) {
      pkg.scripts['cleanup:guard'] = 'node scripts/cleanup-guard.mjs';
      updated = true;
    }
    if (updated) {
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
      console.log(`  + Updated package.json scripts (facts:check, claims:check, cleanup:guard)`);
    }
  } catch (err) {
    console.warn(`  ! Could not update package.json: ${err.message}`);
  }
}

console.log(`\n🎉 Truth Kit initialized successfully!`);
console.log(`Run the checks:`);
console.log(`  node scripts/facts-check.mjs`);
console.log(`  node scripts/claims-check.mjs\n`);
