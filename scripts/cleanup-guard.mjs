#!/usr/bin/env node
/**
 * scripts/cleanup-guard.mjs
 *
 * Cleanup & Deletion Guard (Brief 11 / G4).
 * Protects repository integrity by flagging proposed deletions:
 * 1. Files added/modified within the last 60 days
 * 2. Files referenced by other files or package.json
 * 3. Markdown files matching plan/todo naming patterns (TODO, PLAN, ROADMAP, REDESIGN, DESIGN, BACKLOG, QUEUE)
 *
 * Flagged files cannot be deleted without explicit confirmation.
 *
 * Usage:
 *   node scripts/cleanup-guard.mjs <file> [files...]
 *   node scripts/cleanup-guard.mjs --staged          # Checks git staged deletions
 *   CONFIRM_DELETE=yes node scripts/cleanup-guard.mjs <file> --allow-explicit
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const PROTECTED_NAME_PATTERNS = /TODO|PLAN|ROADMAP|REDESIGN|DESIGN|BACKLOG|QUEUE|SPEC|GUIDELINE/i;
const SIXTY_DAYS_SECONDS = 60 * 24 * 60 * 60; // 5,184,000s

const args = process.argv.slice(2);
const allowExplicit = args.includes('--allow-explicit') || process.env.CONFIRM_DELETE === 'yes';
const checkStaged = args.includes('--staged');

let targetPaths = args.filter((a) => !a.startsWith('--'));

if (checkStaged && targetPaths.length === 0) {
  try {
    const stagedDeleted = execSync('git diff --cached --name-only --diff-filter=D', {
      cwd: rootDir,
      encoding: 'utf8',
    })
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    targetPaths = stagedDeleted;
  } catch {
    targetPaths = [];
  }
}

if (targetPaths.length === 0) {
  console.log('Usage: node scripts/cleanup-guard.mjs <paths...>');
  console.log('       node scripts/cleanup-guard.mjs --staged');
  process.exit(0);
}

function checkFileHistory(relPath) {
  try {
    // Get commit timestamp of the latest change to this file
    const out = execSync(`git log -n 1 --format="%ct|%cs|%an" -- "${relPath}"`, {
      cwd: rootDir,
      encoding: 'utf8',
    }).trim();

    if (!out) return null;
    const [epochStr, dateStr, author] = out.split('|');
    const epoch = parseInt(epochStr, 10);
    const ageSeconds = Math.floor(Date.now() / 1000) - epoch;
    const isRecent = ageSeconds <= SIXTY_DAYS_SECONDS;

    return {
      dateStr,
      author,
      isRecent,
      ageDays: Math.floor(ageSeconds / 86400),
    };
  } catch {
    return null;
  }
}

function checkReferences(relPath) {
  const basename = path.basename(relPath);
  let refCount = 0;
  const references = [];

  // Check root package.json and platform/package.json
  const pjPaths = [path.join(rootDir, 'package.json'), path.join(rootDir, 'platform', 'package.json')];
  for (const p of pjPaths) {
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, 'utf8');
      if (content.includes(basename)) {
        refCount++;
        references.push(path.relative(rootDir, p));
      }
    }
  }

  // Check git grep across repository
  try {
    const grepOut = execSync(`git grep -n -F "${basename}"`, {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const lines = grepOut.split(/\r?\n/).filter((l) => l.trim().length > 0);
    // Filter out matches in the file itself
    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx !== -1) {
        const matchFile = line.slice(0, colonIdx);
        if (matchFile !== relPath && !references.includes(matchFile)) {
          refCount++;
          references.push(matchFile);
        }
      }
    }
  } catch {
    // ignore grep failures
  }

  return { refCount, references };
}

console.log('='.repeat(70));
console.log('         SkillOS Truth Guard — Cleanup & Deletion Guard (G4)          ');
console.log('='.repeat(70));
console.log(`[cleanup-guard] Inspecting ${targetPaths.length} proposed deletion path(s)...\n`);

let flaggedCount = 0;
const results = [];

for (const target of targetPaths) {
  const relPath = path.isAbsolute(target) ? path.relative(rootDir, target) : target;
  const basename = path.basename(relPath);
  const reasons = [];

  // 1. Protected name pattern
  if (basename.endsWith('.md') && PROTECTED_NAME_PATTERNS.test(basename)) {
    reasons.push(`Protected plan pattern: basename matches ${basename}`);
  }

  // 2. Age in git (last 60 days)
  const history = checkFileHistory(relPath);
  if (history && history.isRecent) {
    reasons.push(`Recent file: last modified ${history.ageDays} day(s) ago (${history.dateStr} by ${history.author})`);
  }

  // 3. References in other files
  const { refCount, references } = checkReferences(relPath);
  if (refCount > 0) {
    const sample = references.slice(0, 3).join(', ');
    reasons.push(`Referenced in codebase: ${refCount} reference(s) found (e.g. ${sample})`);
  }

  const isFlagged = reasons.length > 0;
  if (isFlagged) flaggedCount++;

  results.push({
    file: relPath,
    isFlagged,
    reasons,
  });

  const marker = isFlagged ? '❌ FLAGGED' : '✔ CLEAR';
  console.log(`  ${marker} ${relPath}`);
  for (const r of reasons) {
    console.log(`     - ${r}`);
  }
}

console.log('');

if (flaggedCount > 0) {
  if (allowExplicit) {
    console.log(`[cleanup-guard] OVERRIDE: ${flaggedCount} flagged file(s) allowed via explicit confirmation.`);
    console.log(`[cleanup-guard] Notice: Ensure the output above is documented in the chore: cleanup commit message.`);
    process.exit(0);
  } else {
    console.error(`[cleanup-guard] REFUSAL: ${flaggedCount} proposed deletion(s) are FLAGGED.`);
    console.error(`Flagged files cannot be deleted without Joshua's explicit list and approval.`);
    console.error(`To allow after review, re-run with: CONFIRM_DELETE=yes node scripts/cleanup-guard.mjs <files...> --allow-explicit`);
    process.exit(1);
  }
}

console.log('[cleanup-guard] PASS: None of the proposed paths violate cleanup rules.');
process.exit(0);
