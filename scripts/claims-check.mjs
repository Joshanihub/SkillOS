#!/usr/bin/env node
/**
 * scripts/claims-check.mjs
 *
 * Truth Guard Claims Verifier (Brief 11 / G2).
 * Scans documentation, site copy, or specified files for:
 * 1. Numeric claims (skills, tools, routes, pages, models) — must match facts.json
 * 2. Guarded words (certified, compliant, secure, SOC 2, etc.) — must carry valid claim:<id> annotation
 *
 * Usage:
 *   node scripts/claims-check.mjs                     # Scans default surfaces (README, homepage, docs)
 *   node scripts/claims-check.mjs <file> [files...]   # Scans specific file(s) (e.g. draft post)
 *   npm run claims:check -- <file>
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const GUARDED_CLAIMS_FILE = path.join(rootDir, 'docs', 'guarded-claims.json');
const FACTS_FILE = path.join(rootDir, 'docs', 'facts.json');
const LEDGER_FILE = path.join(rootDir, 'IMPLEMENTATION_LEDGER.md');
const MANIFEST_FILE = path.join(rootDir, 'evidence', 'MANIFEST.json');

function loadJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Required file not found: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/**
 * Parses IMPLEMENTATION_LEDGER.md and cross-checks with evidence/MANIFEST.json
 * to build the set of approved claim IDs.
 */
