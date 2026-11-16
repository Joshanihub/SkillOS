import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const tierDirs = ['tier-0', 'tier-1', 'tier-2', 'tier-3', 'tier-4'];
const results = [];

for (const tier of tierDirs) {
  const dirPath = path.join('registry', tier);
  if (!fs.existsSync(dirPath)) continue;
  const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.md'));
  for (const file of files) {
    const fullPath = path.join(dirPath, file).replace(/\\/g, '/');
    try {
      const log = execSync(`git log --follow --format="%aI|%H|%s" -- "${fullPath}"`, { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
      const firstCommit = log[log.length - 1];
      if (firstCommit) {
        const [date, hash, subject] = firstCommit.split('|');
        results.push({ tier, file, date, hash: hash ? hash.slice(0, 7) : 'unknown', subject });
      } else {
        results.push({ tier, file, date: 'no-git-history' });
      }
    } catch (e) {
      results.push({ tier, file, date: 'unknown', error: e.message });
    }
  }
}

console.log(`Found ${results.length} registry skills:`);
console.table(results.map(r => ({
  file: r.file,
  tier: r.tier,
  firstCommitDate: r.date ? r.date.slice(0, 10) : 'N/A',
  hash: r.hash,
  subject: r.subject ? r.subject.slice(0, 40) : '',
})));

fs.writeFileSync('evidence/raw/skill-git-dates.json', JSON.stringify(results, null, 2), 'utf8');
console.log('Saved to evidence/raw/skill-git-dates.json');

