import fs from 'node:fs';
import path from 'node:path';

const docsDir = 'docs';
const forbiddenRegex = /NEXT_PUBLIC_UPDATES_V2|isDraft|Stop here/g;

console.log('=== Verifying Documentation Cleanup (Brief 8 Amendment 1) ===');
console.log(`Scanning directory: ${docsDir}`);
console.log(`Forbidden pattern: ${forbiddenRegex.source}\n`);

const files = fs.readdirSync(docsDir).filter(f => f.endsWith('.md'));
let violations = 0;

for (const file of files) {
  const filePath = path.join(docsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (forbiddenRegex.test(line)) {
      console.error(`VIOLATION in ${filePath}:${i + 1} -> ${line.trim()}`);
      violations++;
    }
  }
}

if (violations === 0) {
  console.log(`PASS: All ${files.length} documents in docs/ are completely clean.`);
  console.log('Zero superseded terms (NEXT_PUBLIC_UPDATES_V2, isDraft, Stop here) found.');
  process.exit(0);
} else {
  console.error(`FAIL: Found ${violations} superseded terms in docs/.`);
  process.exit(1);
}

