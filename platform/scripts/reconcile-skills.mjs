import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const prisma = new PrismaClient({
  datasources: { db: { url: 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev' } },
});

async function main() {
  const dbSkills = await prisma.skill.findMany({
    select: { id: true, skillName: true, displayName: true, status: true, tier: true, createdAt: true },
  });

  console.log(`DB has ${dbSkills.length} skill records.`);

  // Find repository root
  const rootDir = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
  const registryDir = path.join(rootDir, 'registry');
  const tierDirs = ['tier-0', 'tier-1', 'tier-2', 'tier-3', 'tier-4'];
  const repoSkills = [];

  for (const tier of tierDirs) {
    const dirPath = path.join(registryDir, tier);
    if (!fs.existsSync(dirPath)) continue;
    const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.md'));
    for (const file of files) {
      const fullPath = path.join(dirPath, file).replace(/\\/g, '/');
      const content = fs.readFileSync(fullPath, 'utf8');
      const nameMatch = content.match(/skillName:\s*["']?([^"'\r\n]+)["']?/);
      const skillName = nameMatch ? nameMatch[1].trim() : file.replace(/-v\d+\.\d+\.\d+\.md$/, '');

      let gitDate = 'unknown';
      let gitHash = '';
      try {
        const log = execSync(`git log --follow --format="%aI|%H" -- "${fullPath}"`, { cwd: rootDir, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
        const first = log[log.length - 1];
        if (first) {
          const [d, h] = first.split('|');
          gitDate = d;
          gitHash = h?.slice(0, 7);
        }
      } catch (e) {
        gitDate = 'error';
      }

      repoSkills.push({
        file,
        tier,
        skillName,
        gitDate,
        gitHash,
      });
    }
  }

  console.log(`Repo has ${repoSkills.length} skill files in registry/.`);

  // Compare sets
  const dbNames = new Set(dbSkills.map(s => s.skillName));
  const repoNames = new Set(repoSkills.map(s => s.skillName));

  const inRepoNotDb = repoSkills.filter(r => !dbNames.has(r.skillName));
  const inDbNotRepo = dbSkills.filter(d => !repoNames.has(d.skillName));

  console.log('\n--- In Repo but NOT in DB ---');
  console.log(inRepoNotDb);

  console.log('\n--- In DB but NOT in Repo ---');
  console.log(inDbNotRepo);

  // Compare dates
  const comparison = [];
  for (const r of repoSkills) {
    const dbMatch = dbSkills.find(d => d.skillName === r.skillName);
    comparison.push({
      skillName: r.skillName,
      file: r.file,
      tier: r.tier,
      dbCreatedAt: dbMatch?.createdAt?.toISOString() ?? 'MISSING_IN_DB',
      gitFirstCommit: r.gitDate,
      gitHash: r.gitHash,
    });
  }

  const outPath = path.join(rootDir, 'evidence', 'raw', 'skill-reconciliation.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify({
    dbCount: dbSkills.length,
    repoCount: repoSkills.length,
    inRepoNotDb,
    inDbNotRepo,
    comparison,
  }, null, 2), 'utf8');

  console.log(`\nSaved reconciliation to ${outPath}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