function buildApprovedClaimIds() {
  const approved = new Map(); // id -> { line, row, manifestLabel }

  if (!fs.existsSync(LEDGER_FILE) || !fs.existsSync(MANIFEST_FILE)) {
    return approved;
  }

  const manifest = loadJson(MANIFEST_FILE);
  const manifestMap = new Map();
  for (const entry of Array.isArray(manifest) ? manifest : []) {
    manifestMap.set(entry.label, entry);
  }

  const lines = fs.readFileSync(LEDGER_FILE, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    const lineNum = index + 1;
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return;
    if (/^\|[\s\-:|]+\|$/.test(trimmed)) return;

    // Check for manifest citation
    const match = trimmed.match(/manifest:([a-zA-Z0-9_\-\.]+)/i);
    if (!match) return;

    const label = match[1];
    const manifestEntry = manifestMap.get(label);
    if (!manifestEntry || manifestEntry.exitCode !== 0) return;

    // Valid passing manifest cited! Extract row identifier
    const cells = trimmed
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim().replace(/\*\*/g, ''));
    const firstCell = cells[0] || `row-${lineNum}`;

    const info = { line: lineNum, label, firstCell };

    // Register multiple valid aliases
    approved.set(String(lineNum), info);
    approved.set(`line-${lineNum}`, info);
    approved.set(`line:${lineNum}`, info);
    approved.set(label.toLowerCase(), info);

    // Clean first cell as alias
    const normalizedCell = firstCell
      .toLowerCase()
      .replace(/[`"'*]/g, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '');
    if (normalizedCell) {
      approved.set(normalizedCell, info);
    }
  });

  return approved;
}

function resolveFilesToScan(config, cliArgs) {
  if (cliArgs.length > 0) {
    // Explicit files from CLI
    return cliArgs.map((f) => path.resolve(process.cwd(), f));
  }

  const files = [];

  // Default scan files
  for (const rel of config.defaultScanFiles || []) {
    const full = path.join(rootDir, rel);
    if (fs.existsSync(full)) files.push(full);
  }

  // Default scan directories
  for (const dirRel of config.defaultScanDirectories || []) {
    const dirFull = path.join(rootDir, dirRel);
    if (!fs.existsSync(dirFull)) continue;

    function walk(d) {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const entryFull = path.join(d, entry.name);
        if (entry.isDirectory()) {
          walk(entryFull);
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
          // Check exemption
          const relPath = path.relative(rootDir, entryFull).replace(/\\/g, '/');
          const isExempt = (config.exemptPaths || []).some((pattern) => {
            if (pattern.endsWith('/**')) {
              const prefix = pattern.slice(0, -3);
              return relPath.startsWith(prefix);
            }
            if (pattern.includes('*')) {
              const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
              return regex.test(relPath);
            }
            return relPath === pattern;
          });

          if (!isExempt) {
            files.push(entryFull);
          }
        }
      }
    }

    walk(dirFull);
  }

  return [...new Set(files)];
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scanFile(filePath, config, facts, approvedClaims) {
  if (!fs.existsSync(filePath)) {
    return [{ file: filePath, line: 0, reason: 'File does not exist' }];
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  const violations = [];

  const guardedWordRegexes = config.guardedWords.map((word) => ({
    word,
    regex: new RegExp(`\\b${escapeRegex(word)}\\b`, 'i'),
  }));

  const numericClaimRegex = /\b(\d+)\s+(skills|tools|routes|pages|models|connectors)\b/gi;
  const claimAnnotationRegex = /claim:([a-zA-Z0-9_\-\.:]+)/i;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine;

    // Check 1: Numeric claims
    let numMatch;
    numericClaimRegex.lastIndex = 0;
    while ((numMatch = numericClaimRegex.exec(line)) !== null) {
      const statedCount = parseInt(numMatch[1], 10);
      const unit = numMatch[2].toLowerCase();
      const factKey = config.numericClaimTerms?.[unit];

      if (factKey && facts.facts?.[factKey]) {
        const expectedCount = facts.facts[factKey].value;
        if (typeof expectedCount === 'number' && statedCount !== expectedCount) {
          violations.push({
            file: filePath,
            line: lineNum,
            type: 'NUMERIC_MISMATCH',
            reason: `Numeric claim mismatch: stated "${statedCount} ${unit}", expected ${expectedCount} based on fact '${factKey}'`,
            snippet: line.trim(),
          });
        }
      }
    }

    // Check 2: Guarded claims
    for (const { word, regex } of guardedWordRegexes) {
      if (regex.test(line)) {
        // Line contains a guarded word. Does it carry a valid claim annotation?
        const annotationMatch = line.match(claimAnnotationRegex);

        if (!annotationMatch) {
          // Check if previous or next line is a comment annotation
          const prevLine = idx > 0 ? lines[idx - 1] : '';
          const nextLine = idx < lines.length - 1 ? lines[idx + 1] : '';
          const contextMatch = prevLine.match(claimAnnotationRegex) || nextLine.match(claimAnnotationRegex);

          if (!contextMatch) {
            violations.push({
              file: filePath,
              line: lineNum,
              type: 'GUARDED_CLAIM_UNANNOTATED',
              reason: `Guarded term "${word}" without required claim annotation (expected claim:<ledger-row-id>)`,
              snippet: line.trim(),
            });
            continue;
          }
        }

        const citedId = (annotationMatch || line.match(claimAnnotationRegex))?.[1]?.toLowerCase();
        if (citedId) {
          const valid = approvedClaims.has(citedId) || approvedClaims.has(citedId.replace(/^line[:\-]/, ''));
          if (!valid) {
            violations.push({
              file: filePath,
              line: lineNum,
              type: 'INVALID_CLAIM_ID',
              reason: `Claim annotation 'claim:${citedId}' does not match an EXECUTED/VERIFIED row with passing evidence in IMPLEMENTATION_LEDGER.md`,
              snippet: line.trim(),
            });
          }
        }
      }
    }
  });

  return violations;
}

function main() {
  console.log('='.repeat(70));
  console.log('        SkillOS Truth Guard — Surface Scan & Guarded Claims (G2)        ');
  console.log('='.repeat(70));

  const config = loadJson(GUARDED_CLAIMS_FILE);
  const facts = loadJson(FACTS_FILE);
  const approvedClaims = buildApprovedClaimIds();

  console.log(`[claims-check] Loaded ${config.guardedWords.length} guarded terms.`);
  console.log(`[claims-check] Loaded ${approvedClaims.size} approved claim identifiers from ledger.`);

  const cliFiles = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  const filesToScan = resolveFilesToScan(config, cliFiles);

  console.log(`[claims-check] Scanning ${filesToScan.length} file(s)...\n`);

  let totalViolations = 0;
  const allViolations = [];

  for (const file of filesToScan) {
    const relPath = path.relative(rootDir, file);
    const violations = scanFile(file, config, facts, approvedClaims);
    if (violations.length > 0) {
      totalViolations += violations.length;
      allViolations.push(...violations);
      console.log(`  ❌ ${relPath} (${violations.length} violation(s))`);
    } else {
      console.log(`  ✔ ${relPath}`);
    }
  }

  if (totalViolations > 0) {
    console.error(`\n[claims-check] FAILED: Found ${totalViolations} claim violation(s):\n`);
    for (const v of allViolations) {
      console.error(`  ${path.relative(rootDir, v.file)}:${v.line} [${v.type}]`);
      console.error(`    ${v.reason}`);
      if (v.snippet) console.error(`    Code: "${v.snippet}"`);
      console.error('');
    }
    process.exit(1);
  }

  console.log(`\n[claims-check] PASS: All scanned files satisfy numeric fact consistency and claim annotations.`);
}

main();
