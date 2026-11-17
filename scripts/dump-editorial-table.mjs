import { readFileSync } from 'fs';
const content = readFileSync('docs/changelog-editorial-proposal.md', 'utf8');
// Count rows by visibility recommendation
const rows = content.split('\n').filter(l => l.startsWith('|') && /\d\s*\|/.test(l));
const pub = rows.filter(l => l.includes('`PUBLIC`')).length;
const int = rows.filter(l => l.includes('`INTERNAL`')).length;
console.log(`Total data rows: ${rows.length}`);
console.log(`PUBLIC: ${pub}`);
console.log(`INTERNAL: ${int}`);
console.log('---');
// Corrections summary
const corrections = rows.filter(l => l.includes('WRITTEN') || l.includes('EXECUTED') || l.includes('VERIFIED') || l.includes('DUPLICATE'));
console.log(`Status breakdown:`);
for (const status of ['EXECUTED','VERIFIED','WRITTEN','CHORE','DUPLICATE']) {
  const n = rows.filter(l => l.includes(`**${status}**`)).length;
  console.log(`  ${status}: ${n}`);
}
console.log('---');
console.log(content);

