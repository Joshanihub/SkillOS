import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// CLI args parsing
const args = process.argv.slice(2);
let label = 'baseline';
let numRuns = 5;
let baseUrl = 'http://localhost:3000';

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--label' && args[i + 1]) {
    label = args[i + 1];
    i++;
  } else if (args[i] === '--runs' && args[i + 1]) {
    numRuns = parseInt(args[i + 1], 10);
    i++;
  } else if (args[i] === '--url' && args[i + 1]) {
    baseUrl = args[i + 1];
    i++;
  } else if (!args[i].startsWith('--') && i === 0) {
    label = args[i];
  }
}

const outDir = path.join(rootDir, 'evidence', 'raw', 'lighthouse', label);
fs.mkdirSync(outDir, { recursive: true });

const routes = [
  { name: 'home', path: '/' },
  { name: 'skills', path: '/skills' },
  { name: 'skill-hallucination-guard', path: '/skills/hallucination-guard' },
];

console.log('================================================================================');
console.log(`LIGHTHOUSE MOBILE AUDIT: ${label.toUpperCase()}`);
console.log(`Target: ${baseUrl} | Runs per route: ${numRuns}`);
console.log(`Report Output Dir: evidence/raw/lighthouse/${label}`);
console.log('================================================================================\n');

const results = [];

for (const route of routes) {
  const fullUrl = `${baseUrl.replace(/\/$/, '')}${route.path}`;
  console.log(`\nAuditing route: ${route.name} (${fullUrl})`);
  const runs = [];

  for (let run = 1; run <= numRuns; run++) {
    const reportFile = path.join(outDir, `${route.name}-run${run}.json`);
    const relFile = path.relative(rootDir, reportFile).replace(/\\/g, '/');
    console.log(`  -> Run ${run}/${numRuns}: generating ${relFile}...`);

    try {
      execSync(
        `npx lighthouse "${fullUrl}" --form-factor=mobile --output=json --output-path="${reportFile}" --chrome-flags="--headless --no-sandbox" --only-categories=performance --max-wait-for-load=45000`,
        { stdio: 'pipe', encoding: 'utf8', timeout: 120000 }
      );

      const data = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
      const score = Math.round((data.categories?.performance?.score ?? 0) * 100);
      const lcp = data.audits?.['largest-contentful-paint']?.numericValue ?? 0;
      const tbt = data.audits?.['total-blocking-time']?.numericValue ?? 0;
      const cls = data.audits?.['cumulative-layout-shift']?.numericValue ?? 0;

      runs.push({ run, file: relFile, score, lcp, tbt, cls });
      console.log(`     Score: ${score}/100 | LCP: ${lcp.toFixed(1)} ms | TBT: ${tbt.toFixed(1)} ms | CLS: ${cls.toFixed(4)}`);
    } catch (err) {
      console.error(`     Run ${run} failed: ${err.message}`);
      runs.push({ run, file: relFile, error: err.message });
    }
  }

  const validRuns = runs.filter((r) => !r.error);
  const scores = validRuns.map((r) => r.score).sort((a, b) => a - b);
  const lcps = validRuns.map((r) => r.lcp).sort((a, b) => a - b);
  const tbts = validRuns.map((r) => r.tbt).sort((a, b) => a - b);
  const clss = validRuns.map((r) => r.cls).sort((a, b) => a - b);

  const min = (arr) => arr[0] ?? null;
  const max = (arr) => arr[arr.length - 1] ?? null;
  const med = (arr) => {
    if (arr.length === 0) return null;
    const mid = Math.floor(arr.length / 2);
    return arr.length % 2 !== 0 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
  };

  results.push({
    route: route.name,
    url: fullUrl,
    runs,
    validCount: validRuns.length,
    score: { min: min(scores), med: med(scores), max: max(scores), values: scores },
    lcp: { min: min(lcps), med: med(lcps), max: max(lcps), values: lcps },
    tbt: { min: min(tbts), med: med(tbts), max: max(tbts), values: tbts },
    cls: { min: min(clss), med: med(clss), max: max(clss), values: clss },
  });
}

console.log('\n================================================================================');
console.log(`SUMMARY RESULTS TABLE: ${label.toUpperCase()} (${numRuns} runs per route)`);
console.log('================================================================================\n');

console.log('| Route | Runs | Score (min / med / max) | LCP (min / med / max) | TBT (min / med / max) | CLS (med) |');
console.log('|---|---|---|---|---|---|');
for (const r of results) {
  const scoreStr = r.score.med !== null ? `${r.score.min} / **${r.score.med}** / ${r.score.max}` : 'N/A';
  const lcpStr = r.lcp.med !== null ? `${r.lcp.min.toFixed(0)} / **${r.lcp.med.toFixed(0)}** / ${r.lcp.max.toFixed(0)} ms` : 'N/A';
  const tbtStr = r.tbt.med !== null ? `${r.tbt.min.toFixed(0)} / **${r.tbt.med.toFixed(0)}** / ${r.tbt.max.toFixed(0)} ms` : 'N/A';
  const clsStr = r.cls.med !== null ? `${r.cls.med.toFixed(4)}` : 'N/A';
  console.log(`| \`${r.route}\` | ${r.validCount}/${numRuns} | ${scoreStr} | ${lcpStr} | ${tbtStr} | ${clsStr} |`);
}

// Write summary json for comparisons
const summaryFile = path.join(outDir, 'summary.json');
fs.writeFileSync(summaryFile, JSON.stringify(results, null, 2), 'utf8');
console.log(`\nSummary data written to: ${path.relative(rootDir, summaryFile)}`);
