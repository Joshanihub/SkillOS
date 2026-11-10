/**
 * scripts/interleaved-noise-floor.mjs
 *
 * Brief 5 Noise-Floor Interleaved Re-run:
 * 10 interleaved runs per arm on http://localhost:3000/
 *
 * Arm A (Baseline): 520 KiB /icon.jpg
 * Arm B (X5 Kept): 1.6 KiB /icon.jpg
 *
 * Output: evidence/raw/brief5-interleaved-noise-floor.json and .csv
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const TARGET_URL = 'http://localhost:3000/';
const NUM_PAIRS = 10;
const OUT_DIR = path.resolve('evidence/raw/lighthouse/interleaved');
fs.mkdirSync(OUT_DIR, { recursive: true });

const ORIG_ICON = path.resolve('platform/public/icon.orig.jpg');
const COMP_ICON = path.resolve('platform/public/icon.compressed.jpg');
const LIVE_ICON = path.resolve('platform/public/icon.jpg');

function setArm(arm) {
  if (arm === 'A') {
    fs.copyFileSync(ORIG_ICON, LIVE_ICON);
  } else {
    fs.copyFileSync(COMP_ICON, LIVE_ICON);
  }
}

function runLighthouse(arm, pairIndex) {
  const jsonPath = path.join(OUT_DIR, `arm-${arm}-pair${pairIndex}.json`);
  const cmd = `npx lighthouse "${TARGET_URL}" --form-factor=mobile --output=json --output-path="${jsonPath}" --chrome-flags="--headless --no-sandbox" --only-categories=performance --max-wait-for-load=45000`;
  
  execSync(cmd, { stdio: 'pipe', encoding: 'utf8' });
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

  const score = Math.round((raw.categories?.performance?.score ?? 0) * 100);
  const lcp = Math.round(raw.audits?.['largest-contentful-paint']?.numericValue ?? 0);
  const tbt = Math.round(raw.audits?.['total-blocking-time']?.numericValue ?? 0);
  const cls = parseFloat((raw.audits?.['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4));

  return { arm, pairIndex, score, lcp, tbt, cls, file: jsonPath };
}

const runs = [];

console.log('='.repeat(80));
console.log(`BRIEF 5 NOISE-FLOOR RE-RUN: 10 INTERLEAVED RUNS PER ARM`);
console.log(`Target: ${TARGET_URL}`);
console.log(`Arm A = Baseline (520 KiB icon) | Arm B = X5 Compressed (1.6 KiB icon)`);
console.log('='.repeat(80));

for (let p = 1; p <= NUM_PAIRS; p++) {
  console.log(`\n--- Pair ${p}/${NUM_PAIRS} ---`);

  // Arm A (Baseline)
  setArm('A');
  process.stdout.write(`  Arm A (Baseline 520K)... `);
  const resA = runLighthouse('A', p);
  runs.push(resA);
  console.log(`Score: ${resA.score} | LCP: ${resA.lcp}ms | TBT: ${resA.tbt}ms | CLS: ${resA.cls}`);

  // Arm B (X5)
  setArm('B');
  process.stdout.write(`  Arm B (X5 Kept 1.6K)... `);
  const resB = runLighthouse('B', p);
  runs.push(resB);
  console.log(`Score: ${resB.score} | LCP: ${resB.lcp}ms | TBT: ${resB.tbt}ms | CLS: ${resB.cls}`);
}

// Restore compressed icon
setArm('B');

// ── Statistics ──
function stats(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const med = sorted.length % 2 === 0
    ? Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2)
    : sorted[Math.floor(sorted.length / 2)];
  return { min, med, max };
}

const armA = runs.filter(r => r.arm === 'A');
const armB = runs.filter(r => r.arm === 'B');

const summary = {
  armA_baseline: {
    runs: armA.length,
    score: stats(armA.map(r => r.score)),
    lcp: stats(armA.map(r => r.lcp)),
    tbt: stats(armA.map(r => r.tbt)),
    cls: stats(armA.map(r => r.cls)),
  },
  armB_x5_kept: {
    runs: armB.length,
    score: stats(armB.map(r => r.score)),
    lcp: stats(armB.map(r => r.lcp)),
    tbt: stats(armB.map(r => r.tbt)),
    cls: stats(armB.map(r => r.cls)),
  },
};

console.log('\n' + '='.repeat(80));
console.log('SUMMARY TABLE: 10 INTERLEAVED RUNS PER ARM');
console.log('='.repeat(80));
console.log('| Metric | Arm A (Baseline 520K) min / med / max | Arm B (X5 Kept 1.6K) min / med / max | Delta (%) | Disjoint? |');
console.log('|---|---|---|---|---|');

const metrics = ['score', 'lcp', 'tbt'];
for (const m of metrics) {
  const a = summary.armA_baseline[m];
  const b = summary.armB_x5_kept[m];
  const delta = m === 'score'
    ? (b.med - a.med).toFixed(1)
    : (((b.med - a.med) / a.med) * 100).toFixed(1) + '%';
  const disjoint = (b.max < a.min || a.max < b.min) ? 'YES' : 'NO';
  console.log(`| ${m.toUpperCase()} | ${a.min} / **${a.med}** / ${a.max} | ${b.min} / **${b.med}** / ${b.max} | ${delta} | ${disjoint} |`);
}

// Write files
fs.writeFileSync('evidence/raw/brief5-interleaved-noise-floor.json', JSON.stringify({ summary, runs }, null, 2));

const csv = ['pair,arm,score,lcp,tbt,cls']
  .concat(runs.map(r => [r.pairIndex, r.arm, r.score, r.lcp, r.tbt, r.cls].join(',')))
  .join('\n');
fs.writeFileSync('evidence/raw/brief5-interleaved-noise-floor.csv', csv);
console.log('\nSaved: evidence/raw/brief5-interleaved-noise-floor.json and .csv');

