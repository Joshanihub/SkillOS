#!/usr/bin/env node
/**
 * Truth Guard Layer 2: Seeded Verification Test Suite
 *
 * Runs 4 intentional violation tests to verify each guard catches them:
 * 1. Seeded discrepancy: facts-check catches fact mismatch.
 * 2. Seeded guarded claim: claims-check catches unannotated / invalid claim.
 * 3. Seeded environment bypass: target.mjs refuses target/host mismatch.
 * 4. Seeded cleanup attempt: cleanup-guard flags and refuses deletion of plan doc.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

console.log('='.repeat(70));
console.log('BRIEF 11: TRUTH GUARD LAYER 2 SEEDED VERIFICATION');
console.log('='.repeat(70));

let failures = 0;

function run(desc, fn) {
  process.stdout.write(`\n[TEST] ${desc}... `);
  try {
    fn();
    console.log('PASSED (Violation caught as expected)');
  } catch (err) {
    console.log(`FAILED!\n  Error: ${err.message}`);
    failures++;
  }
}

// --------------------------------------------------------------------------
// TEST 1: Seeded discrepancy in facts.json
// --------------------------------------------------------------------------
run('Test 1: Seeded fact discrepancy (homepageText = 999)', () => {
  const factsPath = path.join(rootDir, 'docs', 'facts.json');
  const originalFacts = fs.readFileSync(factsPath, 'utf8');
  try {
    const data = JSON.parse(originalFacts);
    data.facts['skills.homepageText'].value = 999;
    fs.writeFileSync(factsPath, JSON.stringify(data, null, 2), 'utf8');

    let output = '';
    let caught = false;
    try {
      execSync('node scripts/facts-check.mjs --ci --repo-only', { cwd: rootDir, encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
      caught = true;
      output = (e.stdout || '') + (e.stderr || '');
    }

    if (!caught) {
      throw new Error('facts-check did not exit with error code when fact was modified to 999');
    }
    if (!output.includes('skills.homepageText') || !output.includes('999')) {
      throw new Error(`facts-check output did not cite the discrepancy: ${output}`);
    }
  } finally {
    fs.writeFileSync(factsPath, originalFacts, 'utf8');
  }
});

// --------------------------------------------------------------------------
// TEST 2: Seeded guarded claims
// --------------------------------------------------------------------------
run('Test 2A: Seeded unannotated guarded claim ("SOC 2 compliant")', () => {
  const testFile = path.join(rootDir, 'docs', 'temp-test-claim.md');
  try {
    fs.writeFileSync(testFile, '# Test\nThis system is SOC 2 compliant.\n', 'utf8');

    let caught = false;
    let output = '';
    try {
      execSync('node scripts/claims-check.mjs docs/temp-test-claim.md', { cwd: rootDir, encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
      caught = true;
      output = (e.stdout || '') + (e.stderr || '');
    }

    if (!caught) {
      throw new Error('claims-check did not fail on unannotated "SOC 2"');
    }
    if (!output.includes('SOC 2') || !output.includes('Guarded term')) {
      throw new Error(`claims-check output missing expected error details: ${output}`);
    }
  } finally {
    if (fs.existsSync(testFile)) fs.unlinkSync(testFile);
  }
});

run('Test 2B: Seeded claim with fake id ("<!-- claim:fake-ledger-id --> certified")', () => {
  const testFile = path.join(rootDir, 'docs', 'temp-test-claim.md');
  try {
    fs.writeFileSync(testFile, '# Test\nThis is <!-- claim:fake-ledger-id --> certified.\n', 'utf8');

    let caught = false;
    let output = '';
    try {
      execSync('node scripts/claims-check.mjs docs/temp-test-claim.md', { cwd: rootDir, encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
      caught = true;
      output = (e.stdout || '') + (e.stderr || '');
    }

    if (!caught) {
      throw new Error('claims-check did not fail on fake claim id');
    }
    if (!output.includes('fake-ledger-id') || !output.includes('does not match an EXECUTED/VERIFIED row')) {
      throw new Error(`claims-check output missing expected missing-id details: ${output}`);
    }
  } finally {
    if (fs.existsSync(testFile)) fs.unlinkSync(testFile);
  }
});

// --------------------------------------------------------------------------
// TEST 3: Seeded environment bypass
// --------------------------------------------------------------------------
run('Test 3: Seeded target/host mismatch (--target=prod against temp host)', () => {
  let caught = false;
  let output = '';
  try {
    // Local .env points to ep-square-poetry (temp). Calling with --target=prod must refuse.
    execSync('node scripts/migrate.mjs status --target=prod', { cwd: rootDir, encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    caught = true;
    output = (e.stdout || '') + (e.stderr || '');
  }

  if (!caught) {
    throw new Error('scripts/migrate.mjs did not refuse --target=prod when host did not match prod prefix');
  }
  if (!output.includes('[target-guard] REFUSAL') && !output.includes('cross-environment contamination')) {
    throw new Error(`Target guard output missing mismatch notice: ${output}`);
  }
});

// --------------------------------------------------------------------------
// TEST 4: Seeded cleanup attempt
// --------------------------------------------------------------------------
run('Test 4: Seeded cleanup attempt on REDESIGN_GUIDELINES_TODO.md', () => {
  let caught = false;
  let output = '';
  try {
    execSync('node scripts/cleanup-guard.mjs REDESIGN_GUIDELINES_TODO.md', { cwd: rootDir, encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    caught = true;
    output = (e.stdout || '') + (e.stderr || '');
  }

  if (!caught) {
    throw new Error('cleanup-guard did not refuse deletion of REDESIGN_GUIDELINES_TODO.md');
  }
  if (!output.includes('REFUSAL: 1 proposed deletion(s) are FLAGGED')) {
    throw new Error(`cleanup-guard output missing expected block notice: ${output}`);
  }
});

console.log('\n' + '='.repeat(70));
if (failures === 0) {
  console.log('ALL 4 SEEDED VERIFICATION TESTS PASSED CLEANLY.');
  console.log('Every guard actively catches seeded violations.');
  console.log('='.repeat(70));
  process.exit(0);
} else {
  console.error(`SEEDED VERIFICATION FAILED: ${failures} test(s) failed.`);
  console.log('='.repeat(70));
  process.exit(1);
}
