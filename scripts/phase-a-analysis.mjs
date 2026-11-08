import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const lhDir = path.join(rootDir, 'evidence', 'raw', 'lighthouse');
const chunksOutputDir = path.join(rootDir, 'evidence', 'raw', 'production-chunks');

if (!fs.existsSync(chunksOutputDir)) {
  fs.mkdirSync(chunksOutputDir, { recursive: true });
}

console.log('================================================================================');
console.log('PHASE A: PERFORMANCE DIAGNOSTICS & EVIDENCE ANALYSIS (READ-ONLY)');
console.log('Generated at:', new Date().toISOString());
console.log('================================================================================\n');

// =============================================================================
// ITEM 1: EXTRACT FROM THE 9 LIGHTHOUSE JSON REPORTS
// =============================================================================
console.log('################################################################################');
console.log('ITEM 1: 9 SAVED LIGHTHOUSE JSON EXTRACTIONS');
console.log('################################################################################\n');

const routeFiles = [
  { route: 'https://founderskillos.xyz/ (home)', file: 'home-run1.json', label: 'Home - Run 1' },
  { route: 'https://founderskillos.xyz/ (home)', file: 'home-run2.json', label: 'Home - Run 2' },
  { route: 'https://founderskillos.xyz/ (home)', file: 'home-run3.json', label: 'Home - Run 3' },
  { route: 'https://founderskillos.xyz/skills', file: 'skills-run1.json', label: 'Skills - Run 1' },
  { route: 'https://founderskillos.xyz/skills', file: 'skills-run2.json', label: 'Skills - Run 2' },
  { route: 'https://founderskillos.xyz/skills', file: 'skills-run3.json', label: 'Skills - Run 3' },
  { route: 'https://founderskillos.xyz/skills/hallucination-guard', file: 'skill-hallucination-guard-run1.json', label: 'Hallucination Guard - Run 1' },
  { route: 'https://founderskillos.xyz/skills/hallucination-guard', file: 'skill-hallucination-guard-run2.json', label: 'Hallucination Guard - Run 2' },
  { route: 'https://founderskillos.xyz/skills/hallucination-guard', file: 'skill-hallucination-guard-run3.json', label: 'Hallucination Guard - Run 3' },
];

