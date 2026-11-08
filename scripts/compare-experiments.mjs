import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const baseLabel = process.argv[2] || 'baseline';
const expLabel = process.argv[3];

if (!expLabel) {
  console.error('Usage: node scripts/compare-experiments.mjs <baseLabel> <expLabel>');
  process.exit(1);
}

const basePath = path.join(rootDir, 'evidence', 'raw', 'lighthouse', baseLabel, 'summary.json');
const expPath = path.join(rootDir, 'evidence', 'raw', 'lighthouse', expLabel, 'summary.json');

if (!fs.existsSync(basePath) || !fs.existsSync(expPath)) {
  console.error(`Cannot find summary files for ${baseLabel} or ${expLabel}`);
  process.exit(1);
}

const baseData = JSON.parse(fs.readFileSync(basePath, 'utf8'));
const expData = JSON.parse(fs.readFileSync(expPath, 'utf8'));

console.log(`================================================================================`);
console.log(`EXPERIMENT COMPARISON: "${expLabel}" vs "${baseLabel}"`);
console.log(`Rule: Keep ONLY if median TBT improves >= 15%, LCP not worse, and min-max ranges do not overlap.`);
console.log(`================================================================================\n`);

let overallKeep = true;

for (let i = 0; i < baseData.length; i++) {
  const b = baseData[i];
  const e = expData.find((x) => x.route === b.route) || expData[i];

  const tbtDiff = b.tbt.med - e.tbt.med;
  const tbtPct = b.tbt.med > 0 ? (tbtDiff / b.tbt.med) * 100 : 0;

  const lcpDiff = e.lcp.med - b.lcp.med;
  const lcpWorse = lcpDiff > 50; // more than 50ms worse

  // Check overlap: does [e.min, e.max] overlap with [b.min, b.max]?
  const tbtOverlap = !(e.tbt.max < b.tbt.min || e.tbt.min > b.tbt.max);

  const passesCriteria = tbtPct >= 15.0 && !lcpWorse && !tbtOverlap;
  if (!passesCriteria) overallKeep = false;

  console.log(`--- Route: ${b.route} ---`);
  console.log(`  Score:  Base ${b.score.min}/${b.score.med}/${b.score.max} -> Exp ${e.score.min}/${e.score.med}/${e.score.max}`);
  console.log(`  LCP:    Base ${b.lcp.med.toFixed(0)} ms (${b.lcp.min.toFixed(0)}-${b.lcp.max.toFixed(0)}) -> Exp ${e.lcp.med.toFixed(0)} ms (${e.lcp.min.toFixed(0)}-${e.lcp.max.toFixed(0)}) | Diff: ${lcpDiff >= 0 ? '+' : ''}${lcpDiff.toFixed(0)} ms`);
  console.log(`  TBT:    Base ${b.tbt.med.toFixed(0)} ms (${b.tbt.min.toFixed(0)}-${b.tbt.max.toFixed(0)}) -> Exp ${e.tbt.med.toFixed(0)} ms (${e.tbt.min.toFixed(0)}-${e.tbt.max.toFixed(0)}) | Change: ${tbtPct.toFixed(1)}%`);
  console.log(`  Ranges Overlap?: ${tbtOverlap ? 'YES (ranges overlap)' : 'NO (disjoint ranges)'}`);
  console.log(`  Meets 15% TBT improvement?: ${tbtPct >= 15.0 ? 'YES' : 'NO'}`);
  console.log(`  LCP not worse?: ${!lcpWorse ? 'YES' : 'NO'}`);
  console.log(`  Route Decision: ${passesCriteria ? 'PASS (meets keep threshold)' : 'FAIL (revert candidate)'}\n`);
}

console.log(`================================================================================`);
console.log(`FINAL EXPERIMENT DECISION: ${overallKeep ? 'KEEP EXPERIMENT' : 'REVERT EXPERIMENT (no measurable effect or failed criteria)'}`);
console.log(`================================================================================`);

