import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const outDir = path.join(rootDir, 'evidence', 'raw', 'lighthouse');
fs.mkdirSync(outDir, { recursive: true });

const routes = [
  { name: 'home', url: 'https://founderskillos.xyz/' },
  { name: 'skills', url: 'https://founderskillos.xyz/skills' },
  { name: 'skill-hallucination-guard', url: 'https://founderskillos.xyz/skills/hallucination-guard' },
];

const results = [];

for (const route of routes) {
  console.log(`\n=== Auditing ${route.name} (${route.url}) ===`);
  const runs = [];

  for (let run = 1; run <= 3; run++) {
    const reportFile = path.join(outDir, `${route.name}-run${run}.json`);
    const relFile = `evidence/raw/lighthouse/${route.name}-run${run}.json`;
    console.log(`  -> Run ${run}/3: saving to ${relFile}...`);

    try {
      execSync(
        `npx lighthouse "${route.url}" --form-factor=mobile --output=json --output-path="${reportFile}" --chrome-flags="--headless --no-sandbox" --only-categories=performance --max-wait-for-load=30000`,
        { stdio: 'pipe', encoding: 'utf8', timeout: 90000 }
      );

      const data = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
      const lcp = data.audits?.['largest-contentful-paint']?.numericValue ?? null;
      const tbt = data.audits?.['total-blocking-time']?.numericValue ?? null;
      const cls = data.audits?.['cumulative-layout-shift']?.numericValue ?? null;
      const totalByteWeight = data.audits?.['total-byte-weight']?.numericValue ?? null;

      runs.push({ run, file: relFile, lcp, tbt, cls, totalByteWeight });
      console.log(`     LCP: ${lcp ? lcp.toFixed(1) + 'ms' : 'N/A'}, TBT: ${tbt ? tbt.toFixed(1) + 'ms' : 'N/A'}, CLS: ${cls ? cls.toFixed(3) : 'N/A'}`);
    } catch (err) {
      console.error(`     Run ${run} failed: ${err.message}`);
      runs.push({ run, file: relFile, error: err.message });
    }
  }

  // Calculate medians
  const validLcps = runs.map(r => r.lcp).filter(v => typeof v === 'number').sort((a, b) => a - b);
  const validTbts = runs.map(r => r.tbt).filter(v => typeof v === 'number').sort((a, b) => a - b);
  const validClss = runs.map(r => r.cls).filter(v => typeof v === 'number').sort((a, b) => a - b);

  const median = (arr) => {
    if (arr.length === 0) return null;
    const mid = Math.floor(arr.length / 2);
    return arr.length % 2 !== 0 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
  };

  results.push({
    route: route.url,
    name: route.name,
    runs,
    medianLcp: median(validLcps),
    medianTbt: median(validTbts),
    medianCls: median(validClss),
  });
}

console.log('\n=== LIGHTHOUSE MOBILE MEDIAN SUMMARY ===\n');
console.log('| Route | Median LCP | Median TBT | Median CLS | Report Files |');
console.log('|---|---|---|---|---|');
for (const r of results) {
  const lcpStr = r.medianLcp !== null ? `${r.medianLcp.toFixed(0)} ms` : 'N/A';
  const tbtStr = r.medianTbt !== null ? `${r.medianTbt.toFixed(0)} ms` : 'N/A';
  const clsStr = r.medianCls !== null ? `${r.medianCls.toFixed(3)}` : 'N/A';
  const files = r.runs.map(run => path.basename(run.file)).join(', ');
  console.log(`| \`${r.route}\` | **${lcpStr}** | **${tbtStr}** | **${clsStr}** | ${files} |`);
}