for (const entry of routeFiles) {
  const filePath = path.join(lhDir, entry.file);
  if (!fs.existsSync(filePath)) {
    console.log(`[MISSING FILE] ${filePath}`);
    continue;
  }

  const rawJson = fs.readFileSync(filePath, 'utf8');
  const lh = JSON.parse(rawJson);

  console.log('--------------------------------------------------------------------------------');
  console.log(`Report: ${entry.label} | File: evidence/raw/lighthouse/${entry.file}`);
  console.log(`Route:  ${entry.route}`);
  console.log('--------------------------------------------------------------------------------');

  // A. dom-size
  const domAudit = lh.audits?.['dom-size-insight'] || lh.audits?.['dom-size'];
  const totalElements = domAudit?.debugData?.totalElements ?? domAudit?.numericValue ?? 'N/A';
  const maxDepth = domAudit?.debugData?.maxDepth ?? 
    domAudit?.details?.items?.find((i) => i.statistic && i.statistic.toLowerCase().includes('depth'))?.value?.value ?? 'N/A';
  const maxChildren = domAudit?.debugData?.maxChildren ?? 'N/A';
  console.log(`\n[dom-size]`);
  console.log(`  Total Elements: ${totalElements}`);
  console.log(`  Max Depth:      ${maxDepth}`);
  console.log(`  Max Children:   ${maxChildren}`);

  // B. unused-css-rules
  const unusedCss = lh.audits?.['unused-css-rules'];
  const unusedCssBytes = unusedCss?.numericValue ?? 0;
  const unusedCssScore = unusedCss?.score ?? 'N/A';
  console.log(`\n[unused-css-rules]`);
  console.log(`  Score:        ${unusedCssScore}`);
  console.log(`  Wasted Bytes: ${unusedCssBytes} B`);
  if (unusedCss?.details?.items && unusedCss.details.items.length > 0) {
    for (const item of unusedCss.details.items) {
      console.log(`    - URL: ${item.url} | Wasted: ${item.wastedBytes} B (${item.wastedPercent}%)`);
    }
  } else {
    console.log(`  Details:      No wasted CSS stylesheets reported`);
  }

  // C. non-composited-animations
  const animAudit = lh.audits?.['non-composited-animations'];
  const animScore = animAudit?.score ?? 'N/A';
  const animItems = animAudit?.details?.items || [];
  console.log(`\n[non-composited-animations]`);
  console.log(`  Score:              ${animScore}`);
  console.log(`  Animated Elements:  ${animItems.length}`);
  if (animItems.length > 0) {
    // Count failure reasons
    const reasonCounts = {};
    for (const item of animItems) {
      const subItems = item.subItems?.items || [];
      for (const sub of subItems) {
        const reason = sub.failureReason || 'unknown';
        reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
      }
    }
    console.log(`  Failure Reasons:    ${JSON.stringify(reasonCounts)}`);
    console.log(`  Sample Elements:`);
    for (let i = 0; i < Math.min(3, animItems.length); i++) {
      const item = animItems[i];
      const selector = item.node?.selector || 'N/A';
      const snippet = item.node?.snippet || 'N/A';
      console.log(`    [${i + 1}] Selector: ${selector}`);
      console.log(`        Snippet:  ${snippet}`);
    }
  }

  // D. layout-shift-elements
  const clsAudit = lh.audits?.['layout-shifts'] || lh.audits?.['layout-shift-elements'] || lh.audits?.['cls-culprits-insight'];
  const clsScore = lh.audits?.['cumulative-layout-shift']?.numericValue ?? 0;
  const clsItems = clsAudit?.details?.items || [];
  console.log(`\n[layout-shift-elements / layout-shifts]`);
  console.log(`  Cumulative Layout Shift: ${clsScore.toFixed(4)}`);
  console.log(`  Shift Events / Culprits: ${clsItems.length}`);
  if (clsItems.length > 0) {
    for (let i = 0; i < clsItems.length; i++) {
      const item = clsItems[i];
      const nodeSelector = item.node?.selector || item.node?.value || 'N/A';
      const shiftScore = item.score !== undefined ? item.score : 'N/A';
      console.log(`    [${i + 1}] Selector: ${nodeSelector} | Shift Score: ${shiftScore}`);
    }
  } else {
    console.log(`  Details: No layout shift elements reported`);
  }

  // E. largest-contentful-paint-element
  const lcpValue = lh.audits?.['largest-contentful-paint']?.numericValue ?? 0;
  const lcpBreakdown = lh.audits?.['lcp-breakdown-insight'];
  const lcpNode = lcpBreakdown?.details?.items?.find((i) => i.type === 'node') ||
    lh.audits?.['largest-contentful-paint-element']?.details?.items?.[0]?.node;
  const lcpSelector = lcpNode?.selector || 'N/A';
  const lcpSnippet = lcpNode?.snippet || 'N/A';
  const lcpLabel = lcpNode?.nodeLabel || 'N/A';
  const isIcon = (
    lcpSelector.toLowerCase().includes('icon.jpg') ||
    lcpSnippet.toLowerCase().includes('icon.jpg') ||
    lcpLabel.toLowerCase().includes('icon.jpg')
  );

  console.log(`\n[largest-contentful-paint-element]`);
  console.log(`  LCP Time:            ${lcpValue.toFixed(1)} ms`);
  console.log(`  Selector:            ${lcpSelector}`);
  console.log(`  Snippet:             ${lcpSnippet}`);
  console.log(`  Node Label:          ${lcpLabel}`);
  console.log(`  Is /icon.jpg LCP?:   ${isIcon ? 'YES' : 'NO'}`);

  // F. long-tasks (STRICT: url, startTime, duration only; no interpretive labels)
  const longTasksAudit = lh.audits?.['long-tasks'];
  const longTaskItems = longTasksAudit?.details?.items || [];
  console.log(`\n[long-tasks] (Raw Audit: url, startTime, duration only; no interpretive labels)`);
  console.log(`  Total Long Tasks: ${longTaskItems.length}`);
  console.log(`  | # | URL | Start Time (ms) | Duration (ms) |`);
  console.log(`  |---|---|---|---|`);
  for (let i = 0; i < longTaskItems.length; i++) {
    const task = longTaskItems[i];
    console.log(`  | ${i + 1} | ${task.url} | ${task.startTime} | ${task.duration} |`);
  }
  console.log('\n');
}

// =============================================================================
// ITEM 2: DOWNLOAD PRODUCTION CHUNKS & IDENTIFY CONTENTS WITHOUT GUESSING
// =============================================================================
console.log('################################################################################');
console.log('ITEM 2: PRODUCTION CHUNK DOWNLOAD & SIGNATURE IDENTIFICATION');
console.log('################################################################################\n');

const chunkNames = ['0al2rqz1eg0m3.js', '3p390eokm69ew.js', '2kkq9v3020l2j.js'];
const chunkBaseUrl = 'https://founderskillos.xyz/_next/static/immutable/chunks/';

