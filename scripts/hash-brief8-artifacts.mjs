import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const targetFiles = [
  // Task 1 & 2 Playwright evidence & screenshots (V2)
  'evidence/raw/brief8-playwright-e2e.txt',
  'evidence/raw/v2-u1-skills.png',
  'evidence/raw/v2-u1-sidebar.png',
  'evidence/raw/v2-u1-new-content.json',
  'evidence/raw/v2-u2-skills.png',
  'evidence/raw/v2-u2-sidebar.png',
  'evidence/raw/v2-u2-new-content.json',
  'evidence/raw/v2-u3-skills.png',
  'evidence/raw/v2-u3-sidebar.png',
  'evidence/raw/v2-u3-new-content.json',
  'evidence/raw/v2-anonymous-skills.png',

  // Task 3 Flag-off evidence & screenshots (V1)
  'evidence/raw/brief8-flag-off-check.txt',
  'evidence/raw/flag-off-u1-skills.png',
  'evidence/raw/flag-off-u2-skills.png',
  'evidence/raw/flag-off-u3-skills.png',
  'evidence/raw/flag-off-anonymous-skills.png',

  // Task 4 Migration & dry-run replay
  'evidence/raw/migration-neon-copy-replay.txt',
  'evidence/raw/skill-git-dates.json',
  'evidence/raw/changelog-41-public-entries.json',

  // Task 5 Editorial proposal & verification
  'evidence/raw/editorial-table-v3.txt',

  // Task 6 Doc cleanup verification
  'evidence/raw/clean-report-docs-check.txt',
  'evidence/raw/select-string-stale-check.txt',

  // Invariant & unit test evidence
  'evidence/raw/badge-count-invariant-tests.txt',
  'evidence/raw/new-badge-v2-tests.txt'
];

console.log('| Artifact Path | File Size | SHA-256 Hash |');
console.log('|---|---|---|');

for (const relPath of targetFiles) {
  if (fs.existsSync(relPath)) {
    const bytes = fs.readFileSync(relPath);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    const size = bytes.length;
    console.log(`| \`${relPath}\` | ${size.toLocaleString()} B | \`${hash}\` |`);
  } else {
    console.log(`| \`${relPath}\` | MISSING | MISSING |`);
  }
}

