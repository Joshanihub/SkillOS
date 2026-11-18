import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAllSkills } from './skill-reader';
import fs from 'node:fs';
import path from 'node:path';

function resolveRegistryRoot(): string {
  const candidates = [
    path.resolve(process.cwd(), 'registry'),
    path.resolve(process.cwd(), '..', 'registry'),
  ];
  return candidates.find(c => fs.existsSync(c)) || candidates[0];
}

test('skill count parity: getAllSkills matches active tier files and manifest', async () => {
  const skills = await getAllSkills();
  
  // 1. Packaged tier markdown files (excluding archive)
  const registryRoot = resolveRegistryRoot();
  const bundleManifestPath = path.join(registryRoot, 'bundles', 'bundle-manifest.json');
  
  assert.ok(fs.existsSync(bundleManifestPath), 'bundle-manifest.json must exist');
  const bundleManifest = JSON.parse(fs.readFileSync(bundleManifestPath, 'utf8'));
  
  // Count active tier skills (excluding archive)
  let activeTierSkillCount = 0;
  for (const [tier, info] of Object.entries(bundleManifest.tiers as Record<string, { skillCount: number }>)) {
    if (tier !== 'archive') {
      activeTierSkillCount += info.skillCount;
    }
  }

  assert.strictEqual(
    skills.length,
    activeTierSkillCount,
    `getAllSkills() (${skills.length}) must strictly equal active tier skills (${activeTierSkillCount})`
  );

  // 2. Verified active count is exactly 54
  assert.strictEqual(skills.length, 54, 'Expected exactly 54 active skills');
});
