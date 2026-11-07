#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const ledgerPath = path.join(rootDir, 'IMPLEMENTATION_LEDGER.md');
const manifestPath = path.join(rootDir, 'evidence', 'MANIFEST.json');

if (!fs.existsSync(ledgerPath)) {
  console.error(`[ledger-check] ERROR: Ledger not found at ${ledgerPath}`);
  process.exit(1);
}

let manifest = [];
if (fs.existsSync(manifestPath)) {
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!Array.isArray(manifest)) {
      manifest = [];
    }
  } catch (err) {
    console.error(`[ledger-check] ERROR: Failed to parse ${manifestPath}: ${err.message}`);
    process.exit(1);
  }
}

const manifestMap = new Map();
for (const entry of manifest) {
  manifestMap.set(entry.label, entry);
}

const lines = fs.readFileSync(ledgerPath, 'utf8').split(/\r?\n/);
const violations = [];
let checkedRows = 0;

lines.forEach((line, index) => {
  const lineNum = index + 1;
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
    return;
  }

  // Exclude header separator lines like |---|---|
  if (/^\|[\s\-:|]+\|$/.test(trimmed)) {
    return;
  }

  const cells = trimmed
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim().replace(/\*\*/g, ''));

  // Check if any cell matches EXECUTED or VERIFIED
  const statusCell = cells.find((c) => /^(EXECUTED|VERIFIED)$/i.test(c));
  if (!statusCell) {
    return;
  }

  checkedRows++;
  const status = statusCell.toUpperCase();

  // Search for manifest citation: manifest:<label>
  const match = trimmed.match(/manifest:([a-zA-Z0-9_\-\.]+)/i);
  if (!match) {
    violations.push({
      line: lineNum,
      status,
      text: trimmed,
      reason: 'No manifest label cited (expected manifest:<label>)',
    });
    return;
  }

  const label = match[1];
  const manifestEntry = manifestMap.get(label);

  if (!manifestEntry) {
    violations.push({
      line: lineNum,
      status,
      text: trimmed,
      reason: `Cited manifest label '${label}' not found in evidence/MANIFEST.json`,
    });
    return;
  }

  if (manifestEntry.exitCode !== 0) {
    violations.push({
      line: lineNum,
      status,
      text: trimmed,
      reason: `Cited manifest label '${label}' has exit code ${manifestEntry.exitCode} (expected 0)`,
    });
    return;
  }
});

console.log(`[ledger-check] Checked ${checkedRows} EXECUTED/VERIFIED rows.`);

if (violations.length > 0) {
  console.error(`\n[ledger-check] FAILED: Found ${violations.length} violation(s):\n`);
  for (const v of violations) {
    console.error(`  Line ${v.line} [${v.status}]: ${v.reason}`);
    console.error(`    Row: ${v.text}\n`);
  }
  process.exit(1);
}

console.log('[ledger-check] PASS: All EXECUTED/VERIFIED rows cite valid passing manifest entries.');
process.exit(0);