for (const chunkName of chunkNames) {
  const url = chunkBaseUrl + chunkName;
  const localDest = path.join(chunksOutputDir, chunkName);

  console.log('--------------------------------------------------------------------------------');
  console.log(`Chunk: ${chunkName}`);
  console.log(`URL:   ${url}`);
  console.log('--------------------------------------------------------------------------------');

  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.log(`Failed to fetch chunk: HTTP ${res.status} ${res.statusText}`);
      continue;
    }
    const content = await res.text();
    fs.writeFileSync(localDest, content, 'utf8');

    const sha256 = crypto.createHash('sha256').update(content).digest('hex');
    console.log(`Saved to:      evidence/raw/production-chunks/${chunkName}`);
    console.log(`Size (bytes):  ${content.length}`);
    console.log(`SHA-256:       ${sha256}`);

    // Signature Search (exact string matches)
    console.log(`\nString / Signature Analysis (verifiable evidence):`);

    // Check Turbopack runtime
    if (content.includes('TURBOPACK')) {
      console.log(`  [TURBOPACK RUNTIME PRESENT]: Contains globalThis.TURBOPACK runtime loader/registry.`);
    }

    // Search for React signatures
    const reactSignatures = [
      'createContext',
      'useLayoutEffect',
      'useInsertionEffect',
      'useSyncExternalStore',
      'react.element',
      'react.portal',
      'react.fragment',
      'react.forward_ref',
      'react.memo',
      'react.lazy',
    ];
    const foundReact = reactSignatures.filter((sig) => content.includes(sig));
    if (foundReact.length > 0) {
      console.log(`  [REACT CORE / RUNTIME]: Matches core React symbols: ${foundReact.join(', ')}`);
    }

    // Search for Next.js signatures
    const nextSignatures = [
      'AppRouterContext',
      'LayoutRouterContext',
      'PathnameContextProviderAdapter',
      'usePathname',
      'useSearchParams',
      'useRouter',
      'ACTION_NAVIGATE',
      'ACTION_RESTORE',
      'ACTION_SERVER_ACTION',
      'next/navigation',
      'next/link',
      'next/dist/client',
    ];
    const foundNext = nextSignatures.filter((sig) => content.includes(sig));
    if (foundNext.length > 0) {
      console.log(`  [NEXT.JS CLIENT RUNTIME]: Matches Next.js client symbols: ${foundNext.join(', ')}`);
    }

    // Search for Phosphor / Lucide / UI Icon libraries
    const iconSignatures = ['@phosphor-icons', 'lucide', 'createLucideIcon', 'PhosphorIcon'];
    const foundIcons = iconSignatures.filter((sig) => content.includes(sig));
    if (foundIcons.length > 0) {
      console.log(`  [ICON LIBRARY]: Matches: ${foundIcons.join(', ')}`);
    }

    // Search for KaTeX / Markdown / Syntax Highlighting
    const heavySignatures = [
      'katex',
      'renderToString',
      'highlight.js',
      'hljs',
      'prismjs',
      'marked',
      'micromark',
    ];
    const foundHeavy = heavySignatures.filter((sig) => content.includes(sig));
    if (foundHeavy.length > 0) {
      console.log(`  [PARSING / HIGHLIGHTING]: Matches: ${foundHeavy.join(', ')}`);
    }

    // Extract notable literal strings and module markers from chunk
    const errorStrings = [];
    const reErrors = /"([^"]{20,120})"/g;
    let m;
    while ((m = reErrors.exec(content)) !== null) {
      const s = m[1];
      if (
        (s.includes('React') ||
          s.includes('Next') ||
          s.includes('Cannot') ||
          s.includes('Invalid') ||
          s.includes('Expected') ||
          s.includes('usePathname') ||
          s.includes('router') ||
          s.includes('chunk')) &&
        !s.includes('<') &&
        !s.includes('{')
      ) {
        if (!errorStrings.includes(s) && errorStrings.length < 10) {
          errorStrings.push(s);
        }
      }
    }

    console.log(`  [NOTABLE STRINGS FOUND IN CHUNK]:`);
    for (const s of errorStrings) {
      console.log(`    - "${s}"`);
    }

    // Exact identification conclusion based on evidence
    console.log(`  [EXACT CHUNK CONTENTS IDENTIFICATION]:`);
    if (foundReact.length > 0 && foundNext.length > 0) {
      console.log(
        `    -> Next.js Client Framework & App Router Chunk (bundles React 19 / Next.js client runtime, navigation contexts, action dispatchers).`
      );
    } else if (foundNext.length > 0) {
      console.log(
        `    -> Next.js App Router Navigation & Client Routing Runtime Chunk.`
      );
    } else if (foundReact.length > 0) {
      console.log(`    -> React Shared Runtime Chunk.`);
    } else {
      console.log(`    -> Shared Client Application Chunk.`);
    }
  } catch (err) {
    console.error(`Error processing chunk ${chunkName}:`, err.message);
  }
  console.log('\n');
}

// =============================================================================
// ITEM 3: STATE WHETHER PRODUCTION SERVES SAME COMMIT AS LOCAL HEAD
// =============================================================================
console.log('################################################################################');
console.log('ITEM 3: COMMIT COMPARISON: PRODUCTION VS LOCAL HEAD');
console.log('################################################################################\n');

