import fs from 'node:fs';

const entries = JSON.parse(fs.readFileSync('evidence/raw/changelog-41-public-entries.json', 'utf8'));
const ledger = fs.readFileSync('IMPLEMENTATION_LEDGER.md', 'utf8');

console.log(`Analyzing ${entries.length} public entries...`);

for (let i = 0; i < entries.length; i++) {
  const e = entries[i];
  console.log(`${i + 1}. [v${e.version}] ${e.title} (${e.releaseDate ? e.releaseDate.slice(0, 10) : 'no-date'})`);
}

