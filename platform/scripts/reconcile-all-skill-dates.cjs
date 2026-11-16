const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function norm(s) {
  return s.trim().toLowerCase().replace(/[-_]/g, '_');
}

async function main() {
  const rootDir = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
  const neonUrl = "postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&connect_timeout=30";
  const localUrl = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev";

  const pNeon = new PrismaClient({ datasources: { db: { url: neonUrl } } });
  const pLocal = new PrismaClient({ datasources: { db: { url: localUrl } } });

  console.log("Connecting to Neon and Local Postgres...");
  let neonSkills = [];
  let localSkills = [];

  try {
    neonSkills = await pNeon.skill.findMany({
      select: { id: true, skillName: true, displayName: true, status: true, featureFlag: true, createdAt: true },
    });
    console.log(`Fetched ${neonSkills.length} skills from Neon.`);
  } catch (e) {
    console.error("Neon fetch error:", e.message);
  } finally {
    await pNeon.$disconnect();
  }

  try {
    localSkills = await pLocal.skill.findMany({
      select: { id: true, skillName: true, displayName: true, status: true, featureFlag: true, createdAt: true },
    });
    console.log(`Fetched ${localSkills.length} skills from Local DB.`);
  } catch (e) {
    console.error("Local DB fetch error:", e.message);
  } finally {
    await pLocal.$disconnect();
  }

  // Load repo skill files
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
      const rawName = nameMatch ? nameMatch[1].trim() : file.replace(/-v\d+\.\d+\.\d+\.md$/, '');

      let gitDate = 'unknown';
      let gitHash = '';
      try {
        const log = execSync(`git log --follow --format="%aI|%H" -- "${fullPath}"`, { cwd: rootDir, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
        const first = log[log.length - 1];
        if (first) {
          const [d, h] = first.split('|');
          gitDate = d;
          gitHash = h ? h.slice(0, 7) : '';
        }
      } catch (e) {
        gitDate = 'error';
      }

      repoSkills.push({
        file,
        tier,
        rawName,
        normName: norm(rawName),
        gitDate,
        gitHash,
      });
    }
  }

  console.log(`Audited ${repoSkills.length} skills in repo registry/.`);

  const neonMap = new Map(neonSkills.map(s => [norm(s.skillName), s]));
  const localMap = new Map(localSkills.map(s => [norm(s.skillName), s]));

  const perSkillTable = [];

  for (const r of repoSkills) {
    const neon = neonMap.get(r.normName);
    const local = localMap.get(r.normName);

    const gitIso = r.gitDate !== 'unknown' && r.gitDate !== 'error' ? new Date(r.gitDate).toISOString() : 'unknown';
    const neonIso = neon?.createdAt ? new Date(neon.createdAt).toISOString() : 'MISSING_IN_NEON';
    const localIso = local?.createdAt ? new Date(local.createdAt).toISOString() : 'MISSING_IN_LOCAL';

    // Delta between git first commit and Neon createdAt
    let delta = 'N/A';
    if (gitIso !== 'unknown' && neonIso !== 'MISSING_IN_NEON') {
      const diffMs = new Date(neonIso).getTime() - new Date(gitIso).getTime();
      const diffDays = Math.round(diffMs / (1000 * 3600 * 24));
      if (diffDays > 0) {
        delta = `Neon is +${diffDays}d after git`;
      } else if (diffDays < 0) {
        delta = `Neon is ${Math.abs(diffDays)}d before git`;
      } else {
        delta = 'Same day';
      }
    }

    perSkillTable.push({
      skill: r.rawName,
      file: r.file,
      tier: r.tier,
      gitFirstCommit: gitIso.slice(0, 10),
      neonCreatedAt: neonIso.slice(0, 10),
      localCreatedAt: localIso.slice(0, 10),
      neonFeatureFlag: neon?.featureFlag ?? 'none',
      delta,
      targetFirstPublishedAt: gitIso.slice(0, 10),
      chosenDateSource: 'git_first_commit',
    });
  }

  console.table(perSkillTable);

  const outPath = path.join(rootDir, 'evidence', 'raw', 'skill-dates-reconciled-full.json');
  fs.writeFileSync(outPath, JSON.stringify(perSkillTable, null, 2), 'utf8');
  console.log(`Saved per-skill table to ${outPath}`);
}

main();