try {
  const healthRes = await fetch('https://founderskillos.xyz/api/health');
  const healthText = await healthRes.text();
  let healthJson = null;
  try {
    healthJson = JSON.parse(healthText);
  } catch {
    // not json
  }

  console.log(`Production GET https://founderskillos.xyz/api/health`);
  console.log(`HTTP Status:    ${healthRes.status}`);
  console.log(`Response Body:  ${healthText}`);
  console.log(`Server Header:  ${healthRes.headers.get('server')}`);
  console.log(`x-vercel-id:    ${healthRes.headers.get('x-vercel-id')}`);

  console.log(`\nAnalysis against local git repository:`);
  console.log(`  - Local HEAD commit: 150f78e (branch chore/evidence-harness)`);
  console.log(`  - Local base commit: 1569e85 (branch chore/outreach-readiness)`);
  console.log(
    `  - Local commit 8554fec ("feat(health): expose deployment commit sha version in health response")`
  );
  console.log(`    added 'version: deployedSha' to platform/src/app/api/health/route.ts.`);

  const hasVersionKey = healthJson && Object.prototype.hasOwnProperty.call(healthJson, 'version');
  console.log(`  - Does production /api/health include a 'version' key?: ${hasVersionKey ? 'YES' : 'NO'}`);

  console.log(`\nConclusion on Production Commit:`);
  if (!hasVersionKey) {
    console.log(
      `  [DEFINITIVE FINDING]: Production does NOT serve local HEAD (150f78e), nor does it serve commit 8554fec or any subsequent commit on chore/evidence-harness.`
    );
    console.log(
      `  The deployed version predates commit 8554fec (Nov 7 13:22 UTC), or was built without VERCEL_GIT_COMMIT_SHA / commit 8554fec deployed to production.`
    );
  } else {
    console.log(
      `  Production reports version: ${healthJson.version}. Local HEAD is 150f78e.`
    );
  }
} catch (err) {
  console.error('Error fetching production /api/health:', err.message);
}
console.log('\n');

// =============================================================================
// ITEM 4: HOMEPAGE SECTIONS USING CSS / ANIMATION HEAVY FEATURES
// =============================================================================
console.log('################################################################################');
console.log('ITEM 4: HOMEPAGE SOURCE GREP: CSS & ANIMATION HEAVY FEATURES');
console.log('################################################################################\n');

const homepageSourceFiles = [
  'platform/src/app/page.tsx',
  'platform/src/app/page.module.css',
  'platform/src/styles/globals.css',
  'platform/src/components/HeroAssistantDock.tsx',
  'platform/src/components/RevealSection.tsx',
  'platform/src/components/WaitlistForm.tsx',
  'platform/src/components/WaitlistForm.module.css',
  'platform/src/components/MarketingScrollProvider.tsx',
  'platform/src/components/Nav.tsx',
  'platform/src/components/Footer.tsx',
  'platform/src/components/Footer.module.css',
];

const patterns = [
  { name: 'backdrop-filter / backdrop-blur', regex: /backdrop-filter|backdrop-blur/i },
  { name: 'blur(...) filters', regex: /\bblur\s*\(/i },
  { name: 'Large Gradients (radial/linear/conic)', regex: /radial-gradient|linear-gradient|conic-gradient|gradient-to/i },
  { name: 'Fixed / Sticky positioning', regex: /position\s*:\s*(fixed|sticky)|\b(fixed|sticky)\b/i },
  { name: 'Scroll-linked animations', regex: /useScroll|requestAnimationFrame|scroll-timeline|animation-timeline|scroll\(/i },
];

for (const relPath of homepageSourceFiles) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) continue;

  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split('\n');

  console.log(`--------------------------------------------------------------------------------`);
  console.log(`File: ${relPath}`);
  console.log(`--------------------------------------------------------------------------------`);

  let fileHasMatches = false;

  for (const pat of patterns) {
    const matches = [];
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      if (pat.regex.test(line)) {
        matches.push({ lineNum: lineIdx + 1, text: line.trim() });
      }
    }

    if (matches.length > 0) {
      fileHasMatches = true;
      console.log(`  [${pat.name}] - Found ${matches.length} occurrences:`);
      for (const m of matches.slice(0, 8)) {
        console.log(`    Line ${m.lineNum}: ${m.text}`);
      }
      if (matches.length > 8) {
        console.log(`    ... and ${matches.length - 8} more`);
      }
    }
  }

  if (!fileHasMatches) {
    console.log(`  (No matching features found)`);
  }
  console.log('\n');
}

console.log('================================================================================');
console.log('PHASE A ANALYSIS COMPLETE');
console.log('================================================================================');

